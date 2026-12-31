# dsh-github-strict

直连 GitHub 的 DeepSeek Harness（DSH）**严格插件**（兼容 DSH 0.4.x）。用你自己的 GitHub 账号（Google 账号登录的 GitHub 也一样）直连 api.github.com，
在 DSH 里直接控制仓库、Issue、PR、Actions、文件与 Release。

## 严格设计（为什么说它"严格"）

- **令牌不进配置**：PAT 只存在 DSH 凭据库（`$DSH_HOME/.credentials.yaml` 的 `refs.GITHUB_TOKEN`）或环境变量里，插件配置里永远只有引用名。
- **写操作必过审批**：所有远程写工具（建 Issue / 评论 / 关 Issue / 建 PR / 合并 PR / 写文件 / 删文件 / 触发工作流 / 建 Release）都在 `tools/pre-execute` 审批门上拦截，
   先过 `allowedActions` 白名单，再走 DSH 官方审批卡；会话策略是"永不询问 + 完全访问"时按官方通道自动放行，其余情况无人审批即失败关闭。
- **读免审、写受限**：7 个读工具永不弹审批；写工具无法绕过审批门。
- **429 自动退避重试**，每次结果都带回 `x-ratelimit-remaining / reset` 速率限制。
- **令牌只进 Authorization 头**，返回值只含指纹（如 `ghp…123`），永不回显完整令牌。

## 工具清单（17 个，命名以 ghd_ 开头，与其它 GitHub 插件不冲突）

| 工具 | 类型 | 作用 |
| --- | --- | --- |
| `ghd_status` | 读 | 连接状态：登录账号、令牌来源、权限范围、速率限制 |
| `ghd_repos` | 读 | 仓库列表 / 元数据 / 分支 / 标签 |
| `ghd_issues` | 读 | Issue 列表 / 详情 / 评论 |
| `ghd_pulls` | 读 | PR 列表 / 详情（含改动文件与可合并状态） |
| `ghd_files` | 读 | 读取仓库文件（自动 base64 解码、超长截断） |
| `ghd_actions` | 读 | 工作流运行 / 工作流列表 / 单次运行状态 |
| `ghd_releases` | 读 | Release 列表 |
| `ghd_login` | 本地写 | pat-set / pat-clear：把令牌存入 DSH 凭据库（不回显） |
| `ghd_issue_open` | 写 | 创建 Issue（审批） |
| `ghd_issue_comment` | 写 | 评论 Issue / PR（审批） |
| `ghd_issue_close` | 写 | 关闭 Issue（审批） |
| `ghd_pr_create` | 写 | 创建 PR（审批） |
| `ghd_pr_merge` | 写 | 合并 PR、可选删源分支（审批） |
| `ghd_file_write` | 写 | 创建 / 更新 / 删除仓库文件（审批） |
| `ghd_branch_create` | 写 | 创建分支（审批） |
| `ghd_action_dispatch` | 写 | 触发 workflow_dispatch 工作流（审批） |
| `ghd_release_create` | 写 | 创建 Release（审批） |

## 安装

### 从 GitHub 安装（推荐）

```sh
dsh plugin --profile desktop add github:hiljane863-eng/dsh-github-strict
dsh --profile desktop
```

本插件是纯 ESM 源码包，无需构建步骤；Desktop 应用安装后需重启应用以加载新组合包。

### 本地链接安装

```sh
dsh plugin --profile desktop add ./dsh-github-strict
```

## 认证配置（三选一）

1. **凭据文件（推荐）**：编辑 `$DSH_HOME/.credentials.yaml`，在 `refs:` 下加一行 `GITHUB_TOKEN: <你的 PAT>`。
2. **环境变量**：设置 `GITHUB_TOKEN`。
3. **插件内直连**：让智能体调用 `ghd_login`（`action=pat-set`，token=你的 PAT），令牌直接进凭据库。

> 令牌建议用 **classic PAT**，勾选 `repo` 与 `workflow` 两个 scope，有效期 30 天。
> 你的 GitHub 是 Google 账号登录的也不影响：PAT 与账号登录方式无关，直连 API 完全等效。
> 注意：方式 3 的令牌会经过会话记录，介意的话用方式 1。
> 没有凭据服务的 profile（如 headless/CLI）里 `ghd_login` 不可用，请用环境变量 `GITHUB_TOKEN`。

## 配置项（cordis.yml / patch 行 config）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `tokenRef` | `GITHUB_TOKEN` | 凭据引用名 / 环境变量名 |
| `defaultOwnerRepo` | 空 | 缺省仓库 `owner/name` |
| `apiBase` | `https://api.github.com` | API 基址 |
| `maxFileChars` | `200000` | 文件读取字符上限 |
| `allowedActions` | 全部 | 允许的写动作白名单 |

## 卸载

```sh
dsh plugin --profile desktop remove dsh-github-strict
```

## 许可

MIT
