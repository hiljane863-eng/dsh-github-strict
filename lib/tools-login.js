import { defineTool } from '@deepseek-ai/dsh-tools';
import { ERROR_SCHEMA, errorValue, jsonRender } from './errors.js';

function maskToken(token) {
  if (token.length <= 8) return '***';
  return token.slice(0, 3) + '…' + token.slice(-3);
}

/** ghd_login：直连登录（只写本地凭据，不经远程写审批）。 */
export function ghdLoginTool(state) {
  return defineTool({
    name: 'ghd_login',
    description: 'GitHub 直连登录（本地凭据写入）：action=pat-set 把个人访问令牌存入 DSH 凭据库；action=pat-clear 清除。令牌只进凭据库，返回值只含指纹，不会回显令牌。',
    parameters: {
      action: { type: 'string', required: true, description: 'pat-set | pat-clear' },
      token: { type: 'string', description: 'pat-set 时的 GitHub 个人访问令牌（ghp_ / github_pat_ 开头）' },
    },
    output: {
      schema: {
        oneOf: [
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'pat-set' },
            ref: { type: 'string', required: true },
            fingerprint: { type: 'string', required: true },
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'pat-clear' },
            ref: { type: 'string', required: true },
          } },
          ERROR_SCHEMA,
        ],
      },
      render: jsonRender,
    },
    async execute(args) {
      if (args.action === 'pat-set') {
        const token = String(args.token ?? '').trim();
        if (token.length < 20 || /\s/.test(token)) return errorValue('bad-token', '令牌格式不正确', '请粘贴完整的 GitHub 个人访问令牌（ghp_ 或 github_pat_ 开头）。');
        if (!state.hasCredentials) return errorValue('no-credentials-service', '当前运行环境没有凭据服务（如 headless/CLI profile）', '请改用环境变量 ' + state.config.tokenRef + '，或在桌面应用里使用 ghd_login。');
        try {
          await state.setRef(state.config.tokenRef, token);
          return { kind: 'pat-set', ref: state.config.tokenRef, fingerprint: maskToken(token) };
        } catch (e) { return errorValue('credential-write-failed', '写入凭据失败', e instanceof Error ? e.message : String(e)); }
      }
      if (args.action === 'pat-clear') {
        if (!state.hasCredentials) return errorValue('no-credentials-service', '当前运行环境没有凭据服务', '请直接删除凭据文件或环境变量里的 ' + state.config.tokenRef + '。');
        try {
          await state.unsetRef(state.config.tokenRef);
          return { kind: 'pat-clear', ref: state.config.tokenRef };
        } catch (e) { return errorValue('credential-write-failed', '清除凭据失败', e instanceof Error ? e.message : String(e)); }
      }
      return errorValue('bad-action', 'action 必须是 pat-set 或 pat-clear');
    },
  });
}
