/**
 * 共享的错误 / 速率限制 schema 与帮助函数。
 * @module dsh-github-strict/errors
 */

export const RATE_LIMIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    remaining: { type: 'integer' },
    resetAt: { type: 'integer' },
  },
};

export const ERROR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', required: true, const: 'error' },
    code: { type: 'string', required: true },
    message: { type: 'string', required: true },
    guidance: { type: 'string' },
  },
};

export function errorValue(code, message, guidance) {
  return guidance === undefined ? { status: 'error', code, message } : { status: 'error', code, message, guidance };
}

export function rateLimitValue(headers) {
  const remaining = headers.get('x-ratelimit-remaining');
  const resetAt = headers.get('x-ratelimit-reset');
  const value = {};
  if (remaining !== null && /^\d+$/.test(remaining)) value.remaining = parseInt(remaining, 10);
  if (resetAt !== null && /^\d+$/.test(resetAt)) value.resetAt = parseInt(resetAt, 10);
  return Object.keys(value).length > 0 ? value : undefined;
}

export function jsonRender(_args, value) {
  const text = value !== null && typeof value === 'object' && value.status === 'error'
    ? 'ERROR ' + value.code + ': ' + value.message + (value.guidance !== undefined ? '\n' + value.guidance : '')
    : JSON.stringify(value, null, 2);
  return [{ type: 'text', text }];
}

export function githubErrorValue(error) {
  if (error !== null && typeof error === 'object' && typeof error.status === 'number') {
    const guidance = error.status === 401
      ? '令牌无效或已过期：请更新 GITHUB_TOKEN（PAT 或设备码令牌）。'
      : error.status === 403 && error.remaining === 0
        ? 'API 速率限制已用完，请在 ' + new Date((error.resetAt ?? 0) * 1000).toISOString() + ' 后重试。'
        : error.status === 404
          ? '资源不存在，或令牌没有访问该仓库的权限。'
          : undefined;
    return errorValue('http-' + error.status, 'GitHub API ' + error.status + ': ' + (error.message ?? ''), guidance);
  }
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes('aborted')) return errorValue('aborted', '调用被取消');
  return errorValue('network', '网络错误: ' + msg);
}
