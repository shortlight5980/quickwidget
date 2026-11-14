# 项目协作文档规范

所有由 Codex 或协作者在开发过程中新增的工作文档、设计文档、调研记录、计划和进度日志统一放在 `.agents/` 下，不放在项目根目录，也不散落到源码目录。

- 设计文档放在 `.agents/design/`。
- 任务计划、发现和进度按任务放在 `.agents/plans/<task-name>/`。
- 原有产品文档和项目运行所需的 README 保留在原位置。
- 工作文档使用 UTF-8 无 BOM 编码；文档中的路径和命令以当前仓库结构为准。
- 完成任务后保留可复用的设计与验证记录，避免另起同名根目录文件。

| 文档 | 用途 | 状态 |
| --- | --- | --- |
| [会话历史与连续修改技术设计](design/conversation-history.md) | 功能范围、数据模型、接口、状态与实施验证 | 设计 |
| [任务计划](plans/conversation-history/task_plan.md) | 本次设计任务范围与状态 | 已完成 |
| [任务发现](plans/conversation-history/findings.md) | 现状与约束记录 | 持续维护 |
| [任务进度](plans/conversation-history/progress.md) | 操作与验证记录 | 持续维护 |
| [开发任务计划](plans/conversation-history-development/task_plan.md) | 会话历史 MVP 实现阶段 | 持续维护 |
| [开发任务进度](plans/conversation-history-development/progress.md) | 实现、联调和验证记录 | 持续维护 |

## Python 开发环境

后续使用 `uv` 管理项目根目录中的 `.venv`，当前使用 Python 3.12。
项目依赖继续以 `server/requirements.txt` 为准，不引入 uv 项目元数据。
在 PowerShell 7 中，从项目根目录执行：

```powershell
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe -r server/requirements.txt
```

首次创建后，无需重复运行 `uv venv`。启动项目时先激活环境，确保
`npm run server` 或 `npm run dev:full` 使用该环境的 Python：

```powershell
.\.venv\Scripts\Activate.ps1
npm run dev:full
```
