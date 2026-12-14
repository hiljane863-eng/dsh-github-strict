/**
 * GitHub REST 客户端：Bearer 令牌、429 重试、速率限制读取。
 * @module dsh-github-strict/github
 */

export class GitHubHttpError extends Error {
  constructor(status, message, remaining, resetAt) {
    super(message);
    this.name = 'GitHubHttpError';
    this.status = status;
    this.remaining = remaining;
    this.resetAt = resetAt;
  }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal !== undefined && signal.aborted) { reject(new DOMException('aborted', 'AbortError')); return; }
    const timer = setTimeout(resolve, ms);
    if (signal !== undefined) {
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
    }
  });
}

export function githubClient(token, apiBase) {
  const base = String(apiBase).replace(/\/+$/, '');
  return {
    async request(method, path, options) {
      const opts = options ?? {};
      const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await fetch(base + path, {
          method,
          signal: opts.signal,
          headers: {
            accept: opts.accept ?? 'application/vnd.github+json',
            authorization: 'Bearer ' + token,
            'content-type': 'application/json',
            'user-agent': 'dsh-github-strict',
            'x-github-api-version': '2022-11-28',
          },
          body,
        });
        const text = await res.text();
        let data = null;
        if (text.length > 0) { try { data = JSON.parse(text); } catch { /* 非 JSON 响应体 */ } }
        const remainingRaw = res.headers.get('x-ratelimit-remaining');
        const resetRaw = res.headers.get('x-ratelimit-reset');
        const remaining = remainingRaw !== null && /^\d+$/.test(remainingRaw) ? parseInt(remainingRaw, 10) : null;
        const resetAt = resetRaw !== null && /^\d+$/.test(resetRaw) ? parseInt(resetRaw, 10) : null;
        if (res.status === 429 && attempt < 2) {
          const retryAfter = parseInt(res.headers.get('retry-after') ?? '', 10);
          const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 60) * 1000 : 1000 * (attempt + 1);
          await sleep(waitMs, opts.signal);
          continue;
        }
        if (res.status === 403 && remaining === 0) {
          throw new GitHubHttpError(403, 'GitHub API 速率限制已用完', 0, resetAt);
        }
        if (!res.ok) {
          throw new GitHubHttpError(res.status, data?.message ?? ('GitHub API ' + res.status), remaining, resetAt);
        }
        return { data: data ?? {}, headers: res.headers, status: res.status };
      }
      throw new GitHubHttpError(429, 'GitHub API 限流（重试耗尽）', null, null);
    },
  };
}
