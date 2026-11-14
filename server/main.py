from __future__ import annotations

import asyncio
import json
import re
from contextlib import suppress
from typing import Any, AsyncIterator, Optional

import httpx
from fastapi import FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, Field
from pydantic import field_validator

from config import settings
from database import Database
from model_settings import ModelConfig, ModelSettings, validate_base_url
from repository import ConflictError, NotFoundError, Repository, ValidationError


class SessionCreateRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=80)


class SessionRenameRequest(BaseModel):
    title: str = Field(min_length=1, max_length=80)


class GenerateRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=100)
    prompt: str = Field(min_length=1, max_length=settings.MAX_PROMPT_LENGTH)
    base_version: int = Field(ge=0)


class CommitRequest(BaseModel):
    base_version: int = Field(ge=0)
    code: str = Field(min_length=1, max_length=settings.MAX_OUTPUT_LENGTH)
    processing_version: str = Field(default="1", min_length=1, max_length=30)


class FailRequest(BaseModel):
    error_code: str = Field(default="browser_processing_failed", min_length=1, max_length=80)
    error_message: str = Field(default="浏览器无法处理生成结果", min_length=1, max_length=500)


class RetryRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=100)
    base_version: int = Field(ge=0)


class RestoreRequest(BaseModel):
    request_id: str = Field(min_length=1, max_length=100)
    base_version: int = Field(ge=0)


class ModelSettingsUpdate(BaseModel):
    base_url: Optional[str] = Field(default=None, max_length=2048)
    api_key: Optional[str] = Field(default=None, max_length=4096)
    model: Optional[str] = Field(default=None, max_length=256)
    title_model: Optional[str] = Field(default=None, max_length=256)

    @field_validator("base_url")
    @classmethod
    def check_base_url(cls, value: Optional[str]) -> Optional[str]:
        return validate_base_url(value) if value and value.strip() else None

    @field_validator("api_key", "model", "title_model")
    @classmethod
    def check_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        value = value.strip()
        if any(ord(character) < 32 or ord(character) == 127 for character in value):
            raise ValueError("设置值不能包含控制字符")
        return value or None


database = Database(settings.database_path)
database.initialize()
repository = Repository(database)
model_settings = ModelSettings(database)
cancel_events: dict[str, asyncio.Event] = {}
title_tasks: set[asyncio.Task] = set()

app = FastAPI(
    title="QuickWidget API",
    description="AI 即时组件生成器后端 API",
    version="0.2.0",
)


@app.middleware("http")
async def ensure_utf8_content_type(request: Request, call_next):
    """所有 API 响应明确声明 UTF-8，避免中文提示出现乱码。"""
    response = await call_next(request)
    content_type = response.headers.get("content-type")
    if content_type and "charset=" not in content_type.lower():
        response.headers["content-type"] = f"{content_type}; charset=utf-8"
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return error_response(422, "validation_error", "请求参数无效")


@app.on_event("startup")
async def mark_stale_generations() -> None:
    repository.database.mark_running_interrupted()


def error_response(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
        media_type="application/json; charset=utf-8",
    )


def translate_error(error: Exception) -> JSONResponse:
    if isinstance(error, NotFoundError):
        return error_response(404, "not_found", str(error))
    if isinstance(error, ConflictError):
        return error_response(409, "conflict", str(error))
    if isinstance(error, ValidationError):
        return error_response(422, "validation_error", str(error))
    return error_response(500, "internal_error", "服务暂时不可用，请稍后重试")


def sse_event(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@app.get("/")
def root():
    return {"message": "QuickWidget API", "version": "0.2.0"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/settings")
def get_model_settings():
    try:
        return model_settings.public()
    except Exception as error:
        return translate_error(error)


@app.patch("/api/settings")
def update_model_settings(request: ModelSettingsUpdate):
    try:
        model_settings.update(request.model_dump(exclude_unset=True))
        return model_settings.public()
    except Exception as error:
        return translate_error(error)


@app.get("/api/sessions")
def list_sessions(
    limit: int = Query(default=30, ge=1, le=100),
    cursor: Optional[str] = None,
):
    try:
        return repository.list_sessions(limit, cursor)
    except Exception as error:
        return translate_error(error)


@app.post("/api/sessions", status_code=201)
def create_session(request: SessionCreateRequest):
    try:
        return repository.create_session(request.title)
    except Exception as error:
        return translate_error(error)


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str):
    try:
        return repository.get_session(session_id)
    except Exception as error:
        return translate_error(error)


@app.patch("/api/sessions/{session_id}")
def rename_session(session_id: str, request: SessionRenameRequest):
    try:
        return repository.rename_session(session_id, request.title)
    except Exception as error:
        return translate_error(error)


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str):
    try:
        repository.delete_session(session_id)
        return {"deleted": True, "session_id": session_id}
    except Exception as error:
        return translate_error(error)


SYSTEM_PROMPT = """你是专业的 HTML/CSS/JS 组件生成助手。
请输出仅包含在 ```html...``` 标记中的独立页面代码。
必须适配移动端 viewport (width=device-width, initial-scale=1)。
使用柔和的现代 UI 风格，禁止输出解释性文字。
代码必须包含完整的 <!DOCTYPE html> 和基础 CSS Reset。

重要限制：
1. 禁止直接输出 SVG 代码或 <svg> 标签
2. 如果需要图标，请使用纯 CSS 或 emoji
3. 如果需要图片，请使用 placeholder 图片服务（如 picsum.photos）
"""

PATCH_SYSTEM_PROMPT = """你是专业的 HTML/CSS/JS 组件修改助手。
用户提供的当前 HTML 是唯一修改基准。只返回一个 JSON 对象，不要返回完整 HTML 或解释：
{"edits":[{"search":"原始代码片段","replace":"修改后的代码片段"}]}
每个 search 必须逐字复制当前 HTML 中连续存在且仅出现一次的非空片段，包含必要的上下文以确保唯一。
replace 是该片段修改后的完整内容；插入时保留上下文并加入新内容，删除时可使用空字符串。
所有 search 均以原始 HTML 为基准，互不重叠；保留与需求无关的代码。
JSON 字符串必须正确转义引号、换行和反斜杠，edits 至少包含一项。
保持文档完整，可交互，适配移动端。禁止添加 SVG 或嵌套 iframe。"""

TITLE_SYSTEM_PROMPT = """根据用户的第一条需求，为组件取一个简短中文名称。
只允许输出一个以“组件”结尾的名称，格式必须是“……组件”，例如“倒计时组件”。
除名称外不准输出任何内容，不要解释、标点、引号、换行或其他结果。"""


def chat_endpoint(base_url: str) -> str:
    base_url = base_url.rstrip("/")
    return base_url if base_url.endswith("/chat/completions") else f"{base_url}/chat/completions"


async def generate_title(session_id: str, prompt: str, config: ModelConfig) -> dict | None:
    try:
        async with asyncio.timeout(12), httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=5.0)) as client:
            response = await client.post(
                chat_endpoint(config.base_url),
                json={
                    "model": config.title_model,
                    "messages": [
                        {"role": "system", "content": TITLE_SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                    ],
                    "stream": False,
                    "max_tokens": 64,
                },
                headers={"Authorization": f"Bearer {config.api_key}"},
            )
            response.raise_for_status()
            title = response.json()["choices"][0]["message"]["content"]
            if not isinstance(title, str) or not re.fullmatch(r"[\u4e00-\u9fffA-Za-z0-9]{1,20}组件", title):
                return None
            return repository.set_generated_title(session_id, title)
    except Exception:
        return None


def safe_upstream_error(error: Exception) -> str:
    if isinstance(error, httpx.HTTPStatusError):
        return f"模型服务返回 HTTP {error.response.status_code}"
    if isinstance(error, (httpx.TimeoutException, asyncio.TimeoutError)):
        return "模型服务请求超时"
    return "模型服务暂时不可用"


async def stream_generation(
    session_id: str,
    assistant_id: str,
    prompt: str,
    model_config: ModelConfig,
) -> AsyncIterator[str]:
    cancel_event = cancel_events.setdefault(assistant_id, asyncio.Event())
    full_text = ""
    upstream_finished = False
    finish_reason: Optional[str] = None
    try:
        yield sse_event(
            {
                "type": "started",
                "session_id": session_id,
                "assistant_id": assistant_id,
                "base_version": repository.get_session(session_id)["version"],
            }
        )
        if not model_config.configured:
            repository.mark_failed(
                assistant_id,
                "llm_not_configured",
                "请先在模型设置中完成配置",
            )
            yield sse_event(
                {
                    "type": "error",
                    "assistant_id": assistant_id,
                    "code": "llm_not_configured",
                    "content": "请先在模型设置中完成配置",
                }
            )
            return

        session = repository.get_session(session_id)
        is_patch = bool(session["current_code"])
        messages = [{"role": "system", "content": PATCH_SYSTEM_PROMPT if is_patch else SYSTEM_PROMPT}]
        messages.extend(repository.model_context(session_id, prompt))
        endpoint = chat_endpoint(model_config.base_url)
        timeout = httpx.Timeout(120.0, connect=15.0)
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream(
                "POST",
                endpoint,
                json={
                    "model": model_config.model,
                    "messages": messages,
                    "stream": True,
                    "max_tokens": 8192,
                },
                headers={
                    "Authorization": f"Bearer {model_config.api_key}",
                    "Accept": "text/event-stream",
                },
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if cancel_event.is_set():
                        repository.mark_cancelled(assistant_id)
                        yield sse_event(
                            {
                                "type": "error",
                                "assistant_id": assistant_id,
                                "code": "cancelled",
                                "content": "已停止生成",
                            }
                        )
                        return
                    if not line.startswith("data:"):
                        continue
                    data_str = line[5:].strip()
                    if data_str == "[DONE]":
                        upstream_finished = True
                        break
                    if not data_str:
                        continue
                    try:
                        data = json.loads(data_str)
                    except json.JSONDecodeError:
                        continue
                    choice = (data.get("choices") or [{}])[0]
                    finish_reason = choice.get("finish_reason") or finish_reason
                    delta = choice.get("delta") or {}
                    content = delta.get("content")
                    if content is None:
                        content = (choice.get("message") or {}).get("content", "")
                    if content:
                        full_text += content
                        yield sse_event(
                            {
                                "type": "text",
                                "assistant_id": assistant_id,
                                "content": content,
                            }
                        )

        if cancel_event.is_set():
            repository.mark_cancelled(assistant_id)
            yield sse_event(
                {
                    "type": "error",
                    "assistant_id": assistant_id,
                    "code": "cancelled",
                    "content": "已停止生成",
                }
            )
            return
        if not upstream_finished:
            repository.mark_failed(
                assistant_id,
                "upstream_incomplete",
                "模型连接未正常完成",
            )
            yield sse_event(
                {
                    "type": "error",
                    "assistant_id": assistant_id,
                    "code": "upstream_incomplete",
                    "content": "模型连接未正常完成",
                }
            )
            return
        if finish_reason == "length":
            repository.mark_failed(
                assistant_id,
                "output_truncated",
                "模型输出达到长度上限",
            )
            yield sse_event(
                {
                    "type": "error",
                    "assistant_id": assistant_id,
                    "code": "output_truncated",
                    "content": "模型输出达到长度上限",
                }
            )
            return
        if not full_text.strip():
            repository.mark_failed(
                assistant_id,
                "empty_output",
                "模型没有返回内容",
            )
            yield sse_event(
                {
                    "type": "error",
                    "assistant_id": assistant_id,
                    "code": "empty_output",
                    "content": "模型没有返回内容",
                }
            )
            return

        persisted = repository.mark_awaiting_commit(assistant_id, full_text)
        if persisted["status"] != "awaiting_commit":
            yield sse_event(
                {
                    "type": "error",
                    "assistant_id": assistant_id,
                    "code": persisted.get("error_code") or persisted["status"],
                    "content": persisted.get("error_message") or "生成已结束",
                }
            )
            return
        yield sse_event(
            {
                "type": "ready",
                "assistant_id": assistant_id,
                "raw_length": len(full_text),
            }
        )
    except asyncio.CancelledError:
        with suppress(Exception):
            current = repository.get_session(session_id)["active_generation"]
            if current and current["id"] == assistant_id and current["status"] == "running":
                repository.mark_failed(
                    assistant_id,
                    "interrupted",
                    "浏览器连接中断，生成已停止",
                )
        raise
    except Exception as error:
        with suppress(Exception):
            repository.mark_failed(
                assistant_id,
                "upstream_error",
                safe_upstream_error(error),
            )
        yield sse_event(
            {
                "type": "error",
                "assistant_id": assistant_id,
                "code": "upstream_error",
                "content": safe_upstream_error(error),
            }
        )
    finally:
        cancel_events.pop(assistant_id, None)


async def generation_with_title(info: dict[str, Any], config: ModelConfig) -> AsyncIterator[str]:
    title_task = None
    if info.get("should_name") and config.title_model:
        title_task = asyncio.create_task(generate_title(info["session_id"], info["prompt"], config))
        title_tasks.add(title_task)
        title_task.add_done_callback(title_tasks.discard)
    async for event in stream_generation(info["session_id"], info["assistant_id"], info["prompt"], config):
        yield event
        if title_task and title_task.done():
            try:
                result = title_task.result()
            except (asyncio.TimeoutError, asyncio.CancelledError):
                result = None
            title_task = None
            if result:
                yield sse_event({"type": "title", "session": result})
    if title_task:
        try:
            result = await asyncio.shield(title_task)
        except asyncio.TimeoutError:
            result = None
        if result:
            yield sse_event({"type": "title", "session": result})


def generation_response(info: dict[str, Any], config: ModelConfig):
    if info["idempotent"]:
        return JSONResponse(info, media_type="application/json; charset=utf-8")
    return StreamingResponse(
        generation_with_title(info, config),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/sessions/{session_id}/generations")
def create_generation(session_id: str, request: GenerateRequest):
    try:
        config = model_settings.effective()
        if not config.configured:
            return error_response(422, "llm_not_configured", "请先在模型设置中完成配置")
        info = repository.create_generation(
            session_id,
            request.prompt,
            request.request_id,
            request.base_version,
        )
        return generation_response(info, config)
    except Exception as error:
        return translate_error(error)


@app.post("/api/sessions/{session_id}/generations/{assistant_id}/cancel")
def cancel_generation(session_id: str, assistant_id: str):
    try:
        session = repository.get_session(session_id)
        active = session.get("active_generation")
        if not active or active["id"] != assistant_id:
            message = next(
                (item for item in session["messages"] if item["id"] == assistant_id),
                None,
            )
            if message is None:
                raise NotFoundError("生成轮次不存在")
            return message
        event = cancel_events.setdefault(assistant_id, asyncio.Event())
        event.set()
        return repository.mark_cancelled(assistant_id)
    except Exception as error:
        return translate_error(error)


@app.post("/api/sessions/{session_id}/generations/{assistant_id}/commit")
def commit_generation(session_id: str, assistant_id: str, request: CommitRequest):
    try:
        return repository.commit_generation(
            session_id,
            assistant_id,
            request.base_version,
            request.code,
            request.processing_version,
        )
    except Exception as error:
        return translate_error(error)


@app.post("/api/sessions/{session_id}/generations/{assistant_id}/fail")
def fail_generation(session_id: str, assistant_id: str, request: FailRequest):
    try:
        session = repository.get_session(session_id)
        if not any(item["id"] == assistant_id for item in session["messages"]):
            raise NotFoundError("生成轮次不存在")
        return repository.mark_failed(
            assistant_id,
            request.error_code,
            request.error_message,
            allowed_statuses=("awaiting_commit",),
        )
    except Exception as error:
        return translate_error(error)


@app.post("/api/sessions/{session_id}/generations/{assistant_id}/retry")
def retry_generation(session_id: str, assistant_id: str, request: RetryRequest):
    try:
        config = model_settings.effective()
        if not config.configured:
            return error_response(422, "llm_not_configured", "请先在模型设置中完成配置")
        info = repository.create_retry(
            session_id,
            assistant_id,
            request.request_id,
            request.base_version,
        )
        return generation_response(info, config)
    except Exception as error:
        return translate_error(error)


@app.post("/api/sessions/{session_id}/versions/{message_id}/restore")
def restore_version(session_id: str, message_id: str, request: RestoreRequest):
    try:
        return repository.restore_version(
            session_id,
            message_id,
            request.base_version,
            request.request_id,
        )
    except Exception as error:
        return translate_error(error)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=settings.HOST, port=settings.PORT)
