import { defineTool } from '@deepseek-ai/dsh-tools';
import { ERROR_SCHEMA, RATE_LIMIT_SCHEMA, errorValue, rateLimitValue, githubErrorValue, jsonRender } from './errors.js';

const OWNER_REPO_PARAM = { type: 'string', description: '仓库 owner/name；缺省使用插件配置 defaultOwnerRepo' };

function clamp(value, def, max) {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : def;
  return Math.min(Math.max(Math.floor(n), 1), max);
}

function issueItem(d) {
  return {
    number: d.number ?? 0,
    title: d.title ?? '',
    state: d.state ?? 'open',
    kind: d.pull_request !== undefined && d.pull_request !== null ? 'pr' : 'issue',
    author: d.user?.login ?? '',
    url: d.html_url ?? '',
    comments: d.comments ?? 0,
    createdAt: d.created_at ?? '',
  };
}

/** ghd_status：连接状态总览。 */
export function ghdStatusTool(state) {
  return defineTool({
    name: 'ghd_status',
    description: 'GitHub 直连状态：当前登录账号、令牌来源、权限范围、速率限制。只读、可并发。',
    parameters: {},
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            login: { type: 'string', required: true },
            name: { type: 'string' },
            avatarUrl: { type: 'string' },
            tokenSource: { type: 'string', required: true },
            scopes: { type: 'array', required: true, items: { type: 'string' } },
            apiBase: { type: 'string', required: true },
            defaultOwnerRepo: { type: 'string' },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const token = await state.resolveToken();
      if (!token.ok) return token.value;
      try {
        const res = await state.client(token.token).request('GET', '/user', { signal: exec.signal });
        const scopes = (res.headers.get('x-oauth-scopes') ?? '').split(',').map((s) => s.trim()).filter((s) => s.length > 0);
        return {
          login: res.data.login ?? '',
          name: res.data.name ?? '',
          avatarUrl: res.data.avatar_url ?? '',
          tokenSource: token.source,
          scopes,
          apiBase: String(state.config.apiBase),
          ...(state.config.defaultOwnerRepo ? { defaultOwnerRepo: state.config.defaultOwnerRepo } : {}),
          rateLimit: rateLimitValue(res.headers),
        };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_repos：仓库读取。 */
export function ghdReposTool(state) {
  return defineTool({
    name: 'ghd_repos',
    description: 'GitHub 仓库读取：action=list 列出你的仓库；action=get 读一个仓库的元数据；action=branches 列分支；action=tags 列标签。只读、可并发。',
    parameters: {
      action: { type: 'string', required: true, description: 'list | get | branches | tags' },
      ownerRepo: OWNER_REPO_PARAM,
      limit: { type: 'integer', description: '列表条数上限，默认 20，最大 50' },
    },
    output: {
      schema: {
        oneOf: [
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'list' },
            total: { type: 'integer', required: true },
            items: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              repo: { type: 'string', required: true },
              description: { type: 'string', required: true },
              visibility: { type: 'string', required: true },
              defaultBranch: { type: 'string', required: true },
              stars: { type: 'integer', required: true },
              forks: { type: 'integer', required: true },
              language: { type: 'string', required: true },
              url: { type: 'string', required: true },
              updatedAt: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'get' },
            repo: { type: 'string', required: true },
            description: { type: 'string', required: true },
            defaultBranch: { type: 'string', required: true },
            visibility: { type: 'string', required: true },
            stars: { type: 'integer', required: true },
            forks: { type: 'integer', required: true },
            openIssues: { type: 'integer', required: true },
            language: { type: 'string', required: true },
            license: { type: 'string', required: true },
            topics: { type: 'array', required: true, items: { type: 'string' } },
            url: { type: 'string', required: true },
            updatedAt: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'branches' },
            repo: { type: 'string', required: true },
            total: { type: 'integer', required: true },
            items: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              name: { type: 'string', required: true },
              protected: { type: 'boolean', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'tags' },
            repo: { type: 'string', required: true },
            total: { type: 'integer', required: true },
            items: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              name: { type: 'string', required: true },
              sha: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          ERROR_SCHEMA,
        ],
      },
      render: jsonRender,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const token = await state.resolveToken();
      if (!token.ok) return token.value;
      const client = state.client(token.token);
      try {
        if (args.action === 'list') {
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/user/repos?per_page=' + limit + '&sort=updated', { signal: exec.signal });
          const items = (Array.isArray(res.data) ? res.data : []).map((r) => ({
            repo: r.full_name ?? '',
            description: r.description ?? '',
            visibility: r.visibility ?? 'unknown',
            defaultBranch: r.default_branch ?? '',
            stars: r.stargazers_count ?? 0,
            forks: r.forks_count ?? 0,
            language: r.language ?? '',
            url: r.html_url ?? '',
            updatedAt: r.updated_at ?? '',
          }));
          return { kind: 'list', total: items.length, items, rateLimit: rateLimitValue(res.headers) };
        }
        const repoRes = state.resolveRepo(args.ownerRepo);
        if (!repoRes.ok) return repoRes.value;
        if (args.action === 'get') {
          const res = await client.request('GET', '/repos/' + repoRes.repo, { signal: exec.signal });
          const d = res.data;
          return {
            kind: 'get', repo: repoRes.repo,
            description: d.description ?? '', defaultBranch: d.default_branch ?? '', visibility: d.visibility ?? 'unknown',
            stars: d.stargazers_count ?? 0, forks: d.forks_count ?? 0, openIssues: d.open_issues_count ?? 0,
            language: d.language ?? '', license: d.license?.spdx_id ?? '', topics: d.topics ?? [],
            url: d.html_url ?? '', updatedAt: d.updated_at ?? '', rateLimit: rateLimitValue(res.headers),
          };
        }
        if (args.action === 'branches') {
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/branches?per_page=' + limit, { signal: exec.signal });
          const items = (Array.isArray(res.data) ? res.data : []).map((b) => ({ name: b.name ?? '', protected: b.protected === true }));
          return { kind: 'branches', repo: repoRes.repo, total: items.length, items, rateLimit: rateLimitValue(res.headers) };
        }
        if (args.action === 'tags') {
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/tags?per_page=' + limit, { signal: exec.signal });
          const items = (Array.isArray(res.data) ? res.data : []).map((t) => ({ name: t.name ?? '', sha: t.commit?.sha ?? '' }));
          return { kind: 'tags', repo: repoRes.repo, total: items.length, items, rateLimit: rateLimitValue(res.headers) };
        }
        return errorValue('bad-action', 'action 必须是 list | get | branches | tags');
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_issues：Issue 读取。 */
export function ghdIssuesTool(state) {
  return defineTool({
    name: 'ghd_issues',
    description: 'GitHub Issue 读取：action=list 列 Issue（含 PR）；action=get 读一个 Issue 的详情和正文；action=comments 读评论。只读、可并发。',
    parameters: {
      action: { type: 'string', required: true, description: 'list | get | comments' },
      ownerRepo: OWNER_REPO_PARAM,
      issueNumber: { type: 'integer', description: 'get / comments 时的 Issue 编号' },
      state: { type: 'string', description: 'open | closed | all，默认 open' },
      limit: { type: 'integer', description: '列表条数上限，默认 20，最大 50' },
    },
    output: {
      schema: {
        oneOf: [
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'list' },
            repo: { type: 'string', required: true },
            total: { type: 'integer', required: true },
            items: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              number: { type: 'integer', required: true },
              title: { type: 'string', required: true },
              state: { type: 'string', required: true },
              kind: { type: 'string', required: true },
              author: { type: 'string', required: true },
              url: { type: 'string', required: true },
              comments: { type: 'integer', required: true },
              createdAt: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'get' },
            repo: { type: 'string', required: true },
            issue: { type: 'object', required: true, additionalProperties: false, properties: {
              number: { type: 'integer', required: true },
              title: { type: 'string', required: true },
              state: { type: 'string', required: true },
              kind: { type: 'string', required: true },
              author: { type: 'string', required: true },
              url: { type: 'string', required: true },
              comments: { type: 'integer', required: true },
              createdAt: { type: 'string', required: true },
            } },
            body: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'comments' },
            repo: { type: 'string', required: true },
            issueNumber: { type: 'integer', required: true },
            total: { type: 'integer', required: true },
            items: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              id: { type: 'integer', required: true },
              user: { type: 'string', required: true },
              body: { type: 'string', required: true },
              createdAt: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          ERROR_SCHEMA,
        ],
      },
      render: jsonRender,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const token = await state.resolveToken();
      if (!token.ok) return token.value;
      const repoRes = state.resolveRepo(args.ownerRepo);
      if (!repoRes.ok) return repoRes.value;
      const client = state.client(token.token);
      try {
        if (args.action === 'list') {
          const stateFilter = ['open', 'closed', 'all'].includes(args.state) ? args.state : 'open';
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/issues?state=' + stateFilter + '&per_page=' + limit, { signal: exec.signal });
          const items = (Array.isArray(res.data) ? res.data : []).map(issueItem);
          return { kind: 'list', repo: repoRes.repo, total: items.length, items, rateLimit: rateLimitValue(res.headers) };
        }
        const n = args.issueNumber;
        if (typeof n !== 'number' || !Number.isFinite(n)) return errorValue('bad-args', 'issueNumber 必填（整数）');
        if (args.action === 'get') {
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/issues/' + n, { signal: exec.signal });
          return {
            kind: 'get', repo: repoRes.repo, issue: issueItem(res.data),
            body: String(res.data.body ?? '').slice(0, 8000), rateLimit: rateLimitValue(res.headers),
          };
        }
        if (args.action === 'comments') {
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/issues/' + n + '/comments?per_page=' + limit, { signal: exec.signal });
          const items = (Array.isArray(res.data) ? res.data : []).map((c) => ({ id: c.id ?? 0, user: c.user?.login ?? '', body: String(c.body ?? '').slice(0, 4000), createdAt: c.created_at ?? '' }));
          return { kind: 'comments', repo: repoRes.repo, issueNumber: n, total: items.length, items, rateLimit: rateLimitValue(res.headers) };
        }
        return errorValue('bad-action', 'action 必须是 list | get | comments');
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_pulls：PR 读取。 */
export function ghdPullsTool(state) {
  return defineTool({
    name: 'ghd_pulls',
    description: 'GitHub PR 读取：action=list 列 PR；action=get 读一个 PR 的元数据、正文、可合并状态与改动文件。只读、可并发。',
    parameters: {
      action: { type: 'string', required: true, description: 'list | get' },
      ownerRepo: OWNER_REPO_PARAM,
      number: { type: 'integer', description: 'get 时的 PR 编号' },
      state: { type: 'string', description: 'open | closed | all，默认 open' },
      limit: { type: 'integer', description: '列表条数上限，默认 20，最大 50' },
    },
    output: {
      schema: {
        oneOf: [
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'list' },
            repo: { type: 'string', required: true },
            total: { type: 'integer', required: true },
            items: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              number: { type: 'integer', required: true },
              title: { type: 'string', required: true },
              state: { type: 'string', required: true },
              author: { type: 'string', required: true },
              head: { type: 'string', required: true },
              base: { type: 'string', required: true },
              draft: { type: 'boolean', required: true },
              url: { type: 'string', required: true },
              createdAt: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'get' },
            repo: { type: 'string', required: true },
            number: { type: 'integer', required: true },
            title: { type: 'string', required: true },
            state: { type: 'string', required: true },
            author: { type: 'string', required: true },
            head: { type: 'string', required: true },
            base: { type: 'string', required: true },
            url: { type: 'string', required: true },
            additions: { type: 'integer', required: true },
            deletions: { type: 'integer', required: true },
            draft: { type: 'boolean', required: true },
            mergeable: { type: 'boolean' },
            body: { type: 'string' },
            files: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              path: { type: 'string', required: true },
              added: { type: 'integer', required: true },
              removed: { type: 'integer', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          ERROR_SCHEMA,
        ],
      },
      render: jsonRender,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const token = await state.resolveToken();
      if (!token.ok) return token.value;
      const repoRes = state.resolveRepo(args.ownerRepo);
      if (!repoRes.ok) return repoRes.value;
      const client = state.client(token.token);
      try {
        if (args.action === 'list') {
          const stateFilter = ['open', 'closed', 'all'].includes(args.state) ? args.state : 'open';
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/pulls?state=' + stateFilter + '&per_page=' + limit, { signal: exec.signal });
          const items = (Array.isArray(res.data) ? res.data : []).map((p) => ({
            number: p.number ?? 0, title: p.title ?? '', state: p.state ?? '',
            author: p.user?.login ?? '', head: p.head?.ref ?? '', base: p.base?.ref ?? '',
            draft: p.draft === true, url: p.html_url ?? '', createdAt: p.created_at ?? '',
          }));
          return { kind: 'list', repo: repoRes.repo, total: items.length, items, rateLimit: rateLimitValue(res.headers) };
        }
        if (args.action === 'get') {
          const n = args.number;
          if (typeof n !== 'number' || !Number.isFinite(n)) return errorValue('bad-args', 'number 必填（整数）');
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/pulls/' + n, { signal: exec.signal });
          const filesRes = await client.request('GET', '/repos/' + repoRes.repo + '/pulls/' + n + '/files?per_page=50', { signal: exec.signal });
          const d = res.data;
          const value = {
            kind: 'get', repo: repoRes.repo, number: d.number ?? n, title: d.title ?? '', state: d.state ?? '',
            author: d.user?.login ?? '', head: d.head?.ref ?? '', base: d.base?.ref ?? '', url: d.html_url ?? '',
            additions: d.additions ?? 0, deletions: d.deletions ?? 0, draft: d.draft === true,
            body: String(d.body ?? '').slice(0, 8000),
            files: (Array.isArray(filesRes.data) ? filesRes.data : []).map((f) => ({ path: f.filename ?? '', added: f.additions ?? 0, removed: f.deletions ?? 0 })),
            rateLimit: rateLimitValue(res.headers),
          };
          if (typeof d.mergeable === 'boolean') value.mergeable = d.mergeable;
          return value;
        }
        return errorValue('bad-action', 'action 必须是 list | get');
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_files：读取仓库文件。 */
export function ghdFilesTool(state) {
  return defineTool({
    name: 'ghd_files',
    description: '读取 GitHub 仓库里的一个文件（base64 解码后的文本，超长自动截断）。只读、可并发。',
    parameters: {
      action: { type: 'string', required: true, description: 'read' },
      ownerRepo: OWNER_REPO_PARAM,
      path: { type: 'string', required: true, description: '仓库内文件路径，如 src/index.js' },
      ref: { type: 'string', description: '分支 / 标签 / 提交 SHA，默认仓库默认分支' },
    },
    output: {
      schema: {
        oneOf: [{
          type: 'object',
          additionalProperties: false,
          properties: {
            path: { type: 'string', required: true },
            ref: { type: 'string', required: true },
            size: { type: 'integer', required: true },
            truncated: { type: 'boolean', required: true },
            content: { type: 'string', required: true },
            sha: { type: 'string', required: true },
            url: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          },
        }, ERROR_SCHEMA],
      },
      render: jsonRender,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      if (args.action !== 'read') return errorValue('bad-action', 'action 必须是 read');
      const token = await state.resolveToken();
      if (!token.ok) return token.value;
      const repoRes = state.resolveRepo(args.ownerRepo);
      if (!repoRes.ok) return repoRes.value;
      const client = state.client(token.token);
      try {
        const query = args.ref ? '?ref=' + encodeURIComponent(args.ref) : '';
        const res = await client.request('GET', '/repos/' + repoRes.repo + '/contents/' + encodeURIComponent(args.path) + query, { signal: exec.signal });
        if (Array.isArray(res.data)) return errorValue('is-directory', '目标是一个目录，请传具体文件路径');
        const raw = typeof res.data.content === 'string' ? Buffer.from(res.data.content, 'base64').toString('utf8') : '';
        const maxChars = Math.max(1000, Math.floor(state.config.maxFileChars));
        const truncated = raw.length > maxChars;
        return {
          path: args.path,
          ref: String(args.ref ?? ''),
          size: res.data.size ?? 0,
          truncated,
          content: truncated ? raw.slice(0, maxChars) : raw,
          sha: res.data.sha ?? '',
          url: res.data.html_url ?? '',
          rateLimit: rateLimitValue(res.headers),
        };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_actions：Actions 读取。 */
export function ghdActionsTool(state) {
  return defineTool({
    name: 'ghd_actions',
    description: 'GitHub Actions 读取：action=runs 列最近运行；action=workflows 列工作流；action=run 读一次运行的状态与结论。只读、可并发。',
    parameters: {
      action: { type: 'string', required: true, description: 'runs | workflows | run' },
      ownerRepo: OWNER_REPO_PARAM,
      runId: { type: 'integer', description: 'run 时的运行 id' },
      limit: { type: 'integer', description: '列表条数上限，默认 20，最大 50' },
    },
    output: {
      schema: {
        oneOf: [
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'runs' },
            repo: { type: 'string', required: true },
            total: { type: 'integer', required: true },
            runs: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              id: { type: 'integer', required: true },
              name: { type: 'string', required: true },
              status: { type: 'string', required: true },
              conclusion: { type: 'string', required: true },
              headBranch: { type: 'string', required: true },
              headSha: { type: 'string', required: true },
              url: { type: 'string', required: true },
              updatedAt: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'workflows' },
            repo: { type: 'string', required: true },
            total: { type: 'integer', required: true },
            workflows: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              id: { type: 'integer', required: true },
              name: { type: 'string', required: true },
              path: { type: 'string', required: true },
              state: { type: 'string', required: true },
              url: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'run' },
            repo: { type: 'string', required: true },
            id: { type: 'integer', required: true },
            name: { type: 'string', required: true },
            status: { type: 'string', required: true },
            conclusion: { type: 'string', required: true },
            headBranch: { type: 'string', required: true },
            headSha: { type: 'string', required: true },
            url: { type: 'string', required: true },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          ERROR_SCHEMA,
        ],
      },
      render: jsonRender,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const token = await state.resolveToken();
      if (!token.ok) return token.value;
      const repoRes = state.resolveRepo(args.ownerRepo);
      if (!repoRes.ok) return repoRes.value;
      const client = state.client(token.token);
      try {
        if (args.action === 'runs') {
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/actions/runs?per_page=' + limit, { signal: exec.signal });
          const runs = (Array.isArray(res.data.workflow_runs) ? res.data.workflow_runs : []).map((r) => ({
            id: r.id ?? 0, name: r.name ?? '', status: r.status ?? '', conclusion: r.conclusion ?? '',
            headBranch: r.head_branch ?? '', headSha: r.head_sha ?? '', url: r.html_url ?? '', updatedAt: r.updated_at ?? '',
          }));
          return { kind: 'runs', repo: repoRes.repo, total: res.data.total_count ?? runs.length, runs, rateLimit: rateLimitValue(res.headers) };
        }
        if (args.action === 'workflows') {
          const limit = clamp(args.limit, 20, 50);
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/actions/workflows?per_page=' + limit, { signal: exec.signal });
          const workflows = (Array.isArray(res.data.workflows) ? res.data.workflows : []).map((wf) => ({
            id: wf.id ?? 0, name: wf.name ?? '', path: wf.path ?? '', state: wf.state ?? '', url: wf.html_url ?? '',
          }));
          return { kind: 'workflows', repo: repoRes.repo, total: res.data.total_count ?? workflows.length, workflows, rateLimit: rateLimitValue(res.headers) };
        }
        if (args.action === 'run') {
          const runId = args.runId;
          if (typeof runId !== 'number' || !Number.isFinite(runId)) return errorValue('bad-args', 'runId 必填（整数）');
          const res = await client.request('GET', '/repos/' + repoRes.repo + '/actions/runs/' + runId, { signal: exec.signal });
          const d = res.data;
          return {
            kind: 'run', repo: repoRes.repo, id: d.id ?? runId, name: d.name ?? '', status: d.status ?? '', conclusion: d.conclusion ?? '',
            headBranch: d.head_branch ?? '', headSha: d.head_sha ?? '', url: d.html_url ?? '', rateLimit: rateLimitValue(res.headers),
          };
        }
        return errorValue('bad-action', 'action 必须是 runs | workflows | run');
      } catch (error) { return githubErrorValue(error); }
    },
  });
}

/** ghd_releases：Release 读取。 */
export function ghdReleasesTool(state) {
  return defineTool({
    name: 'ghd_releases',
    description: 'GitHub Release 读取：action=list 列最近 Release。只读、可并发。',
    parameters: {
      action: { type: 'string', required: true, description: 'list' },
      ownerRepo: OWNER_REPO_PARAM,
      limit: { type: 'integer', description: '列表条数上限，默认 20，最大 50' },
    },
    output: {
      schema: {
        oneOf: [
          { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', required: true, const: 'list' },
            repo: { type: 'string', required: true },
            total: { type: 'integer', required: true },
            releases: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: {
              tag: { type: 'string', required: true },
              name: { type: 'string', required: true },
              draft: { type: 'boolean', required: true },
              prerelease: { type: 'boolean', required: true },
              author: { type: 'string', required: true },
              url: { type: 'string', required: true },
              publishedAt: { type: 'string', required: true },
            } } },
            rateLimit: RATE_LIMIT_SCHEMA,
          } },
          ERROR_SCHEMA,
        ],
      },
      render: jsonRender,
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      if (args.action !== 'list') return errorValue('bad-action', 'action 必须是 list');
      const token = await state.resolveToken();
      if (!token.ok) return token.value;
      const repoRes = state.resolveRepo(args.ownerRepo);
      if (!repoRes.ok) return repoRes.value;
      const client = state.client(token.token);
      try {
        const limit = clamp(args.limit, 20, 50);
        const res = await client.request('GET', '/repos/' + repoRes.repo + '/releases?per_page=' + limit, { signal: exec.signal });
        const releases = (Array.isArray(res.data) ? res.data : []).map((r) => ({
          tag: r.tag_name ?? '', name: r.name ?? '', draft: r.draft === true, prerelease: r.prerelease === true,
          author: r.author?.login ?? '', url: r.html_url ?? '', publishedAt: r.published_at ?? '',
        }));
        return { kind: 'list', repo: repoRes.repo, total: releases.length, releases, rateLimit: rateLimitValue(res.headers) };
      } catch (error) { return githubErrorValue(error); }
    },
  });
}
