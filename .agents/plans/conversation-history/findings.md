# 任务发现

- 当前 Python 来自 Conda base；系统已有 uv 0.11.6。
- 已用 uv 在 C:/Users/14144/.virtualenvs/QuickWidget 创建 Python 3.12.13 环境。
- 用户已明确环境放在项目根目录；已使用 uv 创建 `.venv` 并安装 server/requirements.txt，未更改依赖清单。
- 项目由 React/Vite 和 FastAPI 组成，后端依赖位于 server/requirements.txt。
- 对话消息仅保存在前端内存，生成请求始终提交空 history。
- 代码提取、截断修复和安全清洗均在浏览器完成；生成中预览会覆盖当前前端状态。
- 后端监听 0.0.0.0，无用户认证；持久化后必须明确本地部署安全边界。
- 现有流在未收到完成事件时仍尝试完成生成，设计必须处理断流和取消。
