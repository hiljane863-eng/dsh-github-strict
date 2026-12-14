/**
 * 写操作审批门：tools/pre-execute 瀑布监听，所有远程写工具先过 allowedActions，
 * 再按会话审批策略决定 allow / ask / deny；无审批应答时失败关闭。
 */

const ACTION_BY_TOOL = {
  ghd_issue_open: 'issue.create',
  ghd_issue_comment: 'issue.comment',
  ghd_issue_close: 'issue.close',
  ghd_pr_create: 'pr.create',
  ghd_branch_create: 'branch.create',
  ghd_pr_merge: 'pr.merge',
  ghd_file_write: 'file.write',
  ghd_action_dispatch: 'action.dispatch',
  ghd_release_create: 'release.create',
};

const WRITE_TOOLS = new Set(Object.keys(ACTION_BY_TOOL));

function isUnattendedFullAccess(ctx, exec) {
  try {
    const session = exec.agent?.session;
    if (session === undefined) return false;
    const approval = ctx.approval;
    if (approval.effectivePolicy?.(session) !== 'never') return false;
    const sandbox = ctx.get('sandboxPolicy');
    return sandbox?.resolve?.({ session })?.mode === 'danger-full-access';
  } catch {
    return false;
  }
}

function preview(value) {
  const s = String(value ?? '');
  return s.length > 60 ? s.slice(0, 57) + '…' : s;
}

function askReason(toolName, args) {
  const repo = typeof args.ownerRepo === 'string' && args.ownerRepo.length > 0 ? args.ownerRepo + ' ' : '';
  if (toolName === 'ghd_issue_open') return '在 ' + repo + '创建 Issue "' + preview(args.title) + '"';
  if (toolName === 'ghd_issue_comment') return '在 ' + repo + '评论 Issue #' + (args.issueNumber ?? '?');
  if (toolName === 'ghd_issue_close') return '关闭 ' + repo + 'Issue #' + (args.issueNumber ?? '?');
  if (toolName === 'ghd_pr_create') return '在 ' + repo + '创建 PR "' + preview(args.title) + '"（' + (args.head ?? '?') + ' → ' + (args.base ?? '默认分支') + '）';
  if (toolName === 'ghd_pr_merge') return '合并 ' + repo + 'PR #' + (args.number ?? '?') + '（' + (args.mergeMethod ?? 'merge') + (args.deleteBranch === true ? '，并删除分支' : '') + '）';
  if (toolName === 'ghd_file_write') return (args.action === 'delete' ? '删除 ' : '写入 ') + repo + '文件 ' + preview(args.path);
  if (toolName === 'ghd_action_dispatch') return '在 ' + repo + '触发工作流 ' + preview(args.workflow) + '（ref: ' + (args.ref ?? '?') + '）';
  if (toolName === 'ghd_release_create') return '在 ' + repo + '创建 Release ' + preview(args.tag);
  return '执行 GitHub 写操作';
}

export function registerApprovalGate(ctx, state) {
  return ctx.on('tools/pre-execute', async (exec, next) => {
    if (!WRITE_TOOLS.has(exec.name)) return next();
    const action = ACTION_BY_TOOL[exec.name];
    if (action === undefined || !state.config.allowedActions.includes(action)) {
      return { kind: 'deny', reason: 'dsh-github-strict: 动作 "' + action + '" 未在 allowedActions 白名单中' };
    }
    if (isUnattendedFullAccess(ctx, exec)) return { kind: 'allow' };
    return { kind: 'ask', reason: 'dsh-github-strict: ' + askReason(exec.name, exec.arguments ?? {}) };
  });
}
