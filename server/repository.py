from __future__ import annotations

import sqlite3
import uuid
from contextlib import closing
from typing import Any

from database import Database, utc_now


ACTIVE_STATUSES = ("running", "awaiting_commit")
TERMINAL_STATUSES = ("completed", "failed", "cancelled", "interrupted")


class ConflictError(Exception):
    pass


class NotFoundError(Exception):
    pass


class ValidationError(Exception):
    pass


def new_id() -> str:
    return str(uuid.uuid4())


def _title(value: str | None) -> str:
    cleaned = " ".join((value or "").split()).strip()
    return cleaned[:80] or "新会话"


def _message(row: sqlite3.Row, *, include_raw: bool = False) -> dict[str, Any]:
    result = dict(row)
    if not include_raw:
        result.pop("raw_output", None)
    result["has_code"] = bool(result.get("code"))
    return result


def _session(row: sqlite3.Row) -> dict[str, Any]:
    result = dict(row)
    result["title_edited"] = bool(result["title_edited"])
    return result


class Repository:
    def __init__(self, database: Database):
        self.database = database

    def create_session(self, title: str | None = None) -> dict[str, Any]:
        session_id = new_id()
        now = utc_now()
        with self.database.transaction() as connection:
            connection.execute(
                """
                INSERT INTO sessions (id, title, title_edited, version, created_at, updated_at)
                VALUES (?, ?, 0, 0, ?, ?)
                """,
                (session_id, _title(title), now, now),
            )
            return self.get_session_summary(session_id, connection)

    def get_session_summary(
        self,
        session_id: str,
        connection: sqlite3.Connection | None = None,
    ) -> dict[str, Any]:
        owns_connection = connection is None
        connection = connection or self.database.connect()
        try:
            row = connection.execute(
                """
                SELECT s.*,
                       (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count,
                       (SELECT m.status FROM messages m
                        WHERE m.session_id = s.id AND m.role = 'assistant'
                        AND m.status IN ('running', 'awaiting_commit')
                        ORDER BY m.sequence DESC LIMIT 1) AS active_status
                FROM sessions s
                WHERE s.id = ?
                """,
                (session_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError("会话不存在")
            result = _session(row)
            result["message_count"] = row["message_count"]
            result["active_status"] = row["active_status"]
            result.pop("current_code", None)
            return result
        finally:
            if owns_connection:
                connection.close()

    def list_sessions(self, limit: int = 30, cursor: str | None = None) -> dict[str, Any]:
        limit = max(1, min(limit, 100))
        with closing(self.database.connect()) as connection:
            query = """
                SELECT s.*,
                       (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count,
                       (SELECT m.status FROM messages m
                        WHERE m.session_id = s.id AND m.role = 'assistant'
                        AND m.status IN ('running', 'awaiting_commit')
                        ORDER BY m.sequence DESC LIMIT 1) AS active_status
                FROM sessions s
            """
            params: list[Any] = []
            if cursor:
                parts = cursor.split("|", 1)
                if len(parts) != 2:
                    raise ValidationError("cursor 格式无效")
                query += " WHERE (updated_at < ? OR (updated_at = ? AND id < ?))"
                params.extend([parts[0], parts[0], parts[1]])
            query += " ORDER BY updated_at DESC, id DESC LIMIT ?"
            params.append(limit + 1)
            rows = connection.execute(query, params).fetchall()
            items = []
            for row in rows[:limit]:
                item = _session(row)
                item["message_count"] = row["message_count"]
                item["active_status"] = row["active_status"]
                item.pop("current_code", None)
                items.append(item)
            next_cursor = None
            if len(rows) > limit:
                last = rows[limit - 1]
                next_cursor = f"{last['updated_at']}|{last['id']}"
            return {"items": items, "next_cursor": next_cursor}

    def get_session(self, session_id: str) -> dict[str, Any]:
        with closing(self.database.connect()) as connection:
            session = connection.execute(
                "SELECT * FROM sessions WHERE id = ?", (session_id,)
            ).fetchone()
            if session is None:
                raise NotFoundError("会话不存在")
            messages = connection.execute(
                """
                SELECT * FROM messages
                WHERE session_id = ?
                ORDER BY sequence ASC
                """,
                (session_id,),
            ).fetchall()
            result = _session(session)
            result["messages"] = [
                _message(row, include_raw=row["status"] == "awaiting_commit")
                for row in messages
            ]
            result["active_generation"] = next(
                (
                    _message(row, include_raw=True)
                    for row in messages
                    if row["role"] == "assistant" and row["status"] in ACTIVE_STATUSES
                ),
                None,
            )
            return result

    def rename_session(self, session_id: str, title: str) -> dict[str, Any]:
        clean_title = _title(title)
        now = utc_now()
        with self.database.transaction() as connection:
            self._require_session(connection, session_id)
            connection.execute(
                """
                UPDATE sessions
                SET title = ?, title_edited = 1, updated_at = ?
                WHERE id = ?
                """,
                (clean_title, now, session_id),
            )
            return self.get_session_summary(session_id, connection)

    def set_generated_title(self, session_id: str, title: str) -> dict[str, Any] | None:
        with self.database.transaction() as connection:
            cursor = connection.execute(
                """
                UPDATE sessions SET title = ?, updated_at = ?
                WHERE id = ? AND title_edited = 0 AND title = '新会话'
                """,
                (title, utc_now(), session_id),
            )
            return self.get_session_summary(session_id, connection) if cursor.rowcount else None

    def delete_session(self, session_id: str) -> None:
        with self.database.transaction() as connection:
            self._require_session(connection, session_id)
            active = connection.execute(
                """
                SELECT 1 FROM messages
                WHERE session_id = ? AND role = 'assistant'
                  AND status IN ('running', 'awaiting_commit')
                LIMIT 1
                """,
                (session_id,),
            ).fetchone()
            if active:
                raise ConflictError("会话仍有生成任务，请先停止生成")
            connection.execute("DELETE FROM sessions WHERE id = ?", (session_id,))

    def create_generation(
        self,
        session_id: str,
        prompt: str,
        request_id: str,
        base_version: int,
    ) -> dict[str, Any]:
        prompt = prompt.strip()
        if not prompt:
            raise ValidationError("prompt 不能为空")
        if not request_id:
            raise ValidationError("request_id 不能为空")
        now = utc_now()
        user_id = new_id()
        assistant_id = new_id()
        with self.database.transaction() as connection:
            session = self._require_session(connection, session_id)
            existing = connection.execute(
                """
                SELECT * FROM messages
                WHERE session_id = ? AND request_id = ?
                """,
                (session_id, request_id),
            ).fetchone()
            if existing:
                parent = None
                if existing["parent_user_message_id"]:
                    parent = connection.execute(
                        "SELECT content FROM messages WHERE id = ?",
                        (existing["parent_user_message_id"],),
                    ).fetchone()
                if (
                    existing["role"] != "assistant"
                    or existing["base_version"] != base_version
                    or (parent and parent["content"] != prompt)
                ):
                    raise ConflictError("相同 request_id 携带了不同请求")
                return {
                    "session_id": session_id,
                    "assistant_id": existing["id"],
                    "user_message_id": existing["parent_user_message_id"],
                    "prompt": prompt,
                    "base_version": existing["base_version"],
                    "status": existing["status"],
                    "idempotent": True,
                }
            if session["version"] != base_version:
                raise ConflictError("会话版本已变化，请刷新后重试")
            active = connection.execute(
                """
                SELECT 1 FROM messages
                WHERE session_id = ? AND role = 'assistant'
                  AND status IN ('running', 'awaiting_commit')
                LIMIT 1
                """,
                (session_id,),
            ).fetchone()
            if active:
                raise ConflictError("当前会话已有生成任务")
            sequence = connection.execute(
                "SELECT COALESCE(MAX(sequence), 0) FROM messages WHERE session_id = ?",
                (session_id,),
            ).fetchone()[0]
            first_user_message = not connection.execute(
                "SELECT 1 FROM messages WHERE session_id = ? AND role = 'user' LIMIT 1",
                (session_id,),
            ).fetchone()
            connection.execute(
                """
                INSERT INTO messages
                (id, session_id, sequence, role, content, status, created_at, updated_at)
                VALUES (?, ?, ?, 'user', ?, 'completed', ?, ?)
                """,
                (user_id, session_id, sequence + 1, prompt, now, now),
            )
            connection.execute(
                """
                INSERT INTO messages
                (id, session_id, sequence, role, content, status, request_id,
                 parent_user_message_id, base_version, created_at, updated_at)
                VALUES (?, ?, ?, 'assistant', ?, 'running', ?, ?, ?, ?, ?)
                """,
                (
                    assistant_id,
                    session_id,
                    sequence + 2,
                    "正在生成组件",
                    request_id,
                    user_id,
                    base_version,
                    now,
                    now,
                ),
            )
            connection.execute(
                "UPDATE sessions SET updated_at = ? WHERE id = ?",
                (now, session_id),
            )
        return {
            "session_id": session_id,
            "assistant_id": assistant_id,
            "user_message_id": user_id,
            "prompt": prompt,
            "base_version": base_version,
            "status": "running",
            "idempotent": False,
            "should_name": first_user_message and not session["title_edited"] and session["title"] == "新会话",
        }

    def create_retry(
        self,
        session_id: str,
        message_id: str,
        request_id: str,
        base_version: int,
    ) -> dict[str, Any]:
        with self.database.transaction() as connection:
            message = connection.execute(
                "SELECT * FROM messages WHERE id = ? AND session_id = ?",
                (message_id, session_id),
            ).fetchone()
            if message is None:
                raise NotFoundError("消息不存在")
            if message["role"] != "assistant" or message["status"] not in (
                "failed",
                "cancelled",
                "interrupted",
            ):
                raise ConflictError("只有失败、取消或中断的生成可以重试")
            parent = connection.execute(
                "SELECT content FROM messages WHERE id = ?",
                (message["parent_user_message_id"],),
            ).fetchone()
            if parent is None:
                raise ValidationError("原始用户消息不存在")
            prompt = parent["content"]
        return self.create_generation(session_id, prompt, request_id, base_version)

    def mark_awaiting_commit(self, assistant_id: str, raw_output: str) -> dict[str, Any]:
        now = utc_now()
        with self.database.transaction() as connection:
            message = self._require_message(connection, assistant_id)
            if message["status"] == "awaiting_commit":
                return _message(message, include_raw=True)
            if message["status"] != "running":
                return _message(message, include_raw=True)
            connection.execute(
                """
                UPDATE messages
                SET status = 'awaiting_commit', content = ?, raw_output = ?, updated_at = ?
                WHERE id = ? AND status = 'running'
                """,
                ("等待确认代码", raw_output, now, assistant_id),
            )
            return _message(
                connection.execute("SELECT * FROM messages WHERE id = ?", (assistant_id,)).fetchone(),
                include_raw=True,
            )

    def mark_failed(
        self,
        assistant_id: str,
        error_code: str,
        error_message: str,
        *,
        allowed_statuses: tuple[str, ...] = ("running", "awaiting_commit"),
    ) -> dict[str, Any]:
        now = utc_now()
        with self.database.transaction() as connection:
            message = self._require_message(connection, assistant_id)
            if message["status"] in TERMINAL_STATUSES:
                return _message(message, include_raw=True)
            placeholders = ",".join("?" for _ in allowed_statuses)
            connection.execute(
                f"""
                UPDATE messages
                SET status = 'failed', content = ?, error_code = ?, error_message = ?, updated_at = ?
                WHERE id = ? AND status IN ({placeholders})
                """,
                ("生成失败", error_code, error_message[:500], now, assistant_id, *allowed_statuses),
            )
            return _message(
                connection.execute("SELECT * FROM messages WHERE id = ?", (assistant_id,)).fetchone(),
                include_raw=True,
            )

    def mark_cancelled(self, assistant_id: str) -> dict[str, Any]:
        now = utc_now()
        with self.database.transaction() as connection:
            message = self._require_message(connection, assistant_id)
            if message["status"] in TERMINAL_STATUSES:
                return _message(message, include_raw=True)
            if message["status"] not in ACTIVE_STATUSES:
                raise ConflictError("当前轮次不能取消")
            connection.execute(
                """
                UPDATE messages
                SET status = 'cancelled', content = '已停止生成',
                    error_code = 'cancelled', error_message = '用户停止了本轮生成',
                    updated_at = ?
                WHERE id = ? AND status IN ('running', 'awaiting_commit')
                """,
                (now, assistant_id),
            )
            return _message(
                connection.execute("SELECT * FROM messages WHERE id = ?", (assistant_id,)).fetchone(),
                include_raw=True,
            )

    def commit_generation(
        self,
        session_id: str,
        assistant_id: str,
        base_version: int,
        code: str,
        processing_version: str,
    ) -> dict[str, Any]:
        if not code.strip():
            raise ValidationError("code 不能为空")
        if len(code) > 2_000_000:
            raise ValidationError("code 超出长度限制")
        now = utc_now()
        with self.database.transaction() as connection:
            message = self._require_message(connection, assistant_id)
            session = self._require_session(connection, session_id)
            if message["session_id"] != session_id or message["role"] != "assistant":
                raise NotFoundError("生成轮次不存在")
            if message["status"] == "completed":
                if message["code"] == code:
                    return {
                        "session": self.get_session_summary(session_id, connection),
                        "message": _message(message, include_raw=True),
                    }
                raise ConflictError("该生成轮次已经提交过其他代码")
            if message["status"] != "awaiting_commit":
                raise ConflictError("当前生成轮次尚未等待提交")
            if session["version"] != base_version or message["base_version"] != base_version:
                raise ConflictError("会话版本已变化，请重新加载")
            new_version = session["version"] + 1
            connection.execute(
                """
                UPDATE messages
                SET status = 'completed', content = '组件已生成', code = ?,
                    processing_version = ?, updated_at = ?
                WHERE id = ? AND status = 'awaiting_commit'
                """,
                (code, processing_version, now, assistant_id),
            )
            connection.execute(
                """
                UPDATE sessions
                SET current_code = ?, current_message_id = ?, version = ?, updated_at = ?
                WHERE id = ? AND version = ?
                """,
                (code, assistant_id, new_version, now, session_id, base_version),
            )
            if connection.execute("SELECT changes()").fetchone()[0] != 1:
                raise ConflictError("会话版本已变化，请重新加载")
            updated = connection.execute(
                "SELECT * FROM messages WHERE id = ?", (assistant_id,)
            ).fetchone()
            return {
                "session": self.get_session_summary(session_id, connection),
                "message": _message(updated, include_raw=True),
            }

    def restore_version(
        self,
        session_id: str,
        message_id: str,
        base_version: int,
        request_id: str,
    ) -> dict[str, Any]:
        now = utc_now()
        with self.database.transaction() as connection:
            session = self._require_session(connection, session_id)
            existing = connection.execute(
                """
                SELECT * FROM messages
                WHERE session_id = ? AND request_id = ?
                """,
                (session_id, request_id),
            ).fetchone()
            if existing:
                return {
                    "session": self.get_session_summary(session_id, connection),
                    "message": _message(existing, include_raw=True),
                }
            if session["version"] != base_version:
                raise ConflictError("会话版本已变化，请重新加载")
            active = connection.execute(
                """
                SELECT 1 FROM messages
                WHERE session_id = ? AND role = 'assistant'
                  AND status IN ('running', 'awaiting_commit')
                LIMIT 1
                """,
                (session_id,),
            ).fetchone()
            if active:
                raise ConflictError("当前会话有生成任务，完成或停止后才能恢复版本")
            target = connection.execute(
                """
                SELECT * FROM messages
                WHERE id = ? AND session_id = ? AND code IS NOT NULL
                  AND status = 'completed'
                """,
                (message_id, session_id),
            ).fetchone()
            if target is None:
                raise NotFoundError("可恢复的版本不存在")
            sequence = connection.execute(
                "SELECT COALESCE(MAX(sequence), 0) FROM messages WHERE session_id = ?",
                (session_id,),
            ).fetchone()[0] + 1
            restore_id = new_id()
            new_version = session["version"] + 1
            connection.execute(
                """
                INSERT INTO messages
                (id, session_id, sequence, role, content, status, request_id,
                 base_version, code, processing_version, created_at, updated_at)
                VALUES (?, ?, ?, 'system', ?, 'completed', ?, ?, ?, ?, ?, ?)
                """,
                (
                    restore_id,
                    session_id,
                    sequence,
                    f"已恢复版本：{message_id[:8]}",
                    request_id,
                    base_version,
                    target["code"],
                    target["processing_version"] or "1",
                    now,
                    now,
                ),
            )
            connection.execute(
                """
                UPDATE sessions
                SET current_code = ?, current_message_id = ?, version = ?, updated_at = ?
                WHERE id = ?
                """,
                (target["code"], restore_id, new_version, now, session_id),
            )
            return {
                "session": self.get_session_summary(session_id, connection),
                "message": _message(
                    connection.execute("SELECT * FROM messages WHERE id = ?", (restore_id,)).fetchone(),
                    include_raw=True,
                ),
            }

    def model_context(self, session_id: str, current_prompt: str) -> list[dict[str, str]]:
        with closing(self.database.connect()) as connection:
            session = self._require_session(connection, session_id)
            messages = connection.execute(
                """
                SELECT role, content, status, code
                FROM messages
                WHERE session_id = ? AND status = 'completed'
                ORDER BY sequence ASC
                """,
                (session_id,),
            ).fetchall()
            history: list[dict[str, str]] = []
            for row in messages[-12:]:
                if row["role"] == "user":
                    history.append({"role": "user", "content": row["content"]})
                elif row["role"] == "assistant":
                    history.append(
                        {"role": "assistant", "content": "已生成一份可交互 HTML 组件。"}
                    )
            if session["current_code"]:
                history.append(
                    {
                        "role": "user",
                        "content": (
                            "这是当前已提交的完整 HTML。只针对它生成 JSON 修改补丁：\n"
                            f"{session['current_code']}"
                        ),
                    }
                )
            history.append({"role": "user", "content": current_prompt})
            return history

    @staticmethod
    def _require_session(
        connection: sqlite3.Connection, session_id: str
    ) -> sqlite3.Row:
        row = connection.execute(
            "SELECT * FROM sessions WHERE id = ?", (session_id,)
        ).fetchone()
        if row is None:
            raise NotFoundError("会话不存在")
        return row

    @staticmethod
    def _require_message(
        connection: sqlite3.Connection, message_id: str
    ) -> sqlite3.Row:
        row = connection.execute(
            "SELECT * FROM messages WHERE id = ?", (message_id,)
        ).fetchone()
        if row is None:
            raise NotFoundError("消息不存在")
        return row
