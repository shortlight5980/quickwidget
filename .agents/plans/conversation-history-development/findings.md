# 发现记录

## 现有结构

- React 入口为 `src/App.jsx`，状态只在 `AppContext` 和 `useCodeGen` 内存中保存。
- `useCodeGen` 当前固定发送 `history: []`，在流结束或无 `done` 时都可能把结果当成成功。
- FastAPI 入口为 `server/main.py`，已有 OpenAI 兼容 SSE 转换和 UTF-8 中间件，但没有数据库与会话 API。
- 现有预览使用 `DOMPurify`、`iframe sandbox="allow-scripts allow-modals"`，需要继续保留。
- `server/config.py` 使用 `pydantic-settings`，可扩展数据库、主机、端口和限制配置。

## 实施重点

- 先让后端 API 可独立验证，再接前端，避免把持久化语义埋在 UI 状态里。
- 生成 SSE 要区分 `ready` 与 `completed`：前者只表示原始输出已落库，后者必须由前端处理后调用 commit。
- 每个会话最多一个 active assistant，提交时用 `base_version` 做并发保护。

## 联调结果

- 无 `LLM_API_KEY` 时，后端会把助手轮次持久化为失败，前端显示重试入口；刷新页面后用户消息和失败消息仍可见。
- 测试过程中创建的临时会话已通过 API 删除，工作区数据库不保留联调内容。
- Vite 开发服务器使用 `http://127.0.0.1:5173`，FastAPI 使用 `http://127.0.0.1:8000`。
