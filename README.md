# Re3D Platform

当前文档对应 `experiment/local-c-only` 临时实验分支。通用 CPU 监督、取证和 SfM 交接保留在主线；本分支额外的 C-only 工具暂不合并到 `main`，不是网页平台新增能力。

Re3D Platform 是基于 Re3D 多视图三维重建管线的非商业学习与工程实践项目，提供用户认证、图片上传、异步重建、所选分支的模型预览与下载，以及可解释的结构健康评估。当前部署范围为 Windows 本机或通过 SSH 回环转发访问的受限环境；公开互联网部署属于后续路线，尚未开放。

## 创建任务与查看结果

在工作台选择「普通任务」或「选型任务」并确认路线。选图后可在本地按每组四张检查照片、移除误选项。点击「上传所选图片」只会上传并校验照片，不会启动重建。请先上传或移除所有待上传照片，再核对服务端的校验结果。

点击「提交真实重建」会锁定照片。普通任务和选型任务都会进入真实重建队列，由[真实 Worker](docs/worker.md) 领取执行。提交成功后，点击提示卡片中的「查看任务进度」可打开任务详情。

网页在所有环境中都显式提交 `execution_mode=real`。开发和测试环境仍可通过 [API](docs/image-uploads.md) 联调模拟任务，省略该字段时默认使用 `simulated`。使用 151–300 张图片前，数据库须完成 `0016_expand_image_count_300` 迁移。

最近任务显示后端上报的进度。任务详情列出创建、入队、开始执行和结束的时间。已有可预览产物时，点击「查看三维模型」可跳到查看器。勾选「切换时沿用视角」可以在路线间保持相对构图，几何位置仍受各自模型的中心、比例和朝向影响。

首页可点缩略图直接查看展品，也可用方向键在选项间移动，或点「切换模型」顺序浏览。展品包括 Glen Fox 的 *Littlest Tokyo*、C 路线从 187 张合成视图重建的 *Palace187*，以及 Khronos 样本 *Avocado* 和 *Antique Camera*。模型随选择从本站加载。各展品的数据来源、作者和许可证见[首页展示资源](THIRD_PARTY_NOTICES.md#首页展示资源)。

Worker 通过 `RE3D_ROOT` 定位 Re3D。v1.2.0 已包含 DA3 离线代码，运行 DA3 另需本地模型权重、上游源码和专用 Python 环境。代码与运行资源不在默认目录时，可设置 Worker 专用的 `RE3D_DA3_CODE_ROOT` 和 `RE3D_DA3_RUNTIME_ROOT`。准备步骤见[离线说明](https://github.com/Timteapot/Re3D/blob/re3d-pipeline-v1.2.0/docs/build/da3-offline.md)。

首页查看器支持分别开关镜头环绕与电车动画。取景刻度和坐标轴随视角更新，复位按钮显示相对初始视角的水平转角。拖动、方向键、缩放或复位可接管镜头。

点「浏览路线」进入「重建路线」。鼠标悬停可临时预览一条路线，移出列表会恢复已选路线。点击、轻触或用方向键可更改选择。这里的选择仅用于演示四条路线的原理，不会改变工作台的任务设置。

「灰模与贴图」使用 Palace187 同视角的两张渲染图。可直接切换显示方式、同步放大屋檐或台阶，或点「查看完整模型」回到展台。分界线首次进入视野时演示一次，拖动或聚焦滑块即可接管。方向键可微调比例，Home 和 End 可查看两端。系统选择“减少动态效果”时，路线图与对比图直接呈现，镜头和电车初始静止。

「项目说明」中可聚焦公式符号查看图中对应元素，拖动相机间距观察近点和远点的视差变化。「输入图片建议」可对照移动机位和原地转动的视线。图示采用教学示例值。

首页「3D.」采用浅凹刻，灰绿和暖灰色随展品轻微变化。桌面鼠标用户选择 Avocado 或 Antique Camera 后，可在资料卡中切换「静态凹刻」与「鼠标控光」，再将指针移过字面观察光线变化。触屏或减少动态效果模式保留静态凹刻。

直接打开或刷新首页时，开场标题落位后依次展开取景角标、模型和引线。站内返回首页可直接查看展品。进入内页时标题、引文和细节分批呈现，表单控件始终可用。

手动切换展品时，旧模型从当前姿态散成原色细粒，新展品在约 900 毫秒内接替它。名称、署名和序号随展品更新。开启「减少动态效果」后，首页与就绪的展品直接呈现。

首页查看器在封面呈现期间异步准备着色器，并把模型纹理分帧上传。三维首帧绘制完成后即可拖动模型。

## 当前状态

2026-12-12 更新了代码基线。下表保留截至 2026-10-15 的部署与容量验收范围。代码实现、验收证据和目标机部署版本分别记录，不以本机测试通过替代服务器容量或公网安全验收。

| 范围 | 已具备能力 | 尚未完成 |
|---|---|---|
| 平台闭环 | 认证、邮箱验证、密码重置、上传、排队、进度、取消、评估、预览和下载 | 管理员 UI、验证码、完整失败样本与压力验收 |
| 受限服务器部署 | 独立服务账户；网页 11 图真实任务；不刷新详情页自动显示 Three.js 画布和模型 | 主机重启与可控故障恢复验收 |
| 管线容量 | Tesla T4 上 Lighthouse 150 图三分支断点续跑验收；300 图部分 SfM 断点和 4/8 线程短测 | 完整 300 图三分支及 GPU 阶段资源验收 |
| 独立 300 图长测 | 31 阶段监督、真实参数接线、周期 SQLite 断点、C 盘异常证据；服务器同源 8/12 线程短测已通过 | 完整高 CPU 档及 GPU 阶段实测；不替代网页任务续跑接口 |
| 本机 CPU 与服务器交接 | 300 图本机 SfM 完成，300/300 注册；CPU-only 监督、SfM 导出与新目录导入工具 | 真实导出/导入及后续三分支验收 |
| 临时 C-only 实验（仅本分支） | 8 阶段旁路、8 线程保护档、代码/运行时身份、C-only 门禁及离线封装工具 | 受保护源内容复核、真实交接及 300 图 C 实跑 |
| 公网发布 | production 模板、权限拆分和部署工具 | 合规入口、域名/TLS、生产邮件、边缘防护、集中监控和实机验收 |

`6e8ad0c` 启动的网页 300 图任务未完成重建，不能计为容量通过。此前 `29eda46` 的网页 11 图生命周期验收仍是成功闭环证据。2026-10-15 本机独立 8 线程 SfM 续跑通过，44,850 对匹配完成、300/300 图注册、205,329 个稀疏点；这不是冷启动耗时或完整三分支验收。服务器保持停机。后续本机 C-only 仅作为临时实验路线，在 `experiment/local-c-only` 分支独立维护，不属于 `main` 的平台能力，不改变网页默认三分支或冻结算法基线。

长测入口为 `scripts/run_long_experiment.py`，默认只输出准备状态；只有完整的 `--execute-long-test` 参数才可能执行。执行还要求工具 SHA 清单、固定主机与管线身份、停止的平台服务及只读队列检查；完整长测必须先提交同源、同工具、同配置的 8/12 线程短测报告。详细作用和接线见 [模块集成](docs/module-integration.md#独立长测监督器)。

本机分段实验入口为 `scripts/run_hybrid_experiment.py`，默认只检查候选配置，不运行重建。实际 CPU 执行另需 `--mode cpu --execute-cpu` 和固定工具清单 SHA。导入工具只创建新的服务器实验目录并返回下一阶段 `02-extract-cameras`，不启动后续计算、平台服务或旧网页任务。流程与使用前提见 [本机 CPU 与服务器交接](docs/hybrid-cpu-sfm.md)。

仅本实验分支提供 `scripts/run_local_c.py`，默认不执行；显式运行仍须绑定来源、累计剩余预算、工具与运行时身份，并保持 8 GiB RAM/20 GiB 磁盘安全线。它不自动请求 UAC、不接入网页或启动服务器。`build_local_c_toolpack.py` 用明确实验提交生成固定代码清单和 ZIP；离线恢复检查不等于真实 C 验收。详见 [临时 C-only 路线](docs/local-c-only.md)。

活动算法基线为 [`re3d-pipeline-v1.2.0`](https://github.com/Timteapot/Re3D/tree/re3d-pipeline-v1.2.0)，提交 `39a299ce5bcc69c3db2613ca63ee0b6e1d243e6b`。新任务使用[当前基线](config/pipeline-baseline.json)，已完成任务仍按原请求和结果校验。独立长测继续使用[冻结的 v1.1.3](config/pipeline-baseline-v1.1.3.json)。切换真实 Worker 前，先在原版本上处理完未完成的旧任务，避免版本校验失败。

## 前后端框架与运行架构

平台采用浏览器单页应用、独立 HTTP API 和独立 GPU Worker。重建不在浏览器或 API 请求进程内运行，API 与 Worker 通过 PostgreSQL 队列及仓库外任务文件对接。

```text
浏览器 React SPA
    │ 同源 /api 请求、鉴权 SSE、产物 Blob
    ▼
Caddy ── 静态 Web 文件
    │ 反向代理
    ▼
FastAPI / Uvicorn ── PostgreSQL（认证、任务、租约、配额、审计）
    │                         ▲ 领取 / 心跳 / 状态推进
    │ 上传与授权读取           │
    ▼                         │
仓库外任务文件 ◀──── 独立 Worker
                              ├─ Re3D：A-v4 / B-v2 / C / DA3-Large-1.1
                              ├─ 产物校验与结构健康评估
                              └─ 资源采样与清理审计
```

### 前端：React、TypeScript 与 Vite

前端位于 `apps/web`，由 Vite 构建为静态 HTML/CSS/JavaScript。依赖由 [package.json](apps/web/package.json) 和 [package-lock.json](apps/web/package-lock.json) 固定。

| 组件 | 固定版本 | 项目职责 |
|---|---|---|
| React | 19.2.0 | 页面组件、表单交互和模型查看器生命周期 |
| TypeScript | 5.9.2 | 编译期类型检查、接口响应与状态类型 |
| Vite | 7.3.6 | 开发服务、模块加载、静态构建和代码分块 |
| React Router | 7.18.4 | 页面路由、共享布局、受保护工作台与登录返回路径 |
| TanStack Query | 5.89.0 | 任务/配额缓存、查询轮询、提交/取消操作和缓存更新 |
| Three.js | 0.186.1 | GLB 解析、WebGL 渲染、轨道控制、取景、光照和模型姿态 |
| Vitest / Testing Library | 5.0.1 / 16.3.0 | 请求、路由、组件与模型生命周期测试 |

模块分工：

- `main.tsx` 组合 QueryClient、BrowserRouter 和 AuthProvider；`App.tsx` 定义页面路由，`AppShell.tsx` 提供共享导航与布局。
- `pages/` 实现主页、项目说明、认证/恢复页面、上传工作台和任务详情。
- `auth/AuthContext.tsx` 管理内存 access token、会话恢复与刷新；refresh token 由后端签发并保存在浏览器的 HttpOnly Cookie 中，服务器保存会话及令牌摘要。access token 不写入 URL 或浏览器持久存储。
- `api/http.ts` 封装原生 Fetch、相对 `/api` 路径、Bearer 请求头和 Cookie。认证、任务和上传调用由各模块的 API 封装承担；TypeScript 类型当前手工维护，尚无 OpenAPI 自动生成流程。
- `jobs/events.ts` 通过带认证 Fetch 消费 SSE；详情页更新查询缓存，连接不可用时通过普通查询轮询恢复状态。
- `jobs/GlbViewer.tsx` 按需加载。GLB 先通过授权 Fetch 取得 Blob，再以临时对象 URL 交给 Three.js；切换分支或卸载组件时释放模型、纹理、渲染器与对象 URL。
- `styles.css` 为当前样式实现。UI 优化可以独立于后端接口和 GPU 执行开展。

| 页面 | 当前路径 | 作用 |
|---|---|---|
| 主页 | `/` | 项目入口与流程概览 |
| 项目说明 | `/about` | 技术、使用方式和第三方说明 |
| 注册/登录 | `/auth/register`、`/auth/login` | 用户认证 |
| 邮箱与密码恢复 | `/auth/verify-email`、`/auth/forgot-password`、`/auth/reset-password` | 一次性令牌操作 |
| 工作台 | `/workspace` | 图片上传、配额、提交和最近任务 |
| 任务详情 | `/workspace/jobs/:jobId` | 进度、取消、预览、下载和评估 |

Vite 开发服务仅绑定 `127.0.0.1:5173`，将 `/api` 代理到本机 API。部署使用静态构建和 Caddy SPA 回退，不使用 Vite 开发服务作为部署入口。详细结构见 [前端文档](docs/frontend.md)。

### 后端：FastAPI、PostgreSQL 与独立 Worker

后端使用 Python，API、Worker 和维护命令分进程运行。平台 Python 环境与 Re3D/CUDA 推理环境分离，不复制算法权重或算法运行环境。

| 组件 | 固定版本或已验收基线 | 项目职责 |
|---|---|---|
| FastAPI / Pydantic | 0.141.1 / 2.13.5 | HTTP 路由、请求/响应模型校验和 OpenAPI 描述 |
| Uvicorn | 0.53.0 | ASGI API 服务与 SSE 响应 |
| SQLAlchemy / psycopg | 2.0.34 / 3.2.3 | 数据模型、事务、数据库连接与并发锁 |
| Alembic | 1.13.3 | 数据库迁移；当前 head 为 `0016_expand_image_count_300` |
| PostgreSQL | 已验收环境为 18 | 认证、持久任务队列、资源租约、共享限流和审计 |
| pwdlib / PyJWT | 0.3.1 / 2.15.0 | Argon2id 密码哈希与短期 JWT access token |
| Pillow / jsonschema | 12.3.0 / 4.23.0 | 图片实际解码、像素限制与文件契约校验 |
| Caddy / WinSW / Mailpit | 2.11.4 / 2.12.0 / 1.31.3 | 同源入口、Windows 服务封装和受限认证邮件捕获 |

锁定 Python 依赖见 [API](requirements-api.txt)、[Worker](requirements-worker.txt) 和 [开发/迁移](requirements-dev.txt) 清单；Caddy、WinSW、Mailpit 是外部部署工具。

- `apps/api` 注册认证、上传、稳定任务访问、下载及管理员审计接口。稳定前缀为 `/api/v1/auth`、`/api/v1/uploads`、`/api/v1/jobs` 和 `/api/v1/admin/audit`。
- `backend/auth` 验证用户身份、邮箱所有权和可撤销会话；业务模块检查任务所有权。认证限流、来源 IP 限流、任务限制、存储配额与传输额度由数据库共享。
- `backend/uploads` 使用独立上传会话保存半成品。提交时复核图片、哈希与额度，冻结输入/request 清单，再创建 queued 任务。API 不同步运行 GPU 重建。
- `backend/db` 管理任务状态与 `gpu:0` 租约。Worker 原子领取、续租并持有 fencing token；失效 Worker 不得提交状态或终态。单 GPU 并发固定为 1。
- `apps/worker` 与 `backend/worker` 消费队列；`backend/re3d_adapter` 检查固定管线、输入和路径，监督取消/超时及真实进程树，归档任务实际选择的分支产物。可选独立低磁盘保护在空闲达到安全线或探测失败时取消任务；受限 300/20 实验档强制启用，标准档默认不改变。
- `backend/evaluation` 生成版本化 `evaluation.json`，当前只评估结构健康，不测量有真值的几何精度，综合分数为 `null`。
- `backend/monitoring` 保存任务资源与目录空间样本；`apps/maintenance` 提供就绪检查、审计维护、容量汇总和显式清理命令。

数据库保存认证、上传元数据、任务、租约和审计；图片、日志、结果与评估正文位于 `RE3D_DATA_ROOT/jobs/<job_uuid>`。当前使用本地文件系统；对象存储和签名下载 URL 尚未实现。共享 JSON Schema 位于 [packages/contracts](packages/contracts/README.md)，并不自动生成前后端类型。

## 环境与项目约束

| 环境 | 用途与边界 |
|---|---|
| `development` / `test` | 支持模拟链路与显式真实任务；开发专用路由只在这两类环境注册 |
| `restricted` | real-only；API、Web、数据库、SMTP 和可信代理限定回环地址；独立数据库与数据根 |
| `production` | 真实任务及公网安全配置要求；已有模板和工具，尚未完成公网验收 |

- 仅用于非商业学习与工程实践；第三方代码、模型和数据的许可与署名要求仍需分别遵守。
- 用户须登录并验证邮箱后上传或提交任务，只能访问自己的任务与产物。
- JPEG/PNG 默认限制为 3–300 张、单图 25 MiB、总量 1 GiB、单图最多 5000 万像素。支持上限不代表任意 300 图任务已通过容量验收。
- 普通任务默认 A-v4、B-v2、C，选型任务默认另含 DA3-Large-1.1。上传后可调整为任意非空路线组合。旧任务继续按照原请求读取；评分页展示结构检查，模型横向排名留待统一评估。
- 存储按未提交输入实际字节和已提交任务固定预留量记账，不涉及商业收费。预留是准入机制，不是运行中磁盘硬封顶。
- 应用层上传/下载令牌桶和并发租约不提供网络 Mbps 整形或边缘抗攻击能力。
- 失败/取消任务经过宽限期与终态持久化后清理任务目录，保留最小审计。
- 成功任务输入、运行文件和产物采用 30 天保留策略；自动周期仅受审计 dry-run。实际删除需要独立双确认命令，不能宣称到期自动删除。
- 密钥、真实 `.env`、数据库、用户文件、模型权重和运行产物不得提交 Git；数据目录位于代码仓库之外。

平台、算法和数据分别维护。当前本机目录为 `D:\3Dreconstruction\Re3D-platform`、`D:\3Dreconstruction\Re3D`、`D:\3Dreconstruction\Re3D-data`；目标机路径由配置和部署清单指定。

## 本机开发与验证

开发使用 Python 3.12 平台虚拟环境、Node.js ≥22.12.0、锁定前端依赖和 PostgreSQL。数据库集成测试使用临时 Docker PostgreSQL，禁止复用开发或受限数据库。

1. 按 [数据库文档](deploy/postgres/README.md) 准备独立数据库与角色。
2. 按 [开发环境文档](deploy/development/README.md) 初始化私密配置并检查环境；已有配置不得覆盖。
3. 按 [API/Worker 文档](docs/development-api-worker.md) 启动进程，按 [Mailpit 文档](deploy/mailpit/README.md) 准备认证邮件，按 [前端文档](docs/frontend.md) 安装依赖并启动页面。

```powershell
# 平台根目录：默认检查后端、前端测试和构建
pwsh -NoProfile -File scripts/check.ps1

# 首次恢复开发依赖后执行同一门禁
pwsh -NoProfile -File scripts/check.ps1 -Install

# 临时 PostgreSQL 集成测试与迁移往返
pwsh -NoProfile -File scripts/check.ps1 -Component postgres
```

检查使用 PowerShell 7。后端统一由 pytest 收集 unittest 类和函数测试；前端构建已包含 TypeScript 检查。按组件检查、环境隔离与 GitHub Actions 两个 job 的执行边界见 [开发检查与 CI](docs/development-checks.md)。仓库工作约定见 [AGENTS.md](AGENTS.md)。

`npm run build` 用于构建检查；部署发布须使用 [build-web.ps1](deploy/production/build-web.ps1) 生成绑定干净 Git 提交的 `deployment.json`。Windows 脚本可使用临时进程执行策略，无需修改全局策略。

## 后续计划

1. **独立 300 图分段验收**：本机 SfM 已完成；先核实清理后受保护源并完成真实 SfM 导出/导入。C-only 的本机后续阶段留在 `experiment/local-c-only` 临时实验分支，不合入主线；其离线工具检查与真实 C 验收分别记录。服务器继续停机，后续服务器操作及 A/B 另行授权，不改变旧任务/租约，不预先承诺容量或耗时。
2. **可恢复部署封装**：保存版本锁、工具与模型哈希、离线依赖、非秘密模板和受保护备份，补齐 restricted 数据库恢复演练。功能发布包不能替代完整环境封装。
3. **实例释放前验收**：验证配置重建、数据恢复和新环境真实小任务后，再决定释放旧实例；补充服务/主机重启与故障恢复验收。
4. **本机 UI 优化**：保持接口和权限合同，优化主页、按钮、动效、布局、加载/错误状态与响应式体验，使用模拟任务和已归档 GLB，不依赖服务器持续开机。
5. **公网阶段（暂缓）**：另行完成合规入口、真实域名/TLS、生产 SMTP、验证码、管理员二次验证、集中告警、保留策略观察和压力测试。

## 文档导航

| 文档 | 职责 |
|---|---|
| [开发进度](docs/progress.md) | 当前完成度、验收层级与阻断项 |
| [项目计划](PROJECT_PLAN.md) | 有效范围、后续阶段与验收条件 |
| [模块集成](docs/module-integration.md) | 运行时数据流、模块边界与对接 |
| [本机 CPU 与服务器交接](docs/hybrid-cpu-sfm.md) | 独立断点恢复、CPU 监督及 SfM 导出／导入 |
| [临时 C-only 实验](docs/local-c-only.md) | 仅实验分支的本机 C 旁路、保护和源码工具包边界 |
| [前端](docs/frontend.md) | 前端结构与交互 |
| [开发检查与 CI](docs/development-checks.md) | 统一本地门禁、测试边界和 GitHub Actions |
| [认证](docs/authentication.md)、[任务](docs/job-api.md)、[上传](docs/image-uploads.md) | 当前 API 和业务合同 |
| [下载](docs/artifact-downloads.md)、[查看器](docs/glb-viewer.md) | 授权产物与三维预览 |
| [受限部署](deploy/restricted/README.md)、[生产部署](deploy/production/README.md) | 操作与环境要求 |
| [直接 300 图准备](docs/direct-300-local-readiness-2026-10-13.md) | 输入、配置与应用顺序 |
| [低磁盘自动取消](docs/low-disk-guard.md) | 独立保护、取消原因与限制 |
| [第三方声明](THIRD_PARTY_NOTICES.md) | 平台依赖及算法声明来源 |

带日期的验收记录保存当时版本、输入和结果，不作为持续更新的当前状态说明。状态以进度文档为准，操作以对应模块或部署文档为准。

活跃文档维护项目介绍、实现状态、有效计划、使用说明与约束；采用客观的角色和系统描述，不保存对话式交付叙述。计划明确标注未实现或未验收事项，操作说明保留必要的安全提示与确认步骤。
