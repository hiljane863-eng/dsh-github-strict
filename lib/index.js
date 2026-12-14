import { Config } from './config.js';
import { createState } from './state.js';
import { ghdStatusTool, ghdReposTool, ghdIssuesTool, ghdPullsTool, ghdFilesTool, ghdActionsTool, ghdReleasesTool } from './tools-read.js';
import { ghdIssueOpenTool, ghdIssueCommentTool, ghdIssueCloseTool, ghdPrCreateTool, ghdPrMergeTool, ghdFileWriteTool, ghdBranchCreateTool, ghdActionDispatchTool, ghdReleaseCreateTool } from './tools-write.js';
import { ghdLoginTool } from './tools-login.js';
import { registerApprovalGate } from './approval-gate.js';

export const name = 'dsh-github-strict';
// 只注入所有 profile 都保证存在的服务；credentials 通过 ctx.get 按需获取（没有时退到环境变量）。
export const inject = ['tools', 'approval'];
export { Config };

export function apply(ctx, config) {
  const state = createState(ctx, config);
  // 读工具：免审批、可并发
  ctx.tools.register(ghdStatusTool(state));
  ctx.tools.register(ghdReposTool(state));
  ctx.tools.register(ghdIssuesTool(state));
  ctx.tools.register(ghdPullsTool(state));
  ctx.tools.register(ghdFilesTool(state));
  ctx.tools.register(ghdActionsTool(state));
  ctx.tools.register(ghdReleasesTool(state));
  // 直连登录：只写本地凭据
  ctx.tools.register(ghdLoginTool(state));
  // 写工具：全部经审批门
  ctx.tools.register(ghdIssueOpenTool(state));
  ctx.tools.register(ghdIssueCommentTool(state));
  ctx.tools.register(ghdIssueCloseTool(state));
  ctx.tools.register(ghdPrCreateTool(state));
  ctx.tools.register(ghdPrMergeTool(state));
  ctx.tools.register(ghdFileWriteTool(state));
  ctx.tools.register(ghdBranchCreateTool(state));
  ctx.tools.register(ghdActionDispatchTool(state));
  ctx.tools.register(ghdReleaseCreateTool(state));
  ctx.effect(() => registerApprovalGate(ctx, state));
}
