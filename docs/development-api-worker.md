# 开发 API → PostgreSQL → Worker 闭环

## 1. 开发闭环与用途

模拟闭环用于验证 API、队列、任务目录、产物和评估的集成，不启动 GPU 重建：

```text
已登录开发客户端
  → FastAPI 从 Bearer token 取得用户并创建 simulated 任务
  → 写入 Re3D-data/jobs/<job_uuid> 和 PostgreSQL
  → 独立 Worker 取得 gpu:0 租约
  → 为所选路线各生成一个最小 GLB
  → 生成模拟结构健康报告
  → PostgreSQL 状态变为 succeeded
  → FastAPI 查询任务终态
```

API 进程不执行重建，只负责校验请求、创建任务文件和写队列。独立 Worker 执行管线并推进运行状态；真实 Re3D 消费者已实现，并与模拟消费者按 execution mode 隔离。真实执行边界见 [`worker.md`](worker.md)。

## 2. 安全边界

创建模拟任务的路由使用 `/api/v1/development` 前缀，只有 `APP_ENV=development` 或 `APP_ENV=test` 时才注册。任务列表、详情、取消、SSE 和产物下载使用稳定的 `/api/v1/jobs` 前缀，在 development、test、restricted 和 production 环境注册。旧 `/api/v1/development/jobs` 仅作为本机迁移兼容路径保留，不进入 OpenAPI，restricted/production 环境返回 404。

所有任务接口都必须使用 Bearer access token，服务端从令牌和数据库取得内部用户 ID，不再接受客户端提交的 `user_id`。上传和任务创建还会在服务端检查邮箱验证状态。稳定路由已经具备生产环境注册边界，单用户存储配额、成功任务三层 30 天保留和普通 API 来源 IP 请求频率限制也已接入；但任务预留值实测校准、目标服务器保留策略验收、边缘流量防护和公网代理加固仍未完成，因此还不能暴露到公开互联网。

`simulated-jobs` 接口生成平台开发字节；稳定上传接口保存并校验真实 JPEG/PNG。开发和测试环境直接调用提交 API 时，省略 `execution_mode` 默认创建 `simulated` 任务，供联调使用。restricted/production 只允许 `real`。模拟 GLB 是格式合法的空场景，不包含网格、材质或纹理，其评估报告将整体状态写为 `not_available`、分数写为 `null`，只把文件完整性标为通过，不生成真实质量结论。

## 3. 初始化项目虚拟环境

从平台仓库执行：

```powershell
cd D:\3Dreconstruction\Re3D-platform
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
```

依赖分层：

- `requirements-worker.txt`：契约、数据库和 Worker；
- `requirements-api.txt`：在 Worker 基础上增加 FastAPI、Pydantic 和 Uvicorn；
- `requirements-dev.txt`：在 API 基础上增加 Alembic 和测试客户端。

仓库脚本会优先使用 `.venv\Scripts\python.exe`，避免影响 Anaconda 或系统 Python。

## 4. 配置开发环境

推荐运行 `deploy/development/initialize-local-env.ps1`，通过安全提示输入已创建的 `re3d_app` 密码。脚本从 `.env.example` 创建未提交的 `.env`，生成随机 JWT 密钥，并验证数据库、迁移、Re3D、数据目录和本地 SMTP。也可以手工复制配置，但至少确认：

```dotenv
APP_ENV=development
DATABASE_URL=postgresql+psycopg://re3d_app:<URL编码后的密码>@127.0.0.1:5432/re3d_platform_dev
RE3D_DATA_ROOT=D:/3Dreconstruction/Re3D-data
RE3D_GPU_RESOURCE=gpu:0
RE3D_RESOURCE_MONITOR_ENABLED=true
RE3D_RESOURCE_SAMPLE_INTERVAL_SECONDS=15
RE3D_TASK_STORAGE_SAMPLE_INTERVAL_SECONDS=60
RE3D_NVIDIA_SMI_PATH=C:/Windows/System32/nvidia-smi.exe
RE3D_LEASE_SECONDS=60
RE3D_HEARTBEAT_SECONDS=20
RE3D_WORKER_ID=windows-gpu-01
JWT_SECRET=<至少32字节随机值>
REFRESH_COOKIE_SECURE=false
```

`.env` 已被 Git 忽略。不要把数据库密码、JWT secret 或 token 放进文档、日志、任务 manifest 或提交历史。

首次使用认证接口前，以受限应用用户应用最新迁移：

```powershell
& deploy/postgres/verify-and-migrate-dev.ps1
```

若默认执行策略禁止 `.ps1`，改用以下仅对新进程生效的调用，不修改用户或系统策略：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\deploy\postgres\verify-and-migrate-dev.ps1
```

## 5. 启动 API

第一个 PowerShell 窗口：

```powershell
cd D:\3Dreconstruction\Re3D-platform
.\.venv\Scripts\python.exe -m uvicorn apps.api.main:create_app `
  --factory `
  --env-file .env `
  --host 127.0.0.1 `
  --port 8000
```

检查存活状态：

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health/live
```

## 6. 登录后创建并执行模拟任务

先按 [`authentication.md`](authentication.md) 注册、完成邮箱验证并登录，得到 `$login.access_token`。然后创建任务：

```powershell
$body = @{
    image_count = 3
    idempotency_key = "manual-development-001"
} | ConvertTo-Json
$headers = @{ Authorization = "Bearer $($login.access_token)" }

$job = Invoke-RestMethod `
  -Method Post `
  -Uri http://127.0.0.1:8000/api/v1/development/simulated-jobs `
  -ContentType application/json `
  -Body $body `
  -Headers $headers
$job
```

同一个用户重复提交同一个 `idempotency_key` 会返回原任务，HTTP 状态从 201 变为 200，不会重复创建目录或队列记录。

第二个 PowerShell 窗口运行一个任务：

```powershell
cd D:\3Dreconstruction\Re3D-platform
.\.venv\Scripts\python.exe -m dotenv -f .env run -- `
  .\.venv\Scripts\python.exe -m apps.worker.main run-queued-once
```

上述 `run-queued-once` 每次最多领取一个 simulated 任务；真实任务使用独立的 `run-real-queued-once`。没有可领取任务时返回 `{"claimed": false, "status": "idle"}`。持续真实入口为 `run-real-queued-loop`，空闲时按 `RE3D_WORKER_POLL_SECONDS` 休眠。WinSW 服务包提供服务账户隔离、失败退避重启和日志轮转；公开生产与受限部署的启动模式和安装验收分别由各自部署文档定义，不能互换。

查询结果：

```powershell
Invoke-RestMethod `
  -Uri "http://127.0.0.1:8000/api/v1/jobs/$($job.job_id)" `
  -Headers $headers
```

查询经过契约校验和字段裁剪的任务详情：

```powershell
Invoke-RestMethod `
  -Uri "http://127.0.0.1:8000/api/v1/jobs/$($job.job_id)/detail" `
  -Headers $headers
```

详情响应不会返回服务器路径、产物 SHA 或任意诊断文件内容。API 先按 Bearer token 校验任务所有权，再从固定的 `RE3D_DATA_ROOT/jobs/<job_uuid>` 读取请求、结果与评估契约；身份、执行模式或评估来源哈希不一致时，只返回稳定的警告码，不继续展示文件内容。

浏览器任务详情页使用 `GET /api/v1/jobs/{job_id}/events` 接收 SSE。由于访问令牌不放在 URL 中，前端使用带 `Authorization` 请求头的 Fetch 流读取事件，而不是原生 `EventSource`；连接失败时保留 5 秒轮询作为降级路径。终态任务发送最后一个状态事件后主动关闭流。

成功任务的详情响应为每个产物提供受控 `download_url`。浏览器仍使用带 `Authorization` 请求头的 Fetch 获取二进制 Blob，再触发本地保存，不把 access token 放进查询参数或普通链接。服务端只接受任务已选择的 A-v4/B-v2/C/DA3-Large-1.1 和 glb/obj/mtl/texture 选择器，并在返回文件前复核所有权、成功终态、契约路径、大小和 SHA-256。完整边界见 [`artifact-downloads.md`](artifact-downloads.md)。

网页上传图片不会触发计算。点击「提交真实重建」后，普通任务与选型任务都显式提交 `execution_mode=real`。照片锁定后由真实 Worker 领取任务。提交成功时，点击卡片中的「查看任务进度」可检查排队和执行状态。

提交支持 `task_mode` 和 `branches`。普通任务（`standard`）默认 A-v4、B-v2、C，选型任务（`selection`）默认再包含 DA3-Large-1.1。显式选择时，两种任务均支持四条路线的任意非空无重复组合。选型任务展示各路线的结果，不自动选优。

以默认普通模拟任务为例，任务目录包含：

```text
Re3D-data/jobs/<job_uuid>/
├── input/
├── runtime/
├── output/
│   ├── A-v4/mesh.glb
│   ├── B-v2/mesh.glb
│   └── C/mesh.glb
├── reports/evaluation.json
└── manifests/
    ├── pipeline-request.json
    ├── pipeline-events.jsonl
    ├── pipeline-result.json
    └── output-validation.json
```

## 7. 接口清单

| 方法 | 路径 | 当前作用 |
|---|---|---|
| GET | `/health/live` | 进程存活和环境标识 |
| POST | `/api/v1/uploads` | 创建或恢复当前用户的幂等上传会话 |
| GET | `/api/v1/uploads/{upload_id}` | 查询当前用户的上传会话和图片元数据 |
| POST | `/api/v1/uploads/{upload_id}/images` | 上传并校验一张 JPEG/PNG |
| DELETE | `/api/v1/uploads/{upload_id}/images/{image_id}` | 删除未提交上传中的一张图片 |
| POST | `/api/v1/uploads/{upload_id}/cancel` | 取消未提交上传并清理任务目录 |
| POST | `/api/v1/uploads/{upload_id}/submit` | 复核输入并创建队列任务。网页显式提交 `real`，仅 development/test 的 API 允许模拟联调 |
| GET | `/api/v1/jobs` | 列出当前用户最近的任务 |
| POST | `/api/v1/development/simulated-jobs` | 以当前登录用户创建幂等模拟任务 |
| GET | `/api/v1/jobs/{job_id}` | 查询当前用户的任务 |
| GET | `/api/v1/jobs/{job_id}/detail` | 返回契约校验后的输入、所选路线的结果和评估摘要 |
| GET | `/api/v1/jobs/{job_id}/artifacts/{branch}/{kind}` | 下载当前用户成功任务中通过完整性复核的固定产物 |
| GET | `/api/v1/jobs/{job_id}/events` | 返回当前用户任务的 SSE 状态流 |
| POST | `/api/v1/jobs/{job_id}/cancel` | 取消当前用户的任务 |

查询、取消或下载其他用户的任务会统一返回 404，避免泄露任务是否存在。用户 ID 只来自服务端验证后的 access token。

## 8. 测试方式

不依赖外部服务的后端检查使用统一入口，包含 Python 依赖完整性、单元测试和 SQLite API/Worker 集成测试；pytest 同时收集 unittest 类和函数测试：

```powershell
pwsh -NoProfile -File scripts/check.ps1 -Component backend
```

真实 PostgreSQL 集成测试：

```powershell
pwsh -NoProfile -File scripts/check.ps1 -Component postgres
```

后一个脚本只使用随机临时 Docker PostgreSQL 18。测试数据库必须以 `_test` 结尾；代码会拒绝 `re3d_platform_dev`。脚本不挂载数据卷，结束后删除容器，因此不会清理或回滚开发数据。

完整默认检查、首次安装和 CI 执行范围见 [开发检查与 CI](development-checks.md)。

真实图片工作流的请求示例、安全限制和目录结构见 [`image-uploads.md`](image-uploads.md)。

## 9. 仍未完成

- 生产邮件服务、验证码与管理员二次验证；只读管理员审计 API 已实现；
- 集中资源指标、阈值告警和 Worker 运行空间估算；
- 基于真值或人工标注校准真实评估阈值；
- 成功任务 30 天策略的多轮周期观察、人工双确认删除和恢复演练；每日 dry-run 调度已实现；
- 实测并校准任务空间预留与已实现的单用户传输限额，增加管理员审计前端、边缘层流量防护和真实域名反向代理验收；单用户存储配额、传输令牌桶/并发租约和普通 API 来源 IP 共享限流已完成。

本机 11 图真实 GPU 闭环验收见 [`real-gpu-acceptance-2026-09-25.md`](real-gpu-acceptance-2026-09-25.md)，后续目标服务器受限部署与不刷新详情页的三分支预览验收见 [`target-server-restricted-acceptance-2026-10-13.md`](target-server-restricted-acceptance-2026-10-13.md)。这些结果证明对应小样本闭环可运行，不代表 300 图容量或公开部署条件已经通过。
