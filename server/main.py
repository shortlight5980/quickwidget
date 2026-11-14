from typing import Optional, List
import json
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from config import settings


class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=1)
    history: Optional[List[dict]] = None


app = FastAPI(
    title="QuickWidget API",
    description="AI 即时组件生成器后端 API",
    version="0.1.0",
)


@app.middleware("http")
async def ensure_utf8_content_type(request, call_next):
    """所有 API 响应明确声明 UTF-8，避免中文提示出现乱码。"""
    response = await call_next(request)
    content_type = response.headers.get("content-type")
    if content_type and "charset=" not in content_type.lower():
        response.headers["content-type"] = f"{content_type}; charset=utf-8"
    return response


# CORS 配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"message": "QuickWidget API", "version": "0.1.0"}


@app.get("/health")
def health():
    return {"status": "ok"}


async def generate_stream(prompt: str, history: list):
    """调用任意 OpenAI 兼容接口，并将内容转换成前端使用的 SSE 事件。"""
    if not settings.LLM_API_KEY:
        yield 'data: {"type":"error","content":"LLM_API_KEY 未配置"}\n\n'
        return

    # 系统提示词
    system_prompt = """你是专业的 HTML/CSS/JS 组件生成助手。
请输出仅包含在 ```html...``` 标记中的独立页面代码。
必须适配移动端 viewport (width=device-width, initial-scale=1)。
使用柔和的现代 UI 风格，禁止输出解释性文字。
代码必须包含完整的 <!DOCTYPE html> 和基础 CSS Reset。

重要限制：
1. 禁止直接输出 SVG 代码或 <svg> 标签
2. 如果需要图标，请使用纯 CSS 或 emoji
3. 如果需要图片，请使用 placeholder 图片服务（如 picsum.photos）"""

    # 构建消息
    messages = [
        {"role": "system", "content": system_prompt},
        *history,
        {"role": "user", "content": prompt}
    ]

    base_url = settings.LLM_BASE_URL.rstrip("/")
    endpoint = (
        base_url
        if base_url.endswith("/chat/completions")
        else f"{base_url}/chat/completions"
    )

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            async with client.stream(
                "POST",
                endpoint,
                json={
                    "model": settings.LLM_MODEL,
                    "messages": messages,
                    "stream": True,
                    "max_tokens": 8192,
                },
                headers={
                    "Authorization": f"Bearer {settings.LLM_API_KEY}",
                    "Accept": "text/event-stream",
                },
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue

                    data_str = line[5:].strip()
                    if data_str == "[DONE]":
                        yield 'data: {"type":"done"}\n\n'
                        break

                    try:
                        data = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue

                    choice = (data.get("choices") or [{}])[0]
                    delta = choice.get("delta") or {}
                    content = delta.get("content")
                    if content is None:
                        content = (choice.get("message") or {}).get("content", "")
                    if content:
                        payload = json.dumps(
                            {"type": "text", "content": content},
                            ensure_ascii=False,
                        )
                        yield f"data: {payload}\n\n"
    except Exception as e:
        payload = json.dumps(
            {"type": "error", "content": str(e)},
            ensure_ascii=False,
        )
        yield f"data: {payload}\n\n"


@app.post("/api/generate")
async def api_generate(request: GenerateRequest):
    """MVP 生成接口，不需要登录或项目上下文。"""
    prompt = request.prompt.strip()
    if not prompt:
        raise HTTPException(status_code=400, detail="prompt 不能为空")

    return StreamingResponse(
        generate_stream(prompt, request.history or []),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
