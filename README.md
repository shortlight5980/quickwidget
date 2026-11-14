# QuickWidget - AI 即时组件生成器

通过自然语言描述，生成可交互的 HTML/CSS/JS 组件，并在浏览器沙盒中即时预览。
当前版本是无登录、无数据库的 MVP，专注于“输入需求 -> 流式生成 -> 安全预览 -> 复制代码”。

## 核心功能

- 中文自然语言输入和快捷模板
- OpenAI 兼容接口的流式代码生成
- `iframe sandbox` 隔离执行生成的 HTML/JS
- DOMPurify 清洗模型输出
- PC / 手机预览切换和 iPhone 外壳
- 代码截断时自动补全基础闭合标签
- 一键复制生成的 HTML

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
│   ├── main.py              # FastAPI 入口和 SSE 生成接口
│   ├── config.py            # Base URL、API Key、模型配置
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
```

`LLM_BASE_URL` 可以是 OpenAI、兼容网关或自建服务的根地址。程序会请求：

```text
{LLM_BASE_URL}/chat/completions
```

后端只读取 `LLM_API_KEY`，API Key 不会进入前端代码。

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

## 安全边界

- 生成结果注入 iframe 前会经过 DOMPurify。
- 预览 iframe 使用 `sandbox="allow-scripts allow-modals"`，不授予 `allow-same-origin`。
- 模型生成的脚本只在沙盒文档中运行，不能访问主窗口 DOM。
- API Key 只放在后端环境变量中。
