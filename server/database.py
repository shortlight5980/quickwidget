from __future__ import annotations

import sqlite3
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator


SCHEMA_VERSION = 2


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class Database:
    def __init__(self, path: str | Path):
        self.path = Path(path)

    def connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=5.0)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA busy_timeout = 5000")
        connection.execute("PRAGMA journal_mode = WAL")
        return connection

    def initialize(self) -> None:
        with closing(self.connect()) as connection, connection:
            version = connection.execute("PRAGMA user_version").fetchone()[0]
            if version > SCHEMA_VERSION:
                raise RuntimeError(
                    f"数据库版本 {version} 高于当前应用支持的版本 {SCHEMA_VERSION}"
                )
            if version < 1:
                connection.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS sessions (
                        id TEXT PRIMARY KEY,
                        title TEXT NOT NULL DEFAULT '新会话',
                        title_edited INTEGER NOT NULL DEFAULT 0 CHECK (title_edited IN (0, 1)),
                        current_code TEXT,
                        current_message_id TEXT,
                        version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS messages (
                        id TEXT PRIMARY KEY,
                        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
                        sequence INTEGER NOT NULL,
                        role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
                        content TEXT NOT NULL,
                        status TEXT NOT NULL CHECK (
                            status IN (
                                'completed',
                                'running',
                                'awaiting_commit',
                                'failed',
                                'cancelled',
                                'interrupted'
                            )
                        ),
                        request_id TEXT,
                        parent_user_message_id TEXT REFERENCES messages(id),
                        base_version INTEGER,
                        raw_output TEXT,
                        code TEXT,
                        error_code TEXT,
                        error_message TEXT,
                        processing_version TEXT,
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        UNIQUE (session_id, sequence)
                    );

                    CREATE INDEX IF NOT EXISTS idx_sessions_updated
                        ON sessions (updated_at DESC, id DESC);
                    CREATE INDEX IF NOT EXISTS idx_messages_session_sequence
                        ON messages (session_id, sequence);
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_request
                        ON messages (session_id, request_id)
                        WHERE request_id IS NOT NULL;
                    CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_active
                        ON messages (session_id)
                        WHERE status IN ('running', 'awaiting_commit') AND role = 'assistant';

                    PRAGMA user_version = 1;
                    """
                )
            if version < 2:
                connection.execute("BEGIN IMMEDIATE")
                connection.execute(
                    """
                    CREATE TABLE settings (
                        key TEXT PRIMARY KEY,
                        value TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    )
                    """
                )
                connection.execute("PRAGMA user_version = 2")

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        connection = self.connect()
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def mark_running_interrupted(self) -> int:
        now = utc_now()
        with self.transaction() as connection:
            cursor = connection.execute(
                """
                UPDATE messages
                SET status = 'interrupted',
                    error_code = 'service_restarted',
                    error_message = '服务重启时生成已中断',
                    updated_at = ?
                WHERE role = 'assistant' AND status = 'running'
                """,
                (now,),
            )
            connection.execute(
                """
                UPDATE sessions
                SET updated_at = ?
                WHERE id IN (
                    SELECT DISTINCT session_id FROM messages
                    WHERE role = 'assistant' AND status = 'interrupted' AND updated_at = ?
                )
                """,
                (now, now),
            )
            return cursor.rowcount
