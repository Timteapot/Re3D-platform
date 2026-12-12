# 稳定任务 API

## 路由

任务访问统一使用 `/api/v1/jobs`：

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/api/v1/jobs?limit=20` | 列出当前用户最近任务 |
| GET | `/api/v1/jobs/{job_id}` | 读取任务状态投影 |
| GET | `/api/v1/jobs/{job_id}/detail` | 读取经过契约裁剪的输入、结果和评估摘要 |
| GET | `/api/v1/jobs/{job_id}/events` | 读取带 Bearer 认证的 SSE 状态流 |
| POST | `/api/v1/jobs/{job_id}/cancel` | 请求取消当前用户任务 |
| GET | `/api/v1/jobs/{job_id}/artifacts/{branch}/{kind}` | 读取经过完整性复核的固定产物 |

这些路由在 development、test、restricted 和 production 环境注册。所有用户身份只来自经过校验的 Bearer access token；任务不存在和跨用户访问统一返回 404。

读取、下载和取消已有任务不要求邮箱已验证。development/test 的 `/api/v1/development/simulated-jobs` 创建接口要求邮箱已验证；这与上传提交接口采用同一服务端权限边界。

详情的 `input` 可用时，`input.task_mode` 和 `input.branches` 返回实际提交的任务类型与路线。旧请求缺少任务类型时按 `standard` 展示。[提交方式](image-uploads.md)与执行模式独立。结果须与请求的标签、提交、配置哈希及路线集合一致，评估的路线集合也须一致。校验失败时详情状态为 `invalid`。

## 环境边界

网页工作台的普通任务和选型任务都会在[提交上传会话](image-uploads.md)时显式发送 `execution_mode=real`。下表的默认值仅适用于调用方省略该字段的情况。

| 接口组 | development/test | restricted | production |
|---|---|---|---|
| `/api/v1/auth` | 已注册 | 已注册 | 已注册 |
| `/api/v1/jobs` | 已注册 | 已注册 | 已注册 |
| `/api/v1/uploads` | 提交默认 `simulated`，可显式请求 `real` | 只允许 real | 只允许 real |
| `/api/v1/development/simulated-jobs` | 已注册 | 不注册 | 不注册 |
| `/api/v1/development/jobs` 兼容入口 | 已注册但不进入 OpenAPI | 不注册 | 不注册 |

restricted/production 上传提交由服务端强制使用 `execution_mode=real`；客户端不能在这些环境创建模拟任务。稳定上传提交已接入数据库共享的单用户待处理任务数、滚动 24 小时次数限制和存储配额；具体合同见 [`task-submission-policy.md`](task-submission-policy.md) 与 [`user-storage-quota.md`](user-storage-quota.md)。成功任务三层保留期已经固定为 30 天并接入每日受审计 dry-run，普通 API 来源 IP 请求频率限制和单用户传输令牌桶/并发租约也已接入；任务预留值与传输限额实测校准、边缘流量防护、目标服务器周期观察和部署加固仍是公开启用前置条件。

## 响应边界

- 状态列表只读取 PostgreSQL 投影；
- 详情在返回前验证 request、result 和 evaluation Schema 及跨文件身份；
- 响应不包含服务器文件路径、产物 SHA-256 或私有日志；
- 状态投影包含 `storage_cleaned_at`，用于区分按策略清理和存储异常；失败/取消任务文件清理后，详情的 `detail_state` 为 `not_available`；
- 产物地址始终返回稳定 `/api/v1/jobs/...` 路径，即使详情通过开发兼容入口读取；
- 取消、查询、SSE 和下载使用同一对象所有权规则；
- 下载额外复核任务终态、固定分支/类型、规范化路径、大小和 SHA-256。

## 兼容策略

旧 `/api/v1/development/jobs` 只在 development/test 暂时保留，避免本机脚本在迁移期间中断。它从 OpenAPI 隐藏，新代码和文档不得继续引用该入口。production 不注册兼容入口，后续确认外部脚本全部迁移后可以删除。

## 当前未完成

- 普通查询/下载接口已有来源 IP 请求频率限制、单用户存储配额和下载并发/累计字节控制；仍需目标服务器压力校准和边缘层连接/大流量防护；
- 管理员任务审计查询已通过独立只读 API 提供；事件保留期仍需确定；
- Caddy 已配置 SSE 立即转发并完成普通 API 代理验收；仍需完成带认证的长连接、断线恢复和大文件并发下载验收；
- 成功任务产物过期后的 410/404 产品语义（当前返回产物不可用）。
