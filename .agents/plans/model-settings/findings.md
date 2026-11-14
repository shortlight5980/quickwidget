# 发现

- 当前服务采用 OpenAI 兼容 Chat Completions 流式接口。
- 现有 `.env` 固定由 `server/config.py` 从服务端目录读取。
- 新配置按字段覆盖环境值；模型名称也可覆盖，支持切换兼容服务。
- 不能通过读取接口返回保存的 API Key；SQLite 仍以本机明文保存。
