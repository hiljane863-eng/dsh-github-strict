import { defineTool } from '@deepseek-ai/dsh-tools';
import { ERROR_SCHEMA, RATE_LIMIT_SCHEMA, errorValue, rateLimitValue, githubErrorValue, jsonRender } from './errors.js';

const OWNER_REPO_PARAM = { type: 'string', description: '仓库 owner/name；缺省使用插件配置 defaultOwnerRepo' };

/** 前置：令牌 + 仓库 + 客户端，失败直接返回结构化错误。 */
async function prepare(state, args, exec) {
  const token = await state.resolveToken();
  if (!token.ok) return { result: token.value };
  const repoRes = state.resolveRepo(args.ownerRepo);
  if (!repoRes.ok) return { result: repoRes.value };
  return { repo: repoRes.repo, client: state.client(token.token) };
}

/** ghd_issue_open：创建 Issue（写，需审批）。 */
export function ghdIssueOpenTool(state) {
  return defineTool({
    name: 'ghd_issue_open',
    description: '在 GitHub 仓库创建 Issue。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      title: { type: 'string', required: true, description: 'Issue 标题' },
      body: { type: 'string', description: 'Issue 正文（Markdown）' },
      labels: { type: 'array', items: { type: 'string' }, description: '标签名数组' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            number: { type: 'integer', required: true },
            url: { type: 'string', required: true },
            title: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        const payload = { title: args.title };
        if (typeof args.body === 'string' && args.body.trim().length > 0) payload.body = args.body;
        if (Array.isArray(args.labels) && args.labels.length > 0) payload.labels = args.labels;
        const res = await ready.client.request('POST', '/repos/' + ready.repo + '/issues', { body: payload, signal: exec.signal });
        return { number: res.data.number ?? 0, url: res.data.html_url ?? '', title: res.data.title ?? args.title, rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_issue_comment：评论 Issue / PR（写，需审批）。 */
export function ghdIssueCommentTool(state) {
  return defineTool({
    name: 'ghd_issue_comment',
    description: '评论 GitHub Issue 或 PR。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      issueNumber: { type: 'integer', required: true, description: 'Issue / PR 编号' },
      body: { type: 'string', required: true, description: '评论正文（Markdown）' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'integer', required: true },
            url: { type: 'string', required: true },
            issueNumber: { type: 'integer', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        const res = await ready.client.request('POST', '/repos/' + ready.repo + '/issues/' + args.issueNumber + '/comments', { body: { body: args.body }, signal: exec.signal });
        return { id: res.data.id ?? 0, url: res.data.html_url ?? '', issueNumber: args.issueNumber, rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_issue_close：关闭 Issue（写，需审批）。 */
export function ghdIssueCloseTool(state) {
  return defineTool({
    name: 'ghd_issue_close',
    description: '关闭 GitHub Issue（可附关闭原因）。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      issueNumber: { type: 'integer', required: true, description: 'Issue 编号' },
      stateReason: { type: 'string', description: 'completed | not_planned' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            number: { type: 'integer', required: true },
            url: { type: 'string', required: true },
            state: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        const payload = { state: 'closed' };
        if (args.stateReason === 'completed' || args.stateReason === 'not_planned') payload.state_reason = args.stateReason;
        const res = await ready.client.request('PATCH', '/repos/' + ready.repo + '/issues/' + args.issueNumber, { body: payload, signal: exec.signal });
        return { number: res.data.number ?? args.issueNumber, url: res.data.html_url ?? '', state: res.data.state ?? 'closed', rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_pr_create：创建 PR（写，需审批）。 */
export function ghdPrCreateTool(state) {
  return defineTool({
    name: 'ghd_pr_create',
    description: '创建 GitHub Pull Request。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      title: { type: 'string', required: true, description: 'PR 标题' },
      head: { type: 'string', required: true, description: '源分支（同仓库分支名，或 user:branch）' },
      base: { type: 'string', description: '目标分支，默认仓库默认分支' },
      body: { type: 'string', description: 'PR 正文（Markdown）' },
      draft: { type: 'boolean', description: '创建为草稿 PR' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            number: { type: 'integer', required: true },
            url: { type: 'string', required: true },
            title: { type: 'string', required: true },
            state: { type: 'string', required: true },
            draft: { type: 'boolean', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        const payload = { title: args.title, head: args.head };
        if (typeof args.base === 'string' && args.base.trim().length > 0) payload.base = args.base;
        if (typeof args.body === 'string' && args.body.trim().length > 0) payload.body = args.body;
        if (args.draft === true) payload.draft = true;
        const res = await ready.client.request('POST', '/repos/' + ready.repo + '/pulls', { body: payload, signal: exec.signal });
        return { number: res.data.number ?? 0, url: res.data.html_url ?? '', title: res.data.title ?? args.title, state: res.data.state ?? 'open', draft: res.data.draft === true, rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_pr_merge：合并 PR（写，需审批）。 */
export function ghdPrMergeTool(state) {
  return defineTool({
    name: 'ghd_pr_merge',
    description: '合并 GitHub PR，可选删除源分支。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      number: { type: 'integer', required: true, description: 'PR 编号' },
      mergeMethod: { type: 'string', description: 'merge | squash | rebase，默认 merge' },
      deleteBranch: { type: 'boolean', description: '合并后删除源分支' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            number: { type: 'integer', required: true },
            merged: { type: 'boolean', required: true },
            url: { type: 'string', required: true },
            sha: { type: 'string' },
            branchDeleted: { type: 'boolean', required: true },
            message: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        const method = ['merge', 'squash', 'rebase'].includes(args.mergeMethod) ? args.mergeMethod : 'merge';
        const res = await ready.client.request('PUT', '/repos/' + ready.repo + '/pulls/' + args.number + '/merge', { body: { merge_method: method }, signal: exec.signal });
        let branchDeleted = false;
        let extra = '';
        if (args.deleteBranch === true) {
          try {
            const prRes = await ready.client.request('GET', '/repos/' + ready.repo + '/pulls/' + args.number, { signal: exec.signal });
            const headRef = prRes.data.head?.ref;
            if (typeof headRef === 'string' && headRef.length > 0) {
              await ready.client.request('DELETE', '/repos/' + ready.repo + '/git/refs/heads/' + headRef, { signal: exec.signal });
              branchDeleted = true;
              extra = '；已删除分支 ' + headRef;
            }
          } catch { extra = '；分支删除失败（可能已删除或无权限）'; }
        }
        return {
          number: args.number,
          merged: res.data.merged === true,
          url: res.data.html_url ?? ('https://github.com/' + ready.repo + '/pull/' + args.number),
          sha: res.data.sha ?? '',
          branchDeleted,
          message: (res.data.message ?? 'merged') + extra,
          rateLimit: rateLimitValue(res.headers),
        };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_file_write：写入 / 删除仓库文件（写，需审批）。 */
export function ghdFileWriteTool(state) {
  return defineTool({
    name: 'ghd_file_write',
    description: '写入或删除 GitHub 仓库文件：action=write 创建/更新（更新需带 sha）；action=delete 删除（必须带 sha）。写操作，执行前需人工审批。',
    parameters: {
      action: { type: 'string', required: true, description: 'write | delete' },
      ownerRepo: OWNER_REPO_PARAM,
      path: { type: 'string', required: true, description: '仓库内文件路径' },
      content: { type: 'string', description: 'write 时的完整新内容' },
      message: { type: 'string', description: '提交信息' },
      sha: { type: 'string', description: '更新 / 删除已有文件时必填的 blob sha' },
      branch: { type: 'string', description: '目标分支，默认仓库默认分支' },
    },
    output: {
      schema: {
        oneOf: [
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'write' },
            path: { type: 'string', required: true },
            url: { type: 'string', required: true },
            sha: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'delete' },
            path: { type: 'string', required: true },
            url: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          ERROR_SCHEMA,
        ],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        if (args.action === 'write') {
          if (typeof args.content !== 'string') return errorValue('bad-args', 'write 需要 content（完整新内容）');
          const payload = { message: args.message ?? ('update ' + args.path), content: Buffer.from(args.content, 'utf8').toString('base64') };
          if (typeof args.sha === 'string' && args.sha.length > 0) payload.sha = args.sha;
          if (typeof args.branch === 'string' && args.branch.length > 0) payload.branch = args.branch;
          const res = await ready.client.request('PUT', '/repos/' + ready.repo + '/contents/' + encodeURIComponent(args.path), { body: payload, signal: exec.signal });
          return { kind: 'write', path: args.path, url: res.data.content?.html_url ?? '', sha: res.data.content?.sha ?? '', rateLimit: rateLimitValue(res.headers) };
        }
        if (args.action === 'delete') {
          if (typeof args.sha !== 'string' || args.sha.length === 0) return errorValue('bad-args', 'delete 必须带 sha（先 ghd_files read 拿到）');
          const payload = { message: args.message ?? ('delete ' + args.path), sha: args.sha };
          if (typeof args.branch === 'string' && args.branch.length > 0) payload.branch = args.branch;
          const res = await ready.client.request('DELETE', '/repos/' + ready.repo + '/contents/' + encodeURIComponent(args.path), { body: payload, signal: exec.signal });
          return { kind: 'delete', path: args.path, url: 'https://github.com/' + ready.repo + '/tree/' + (args.branch || 'HEAD') + '/' + args.path, rateLimit: rateLimitValue(res.headers) };
        }
        return errorValue('bad-action', 'action 必须是 write | delete');
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_action_dispatch：触发工作流（写，需审批）。 */
export function ghdActionDispatchTool(state) {
  return defineTool({
    name: 'ghd_action_dispatch',
    description: '手动触发 GitHub Actions 工作流（workflow_dispatch）。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      workflow: { type: 'string', required: true, description: '工作流文件名（如 ci.yml）或工作流 id' },
      ref: { type: 'string', required: true, description: '要运行的分支或标签' },
      inputs: { type: 'object', additionalProperties: false, properties: {}, description: '输入参数（仅当工作流声明了 workflow_dispatch inputs）' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            dispatched: { type: 'boolean', required: true },
            workflow: { type: 'string', required: true },
            ref: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        const payload = { ref: args.ref };
        if (args.inputs !== undefined && args.inputs !== null && typeof args.inputs === 'object') payload.inputs = args.inputs;
        const res = await ready.client.request('POST', '/repos/' + ready.repo + '/actions/workflows/' + encodeURIComponent(args.workflow) + '/dispatches', { body: payload, signal: exec.signal });
        return { dispatched: true, workflow: args.workflow, ref: args.ref, rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_release_create：创建 Release（写，需审批）。 */
export function ghdReleaseCreateTool(state) {
  return defineTool({
    name: 'ghd_release_create',
    description: '创建 GitHub Release。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      tag: { type: 'string', required: true, description: '标签名，如 v0.1.0（不存在会自动创建）' },
      name: { type: 'string', description: 'Release 标题，默认用标签名' },
      body: { type: 'string', description: '发布说明（Markdown）' },
      targetCommitish: { type: 'string', description: '提交 SHA 或分支，默认默认分支' },
      draft: { type: 'boolean', description: '创建为草稿' },
      prerelease: { type: 'boolean', description: '标记为预发布' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'integer', required: true },
            tag: { type: 'string', required: true },
            url: { type: 'string', required: true },
            name: { type: 'string' },
            draft: { type: 'boolean', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      try {
        const payload = { tag_name: args.tag };
        if (typeof args.name === 'string' && args.name.length > 0) payload.name = args.name;
        if (typeof args.body === 'string' && args.body.length > 0) payload.body = args.body;
        if (typeof args.targetCommitish === 'string' && args.targetCommitish.length > 0) payload.target_commitish = args.targetCommitish;
        if (args.draft === true) payload.draft = true;
        if (args.prerelease === true) payload.prerelease = true;
        const res = await ready.client.request('POST', '/repos/' + ready.repo + '/releases', { body: payload, signal: exec.signal });
        return { id: res.data.id ?? 0, tag: res.data.tag_name ?? args.tag, url: res.data.html_url ?? '', name: res.data.name ?? '', draft: res.data.draft === true, rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_branch_create：创建分支（写，需审批）。 */
export function ghdBranchCreateTool(state) {
  return defineTool({
    name: 'ghd_branch_create',
    description: '在 GitHub 仓库创建分支（从现有分支复制）。写操作，执行前需人工审批。',
    parameters: {
      ownerRepo: OWNER_REPO_PARAM,
      branch: { type: 'string', required: true, description: '新分支名，如 docs/changelog' },
      from: { type: 'string', description: '基于哪个分支，默认 main' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            ref: { type: 'string', required: true },
            sha: { type: 'string', required: true },
            url: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    async execute(args, exec) {
      const ready = await prepare(state, args, exec);
      if (ready.result !== undefined) return ready.result;
      const from = typeof args.from === 'string' && args.from.length > 0 ? args.from : 'main';
      try {
        const baseRes = await ready.client.request('GET', '/repos/' + ready.repo + '/git/refs/heads/' + encodeURIComponent(from), { signal: exec.signal });
        const res = await ready.client.request('POST', '/repos/' + ready.repo + '/git/refs', { body: { ref: 'refs/heads/' + args.branch, sha: baseRes.data.object?.sha }, signal: exec.signal });
        return { ref: res.data.ref ?? ('refs/heads/' + args.branch), sha: res.data.object?.sha ?? '', url: 'https://github.com/' + ready.repo + '/tree/' + args.branch, rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}
