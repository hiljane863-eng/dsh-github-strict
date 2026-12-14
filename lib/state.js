import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { githubClient } from './github.js';
import { errorValue } from './errors.js';

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export function createState(ctx, config) {
  const credentials = ctx.get('credentials');
  const hasCredentials = credentials !== undefined && credentials !== null
    && typeof credentials.resolve === 'function' && typeof credentials.set === 'function';
  return {
    config,
    hasCredentials,
    async resolveToken() {
      if (hasCredentials) {
        try {
          const ref = credentialRef(config.tokenRef);
          const resolved = await credentials.resolve(ref);
          if (resolved !== undefined && resolved !== null && typeof resolved.value === 'string' && resolved.value.length > 0) {
            return { ok: true, token: resolved.value, source: 'credentials' };
          }
        } catch { /* 落到环境变量 */ }
      }
      const env = process.env[config.tokenRef];
      if (typeof env === 'string' && env.length > 0) return { ok: true, token: env, source: 'env' };
      return {
        ok: false,
        value: errorValue(
          'no-token',
          '没有找到 GitHub 令牌',
          '配置方法（任选其一）：1) 在 $DSH_HOME/.credentials.yaml 的 refs 下设置 ' + config.tokenRef + '；2) 设置环境变量 ' + config.tokenRef + '；3) 在提供凭据服务的 profile（如桌面应用）里调用 ghd_login（action=pat-set）把令牌存入凭据库。推荐 classic PAT，勾选 repo 与 workflow 权限。'
        ),
      };
    },
    resolveRepo(ownerRepo) {
      const value = String(ownerRepo ?? '').trim() || String(config.defaultOwnerRepo ?? '').trim();
      if (!REPO_PATTERN.test(value)) {
        return { ok: false, value: errorValue('no-repo', '缺少仓库参数', '请传 ownerRepo（形如 owner/name），或在插件配置里设置 defaultOwnerRepo。') };
      }
      return { ok: true, repo: value };
    },
    client(token) { return githubClient(token, config.apiBase); },
    async setRef(refName, value) {
      if (!hasCredentials) throw new Error('no-credentials-service');
      return credentials.set(credentialRef(refName), value);
    },
    async unsetRef(refName) {
      if (!hasCredentials) throw new Error('no-credentials-service');
      return credentials.unset(credentialRef(refName));
    },
  };
}
