# QuickWidget - AI 即时组件生成器

通过自然语言描述，生成可交互的 HTML/CSS/JS 组件，并在浏览器沙盒中即时预览。
当前版本是本机单用户 MVP，支持“创建会话 -> 连续修改 -> 流式生成 -> 安全预览 -> 持久化恢复”。

## 核心功能

- 中文自然语言输入和快捷模板
- OpenAI 兼容接口的流式代码生成
- `iframe sandbox` 隔离执行生成的 HTML/JS
- DOMPurify 清洗模型输出
- PC / 手机预览切换和 iPhone 外壳
- 代码截断时自动补全基础闭合标签
- 一键复制生成的 HTML
- SQLite 会话历史、刷新恢复和会话切换
- 失败重试、停止生成和成功版本恢复
- 后续修改采用精确匹配补丁，只生成需要变更的代码片段

## 技术栈

| 类别 | 技术 |
|------|------|
| 前端 | React 19 + Vite |
| 样式 | TailwindCSS 4 |
| 安全清洗 | DOMPurify |
| 后端 | FastAPI + Python |
| 模型接口 | 任意 OpenAI 兼容的 Chat Completions API |

## 项目结构

```text
QuickWidget/
├── server/
│   ├── main.py              # FastAPI 入口、会话 API 和 SSE 生成接口
│   ├── config.py            # Base URL、API Key、模型配置
│   ├── database.py          # SQLite 初始化、迁移和连接配置
│   ├── repository.py        # 会话、消息、版本和生成状态仓储
│   ├── data/                # 运行时 SQLite 文件（已加入 gitignore）
│   ├── .env.example         # 环境变量模板
│   └── requirements.txt
├── src/
│   ├── components/
│   │   ├── PromptPanel.jsx
│   │   ├── Viewport.jsx
│   │   ├── DeviceFrame.jsx
│   │   └── CodeOutput.jsx
│   ├── hooks/
│   │   └── useCodeGen.js
│   └── utils/
│       ├── extractCode.js
│       ├── sanitizeHtml.js
│       └── fixHtml.js
├── package.json
└── vite.config.js
```

## 配置

复制 `server/.env.example` 为 `server/.env`，填写任意 OpenAI 兼容服务：

```env
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=your-api-key-here
LLM_MODEL=gpt-4o-mini
HOST=127.0.0.1
PORT=8000
DATABASE_PATH=data/quickwidget.sqlite3
```

`LLM_BASE_URL` 可以是 OpenAI、兼容网关或自建服务的根地址。程序会请求：

```text
{LLM_BASE_URL}/chat/completions
```

也可以在工作台右上角的“模型设置”中配置 Base URL、模型名称和 API Key。
设置中的值按字段优先于环境配置；清空 Base URL 或模型名称、或清除自定义密钥后，
对应字段回退到环境配置。已保存的密钥不会回显，会以明文保存在本机 SQLite 数据库中，
备份数据库时请注意保护该文件。新设置对之后发起的生成生效。

## 启动

安装前端依赖：

```bash
npm install
```

安装后端依赖：

```bash
python -m pip install -r server/requirements.txt
```

同时启动前后端：

```bash
npm run dev:full
```

或分开启动：

```bash
npm run server
npm run dev
```

打开 <http://localhost:5173>。

首次打开会自动创建一个空会话。会话、消息和已提交代码保存在
`server/data/quickwidget.sqlite3`，服务重启后可以继续使用；数据库文件、WAL
和共享内存文件不会进入 Git。

首次生成返回完整 HTML。后续修改将当前代码提供给模型，由模型返回待替换片段；
补丁必须唯一匹配当前代码，应用和安全清洗成功后才保存新版本。匹配失败时保留
原预览，可在消息记录中重试。

后端默认只监听 `127.0.0.1`。如果生成流在模型完成前断开，本轮会被标记为中断；
只有浏览器处理并提交成功的代码才会成为下一轮上下文和当前预览。

## 安全边界

- 生成结果注入 iframe 前会经过 DOMPurify。
- 预览 iframe 使用 `sandbox="allow-scripts allow-modals"`，不授予 `allow-same-origin`。
- 模型生成的脚本只在沙盒文档中运行，不能访问主窗口 DOM。
- API Key 只放在后端环境变量中。
