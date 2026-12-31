# Changelog

## 0.2.0 (2026-12-31)

- DSH 0.4.x 兼容：engines.dsh 更新为 ^0.4.0-rc.2，peer 依赖对齐 0.4.0-rc.2
- 17 个工具全部通过 DSH 0.4.0-rc.2 编译验证

## 0.1.1 (2026-12-14)

- 修复 ghd_status 返回值含 undefined 字段导致的序列化错误
- 新增 ghd_branch_create 工具（17 个工具）
- 速率限制字段在无响应头时返回空对象

## 0.1.0 (2026-12-14)

- 首个版本：16 个 ghd_* 工具（直连登录、仓库、Issue、PR、Actions、文件、Release）
- 写操作审批门 + allowedActions 白名单
- 429 自动重试、速率限制反馈、令牌指纹化
