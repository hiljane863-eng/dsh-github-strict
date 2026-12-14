import z from '@deepseek-ai/schemastery';

/**
 * 插件配置（cordis.yml / patch 行 config 均可覆盖）。
 */
export const ALL_ACTIONS = ['issue.create', 'issue.comment', 'issue.close', 'pr.create', 'pr.merge', 'file.write', 'branch.create', 'action.dispatch', 'release.create'];

export const Config = z.object({
  tokenRef: z.string().default('GITHUB_TOKEN').description('凭据引用名 / 环境变量名，令牌本身永不写入配置。'),
  defaultOwnerRepo: z.string().default('').description('缺省仓库 owner/name。'),
  apiBase: z.string().default('https://api.github.com'),
  maxFileChars: z.number().default(200000).description('文件读取的字符上限。'),
  allowedActions: z.array(z.string()).default(ALL_ACTIONS).description('允许的远程写动作白名单。'),
}).description('dsh-github-strict 配置');
