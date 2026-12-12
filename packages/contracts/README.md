# Re3D Platform Contracts

本目录保存平台 API、Worker、Re3D 适配器和评估器之间的版本化 JSON 契约。

## v1 文件

| Schema | 生产方 | 消费方 | 推荐文件名 |
|---|---|---|---|
| `pipeline-request` | API/任务编排器 | Worker | `pipeline-request.json` |
| `pipeline-event` | Worker | API/进度投影器 | `pipeline-events.jsonl` |
| `pipeline-result` | Worker | API、评估器 | `pipeline-result.json` |
| `evaluation` | 评估器 | API、前端 | `evaluation.json` |
| `resource-sample` | 真实 Worker | 私有运维诊断 | `resource-samples.jsonl` |
| `storage-usage` | 真实 Worker | 私有容量校准 | `storage-usage.json` |
| `storage-capacity-report` | 运维工具 | 私有容量决策 | 标准输出 JSON |

Schema 位于 `schemas/v1`，使用 JSON Schema Draft 2020-12，`contract_version` 固定为 `1.0`。平台可选分支为 `A-v4`、`B-v2`、`C`、`DA3-Large-1.1`。普通模式（`standard`）默认前三条，选型模式（`selection`）默认全部四条。提交上传时可显式指定任意非空、无重复子集，服务按上述顺序写入不可变请求。历史请求缺少 `task_mode` 时按普通任务读取。结果和结构评估须恰好覆盖本次请求的分支。基线标签、提交和配置哈希继续由平台指定。

新任务使用[活动管线基线](../../config/pipeline-baseline.json)中的 `re3d-pipeline-v1.2.0`。为读取历史任务，请求和结果契约仍接受 `re3d-pipeline-v1.1.3` 的原始身份。两版使用相同的配置 SHA-256，标签和 Git 提交必须按版本成对出现。读取旧文件不会升级其基线，也不会让新版 Worker 用新代码执行旧请求。

请求和结果都包含 `execution_mode`。模拟 Worker 只能处理 `simulated`，真实适配器与真实队列 Worker 只能处理 `real`，两类产物不得混用。restricted/production 稳定上传只提交 `real`；development/test 默认 `simulated` 并允许显式 `real`。模拟产物用于开发和隔离测试，不代表真实重建结果。

请求输入允许 3–300 张图片，这只是契约范围，不表示任何主机都已通过 300 图容量验收。API 将上传检查结果、任务路径和执行预算写入不可变请求；已有任务不会随环境配置调整而重写。`limits.timeout_seconds` 的契约范围为 60–604800 秒，当前 API 默认使用 3600 秒，独立直接 300 图实验预设使用 14400 秒。执行档预检、磁盘准入和实际资源验收仍是 Worker 与部署层的职责。

## 验证

```powershell
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests/unit -p "test_*.py" -v
```

示例位于 `examples/v1/valid`。事件和资源采样示例是 JSONL，每一行必须分别独立符合对应 Schema。资源采样和空间摘要是任务私有运维证据，不进入用户 API 或质量评分。

需要验证 PostgreSQL 并发、迁移或完整任务闭环时，使用 [`deploy/postgres/README.md`](../../deploy/postgres/README.md) 中的一次性容器流程，不将契约测试指向开发、受限或生产数据。

## 版本规则

- 增加可选字段且旧消费者可以忽略时，可保留主版本并增加 Schema 修订记录。
- 删除字段、修改字段语义、收紧已投入使用的取值或改变状态含义时，发布新的契约主版本目录。
- Worker 必须拒绝不支持的 `contract_version`，不能猜测兼容。
- 平台数据库应同时记录契约版本、Re3D Git SHA、配置 SHA-256 和评估规则版本。
