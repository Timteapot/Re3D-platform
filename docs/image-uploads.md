# 图片上传与任务提交

## 1. 当前实现范围

上传接口接收 JPEG/PNG 图片，上传本身不会启动重建。在工作台点击「提交真实重建」时，普通任务和选型任务均显式提交 `execution_mode=real`，由服务端锁定照片并入队，等待真实 Worker 领取。

直接调用提交 API 时，development/test 省略 `execution_mode` 默认创建模拟任务，便于联调。restricted/production 仅允许 `real`，省略字段时使用 `real`，显式请求 `simulated` 会被拒绝。

| 方法 | 路径 | 作用 |
|---|---|---|
| POST | `/api/v1/uploads` | 创建或复用当前用户的上传会话 |
| GET | `/api/v1/uploads/quota` | 查询当前用户的存储配额、占用和任务预留值 |
| GET | `/api/v1/uploads/{upload_id}` | 查询上传数量、字节数和图片元数据 |
| POST | `/api/v1/uploads/{upload_id}/images` | 使用 multipart 字段 `file` 上传一张图片 |
| DELETE | `/api/v1/uploads/{upload_id}/images/{image_id}` | 删除未提交会话中的一张图片 |
| POST | `/api/v1/uploads/{upload_id}/cancel` | 取消会话并删除未提交任务目录 |
| POST | `/api/v1/uploads/{upload_id}/submit` | 校验完整输入、生成契约并原子创建队列任务 |
| GET | `/api/v1/jobs?limit=20` | 查询当前用户最近任务 |

所有接口都要求 Bearer access token。创建上传会话、添加图片和提交上传还要求账号已经验证邮箱；未验证账号返回 403，但仍可读取、删除图片或取消此前已有的未提交上传。查询其他用户的上传会话返回 404，不通过 ID 暴露对象是否存在。

### 选择任务类型与路线

`POST /api/v1/uploads/{upload_id}/submit` 的请求体可以省略。普通任务（`standard`）默认选择 A-v4、B-v2、C，选型任务（`selection`）默认增加 DA3-Large-1.1。两种任务均可显式选择一到四条不重复的路线。例如，仅比较 C 与 DA3 时提交以下 JSON。

```json
{"execution_mode": "real", "task_mode": "selection", "branches": ["C", "DA3-Large-1.1"]}
```

服务端按固定顺序保存路线。重复提交同一上传会话时，任务类型、执行模式和路线组合必须与已提交请求一致。选型任务不自动推荐优胜路线，也不会改变[执行模式限制](job-api.md)。

## 2. 数据和事务边界

`0003_job_uploads` 增加：

- `job_uploads`：上传所有者、状态、幂等键、图片数量、总字节数和提交时间；
- `job_upload_images`：平台存储名、原始显示名、真实 MIME、尺寸、字节数和 SHA-256；
- 上传会话 ID 在提交后直接成为 `reconstruction_jobs.id` 和任务目录 UUID。

`0004_upload_lifecycle` 增加 `cancelled_at`、`cancellation_reason`、`storage_cleaned_at` 和维护查询索引。取消记录不会立即从数据库删除，因此能够区分用户取消和超时回收，并能判断目录删除是否成功。

创建上传会话时只建立 `jobs/<uuid>/input/images` 和隔离的 staging 目录，不创建队列任务。提交时在同一个数据库事务内完成：

1. 锁定上传会话；
2. 验证至少三张图片以及数据库计数；
3. 锁定所属用户，并检查非终态任务数、滚动 24 小时提交数和用户存储配额；
4. 把当前上传实际字节替换为固定任务预留量，避免输入与任务重复计入配额；
5. 重新检查目录文件集合、大小和 SHA-256；
6. 原子写入 `input-manifest.json` 和 `pipeline-request.json`；
7. 插入带存储预留的 `queued` 任务和 `job_submitted` 审计；
8. 把上传状态改为 `submitted`。

因此未完成的上传不会被 Worker 领取，数据库也不会出现已经提交但没有队列任务的正常状态。

单张删除只允许发生在 `uploading` 状态。文件先原子移动到任务内 staging 墓碑，再删除数据库元数据；数据库事务失败时文件会移回原位。上传取消会先把数据库状态改为 `cancelled` 并删除图片元数据，但保留总字节数用于目录删除失败时继续计入配额，然后只删除 `Re3D-data/jobs/<upload_uuid>` 对应目录。已经提交的上传不能使用上传取消接口，必须改走任务取消流程。

## 3. 输入安全规则

- 仅接受能被 Pillow 完整解码和验证的单帧 JPEG 或 PNG；
- 不相信扩展名和浏览器声明的 MIME，由服务端识别实际格式；
- 默认单张不超过 25 MiB、总量不超过 1 GiB、图片不超过 5000 万像素；
- 每个上传会话允许 3–300 张图片；
- 同一上传中 SHA-256 相同的图片被视为重复内容并拒绝；
- 原始文件名只保留为经过规范化的显示元数据；磁盘文件名由平台生成；
- 文件先写入任务内 staging，超过限制或解码失败时删除临时文件；
- 提交前再次计算哈希，阻止上传完成后文件被替换；
- manifest 和请求通过既有原子写入与 JSON Schema 校验。

restricted 小任务基线配置示例：

```dotenv
UPLOAD_MAX_FILE_BYTES=26214400
UPLOAD_MAX_TOTAL_BYTES=1073741824
UPLOAD_MAX_PIXELS=50000000
UPLOAD_STALE_AFTER_HOURS=24
UPLOAD_CLEANUP_BATCH_SIZE=100
RE3D_USER_MAX_PENDING_JOBS=3
RE3D_USER_MAX_SUBMISSIONS_PER_24H=20
RE3D_JOB_TIMEOUT_SECONDS=3600
RE3D_USER_STORAGE_QUOTA_BYTES=34359738368
RE3D_JOB_STORAGE_RESERVATION_BYTES=17179869184
TRANSFER_WINDOW_SECONDS=3600
TRANSFER_UPLOAD_MAX_CONCURRENT=2
TRANSFER_UPLOAD_MAX_BYTES=2147483648
TRANSFER_LEASE_SECONDS=14400
```

实验性 `gpu-large-300` 预设将用户配额和任务预留分别提高到
128 GiB 与 64 GiB，具体值见 [`worker-execution-profiles.md`](worker-execution-profiles.md)。
服务会拒绝不合理的配置值。反向代理仍需设置请求体大小、请求速率和连接超时；应用层限制不能替代代理层的早期拒绝。

新提交任务的重建执行预算由 API 环境 `RE3D_JOB_TIMEOUT_SECONDS` 决定，默认
3600 秒，合法范围为 60–604800 秒。直接 300 图实验使用 14400 秒（4 小时）
作为暂定预算上限，不是预计完成时间。提交时该值写入不可变
`pipeline-request.json`；已有任务继续使用原请求中的上限，Worker 恢复时仍
扣除已使用的运行时间。客户端无法通过上传接口自行扩大该预算，API 就绪
摘要会显示实际生效的 `uploads.job_timeout_seconds`。当前截止时间约束真实
管线子进程，后续平台产物哈希核验和自动评估还有独立耗时，因此它不是整台
服务器或完整任务的严格计费时长上限。

图片接口在 multipart 解析后按用户申请 PostgreSQL 共享的上传并发租约，并按文件实际字节从连续补充的令牌桶预扣额度。超限返回 429 和稳定错误码；它保护后续图片校验与落盘阶段，但不能阻止请求体先到达反向代理和 multipart 解析器。完整配置、错误合同和目标服务器验收边界见 [`transfer-limits.md`](transfer-limits.md)。

生产 `RE3D_MIN_FREE_DISK_BYTES` 同时作为运行时上传安全线。创建会话、写入图片和提交任务前若可用空间不足，API 返回 507 和 `STORAGE_CAPACITY_FLOOR_REACHED`；写入 staging 后跌破安全线时会删除该临时文件，不写入图片元数据。提交任务时还会扣除 `max(0, 任务预留 - 已上传字节)`，确保入队后仍保留安全线。

用户配额是另一条独立边界。未提交上传按 `job_uploads.total_bytes` 实际计量；提交后改由 `reconstruction_jobs.storage_reserved_bytes` 固定预留输入、中间文件和产物空间。超额返回 507 和 `USER_STORAGE_QUOTA_EXCEEDED`，不带 `Retry-After`，因为必须删除未提交数据或等待任务清理。restricted/production 必须显式设置两个值，任务预留不得小于 1 GiB 和单次上传总量，也不得大于用户总配额。详细释放规则和估算限制见 [`user-storage-quota.md`](user-storage-quota.md)。

## 4. 超时回收

默认将 24 小时没有更新的 `uploading` 会话标记为 `cancelled/expired`。维护命令同时重试此前取消成功但目录删除失败的记录：

```powershell
cd D:\3Dreconstruction\Re3D-platform
.\.venv\Scripts\python.exe -m dotenv -f .env run -- `
  .\.venv\Scripts\python.exe -m apps.worker.main cleanup-stale-uploads
```

命令输出扫描数、过期数、目录清理数和失败 UUID。它不会选择 `submitted` 上传，也不会处理已经入队的任务目录。公开部署时应由受控的计划任务周期执行；当前没有自动启动调度器。

## 5. 当前未完成

- 分块/断点续传和大文件对象存储；
- EXIF 隐私元数据清除策略；当前保留原始图片内容；
- 浏览器刷新后恢复未提交上传会话；
- Worker 任务空间预留值仍需在目标服务器校准；应用层上传/下载并发和累计字节控制已经实现，入口连接/速率限制及真实吞吐压力验收尚未完成；
- 上传病毒扫描和隔离进程解码；Caddy 单请求体大小限制已实现，入口连接/速率和吞吐验收仍独立于应用层控制；
- 真实图片质量预检；

上传、任务详情、取消、SSE 进度、结果和评估页面已经集成，可用于本机或经 SSH 转发的受限环境。公开入口仍须完成上述安全、容量和网络验收，不能直接将受限配置开放到互联网。
