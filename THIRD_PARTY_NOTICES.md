# 第三方依赖与声明

Re3D Platform 是仅用于学习、研究和实践真实项目流程的非商业项目。非商业用途声明不会替代或放宽任何第三方许可证；每项依赖仍按其原始条款使用和分发。

本文记录平台仓库当前锁定的直接 Python 和 JavaScript 依赖。Re3D 算法、模型权重、COLMAP、OpenMVS 等资源不在本仓库分发，其详细身份和更严格的非商业边界见 [Re3D 第三方声明](https://github.com/Timteapot/Re3D/blob/main/THIRD_PARTY_NOTICES.md)。

## 首页展示资源

| 资源 | 作者及授权 | 随页面提供的文件 |
|---|---|---|
| *Littlest Tokyo* 模型和由其渲染的封面 | Glen Fox（glenatron），CC BY 4.0。[Three.js 演示](https://threejs.org/examples/webgl_animation_keyframes.html) | [模型来源、改动及授权](apps/web/public/visuals/littlest-tokyo-credits.txt) |
| *Palace187* 展示模型、封面、缩略图及灰模与贴图对照 | Mikel007 的 [Chinese palace](https://www.blendswap.com/blend/14878)，CC BY-NC-SA（来源记录未注明版本）。Re3D 使用 [NSVF Synthetic Palace](https://github.com/facebookresearch/NSVF#dataset) 的 187 张合成视图重建，沿用非商业和相同方式共享条件。 | [来源、署名和展示版改动](apps/web/public/visuals/palace187-home-credits.txt) |
| *DTU scan9* 旧版展示资源 | 照片来自 DTU 2014 MVS 数据集，Re3D 使用 C 路线重建。DTU 的 SampleSet 说明要求引用 Jensen 等人的 CVPR 2014 论文。[数据集](https://roboimagedata.compute.dtu.dk/?page_id=36) | [模型来源和论文引用](apps/web/public/visuals/scan9-home-credits.txt) |
| *Avocado* 模型与渲染图 | Microsoft，CC0 1.0。[Khronos 样本](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Avocado) | [模型来源与作者](apps/web/public/visuals/avocado-credits.txt) |
| *Antique Camera* 展示模型与渲染图 | Maximillan Kamps / UX3D，模型采用 CC0 1.0，三脚架保留 UX3D 原有标识。[Khronos 样本](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/AntiqueCamera) | [模型来源与展示版改动](apps/web/public/visuals/antique-camera-credits.txt) |
| Archivo 可变字体，拉丁字符集 | The Archivo Project Authors，SIL OFL 1.1。[字体项目](https://github.com/Omnibus-Type/Archivo) | [字体许可证](apps/web/public/third-party/archivo-OFL.txt) |

## 直接 Python 依赖

| 依赖 | 固定版本 | 用途 | 许可证 | 上游 |
|---|---:|---|---|---|
| jsonschema | 4.23.0 | JSON Schema 契约校验 | MIT | [python-jsonschema/jsonschema](https://github.com/python-jsonschema/jsonschema) |
| psycopg / psycopg-binary | 3.2.3 | PostgreSQL 驱动 | LGPL-3.0 | [psycopg/psycopg](https://github.com/psycopg/psycopg) |
| SQLAlchemy | 2.0.34 | ORM 与事务 | MIT | [sqlalchemy/sqlalchemy](https://github.com/sqlalchemy/sqlalchemy) |
| FastAPI | 0.141.1 | HTTP API 与 OpenAPI | MIT | [fastapi/fastapi](https://github.com/fastapi/fastapi) |
| Pydantic | 2.13.5 | API 数据校验 | MIT | [pydantic/pydantic](https://github.com/pydantic/pydantic) |
| Uvicorn | 0.53.0 | ASGI 服务 | BSD-3-Clause | [encode/uvicorn](https://github.com/encode/uvicorn) |
| email-validator | 2.3.0 | 邮箱语法与规范化 | Unlicense | [JoshData/python-email-validator](https://github.com/JoshData/python-email-validator) |
| Pillow | 12.3.0 | 上传图片格式识别、解码和尺寸校验 | MIT-CMU | [python-pillow/Pillow](https://github.com/python-pillow/Pillow) |
| pwdlib | 0.3.1 | Argon2id 密码哈希封装 | MIT | [frankie567/pwdlib](https://github.com/frankie567/pwdlib) |
| PyJWT | 2.15.0 | JWT 签发与校验 | MIT | [jpadilla/pyjwt](https://github.com/jpadilla/pyjwt) |
| python-multipart | 0.0.32 | multipart 图片上传解析 | Apache-2.0 | [Kludex/python-multipart](https://github.com/Kludex/python-multipart) |
| Alembic | 1.13.3 | 数据库迁移 | MIT | [sqlalchemy/alembic](https://github.com/sqlalchemy/alembic) |
| httpx2 | 2.13.1 | 开发测试 HTTP 客户端 | BSD-3-Clause | [PyPI](https://pypi.org/project/httpx2/) |

`uvicorn[standard]`、`pwdlib[argon2]`、JSON Schema format 校验和上述包还会安装传递依赖。公开镜像或安装包发布前，应从实际锁定环境生成完整 SBOM 和许可证清单，而不能只依赖本文件的直接依赖列表。

## 直接 JavaScript 依赖与开发工具

前端完整版本和传递依赖由 `apps/web/package-lock.json` 固定。

| 依赖 | 固定版本 | 用途 | 许可证 | 上游 |
|---|---:|---|---|---|
| React / React DOM | 19.2.0 | 前端组件与浏览器渲染 | MIT | [facebook/react](https://github.com/facebook/react) |
| React Router DOM | 7.18.4 | 客户端路由和受保护页面 | MIT | [remix-run/react-router](https://github.com/remix-run/react-router) |
| TanStack Query | 5.89.0 | 任务列表、任务详情和配额请求缓存、轮询与变更同步 | MIT | [TanStack/query](https://github.com/TanStack/query) |
| three | 0.186.1 | GLB 解析、WebGL 渲染和三维交互控制 | MIT | [上游](https://github.com/mrdoob/three.js)；[随前端分发的许可证](apps/web/public/third-party/three-LICENSE.txt) |
| Vite | 7.3.6 | 开发服务器和生产构建 | MIT | [vitejs/vite](https://github.com/vitejs/vite) |
| TypeScript | 5.9.2 | 静态类型检查 | Apache-2.0 | [microsoft/TypeScript](https://github.com/microsoft/TypeScript) |
| Vitest | 5.0.1 | 前端单元与组件测试 | MIT | [vitest-dev/vitest](https://github.com/vitest-dev/vitest) |
| Testing Library | 16.3.0 / 6.8.0 / 14.6.1 | React DOM 与交互测试 | MIT | [testing-library](https://github.com/testing-library) |
| jsdom | 27.0.0 | 测试用 DOM 环境 | MIT | [jsdom/jsdom](https://github.com/jsdom/jsdom) |

`@vitejs/plugin-react`、类型声明和测试工具用于构建或测试；运行依赖及其传递依赖可能进入前端产物，也受各自许可证约束。漏洞状态随审计数据库和依赖版本变化；历史 `npm audit` 结果不是持续安全保证，应在后续发布前重新检查并保存带日期的报告。

## 本地开发基础设施

| 依赖 | 固定版本 | 用途 | 许可证 | 上游 |
|---|---:|---|---|---|
| Mailpit | 1.31.3 | 本地 SMTP 捕获、邮箱验证和密码重置验收 | MIT | [axllent/mailpit](https://github.com/axllent/mailpit) |

Mailpit 可通过开发脚本运行在 Docker 容器或作为 Windows 独立程序启动；当前受限服务器还由 WinSW 托管独立程序。SMTP 和管理页面只监听回环地址。它不替代正式生产邮件服务，也不进入平台公开生产运行方案。

## 部署基础设施

| 依赖 | 验收版本 | 用途 | 许可证 | 上游 |
|---|---:|---|---|---|
| Caddy | 2.11.4 | 前端静态文件、同源反向代理、TLS 与安全响应头 | Apache-2.0 | [caddyserver/caddy](https://github.com/caddyserver/caddy) |
| WinSW | 2.12.0 | 将 API、Worker、Caddy 和受限环境 Mailpit 入口包装为独立 Windows 服务 | MIT | [winsw/winsw](https://github.com/winsw/winsw) |
| NVIDIA 显示驱动 / `nvidia-smi` | 由目标主机安装 | 只读查询 GPU 利用率、显存和温度 | NVIDIA 软件许可条款 | [NVSMI 官方说明](https://developer.nvidia.com/system-management-interface)；[NVIDIA EULA](https://docs.nvidia.com/cuda/eula/) |

Caddy、WinSW 和 NVIDIA 驱动工具均不提交到本仓库。Windows 非公网验收使用官方标准 Caddy 二进制；服务安装器要求 WinSW 2.12.0。`nvidia-smi` 随目标主机 NVIDIA 驱动提供，Worker 只使用其查询能力，不修改 GPU 状态。真实服务器应从各自官方发行渠道独立取得二进制，并按其许可证保留声明。

## 分发边界

- `.venv`、数据库、用户上传、模型权重和 Re3D 运行产物不进入 Git；
- 不将 Re3D 的模型或第三方二进制复制到平台 Python 包或前端静态资源；
- 构建容器或安装包时保留第三方许可证文本、版权声明和源码获取要求；
- 更换依赖版本、部署方式或项目用途时重新检查许可证；
- 第三方软件按其许可证提供，项目不额外提供适销性或特定用途保证。

依赖版本与用途的本地核对日期：2026-10-13。版本以 Python requirements 和前端锁文件为依据；本文不是完整传递依赖清单或第三方许可证的替代文本。正式分发时仍需保留实际发行包的许可证和版权声明。
