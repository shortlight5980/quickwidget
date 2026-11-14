from dataclasses import dataclass
from urllib.parse import urlsplit

from database import Database, utc_now


SETTING_KEYS = frozenset({"base_url", "api_key", "model"})


def validate_base_url(value: str) -> str:
    value = value.strip()
    try:
        url = urlsplit(value)
        if (
            url.scheme not in ("http", "https")
            or not url.hostname
            or url.username is not None
            or url.password is not None
            or url.query
            or url.fragment
            or any(character.isspace() for character in value)
        ):
            raise ValueError
        _ = url.port
    except ValueError as error:
        raise ValueError("Base URL 必须是有效的 HTTP 或 HTTPS 地址，不能包含凭据、查询参数或片段") from error
    return value.rstrip("/")


@dataclass(frozen=True)
class ModelConfig:
    base_url: str
    api_key: str
    model: str


class ModelSettings:
    def __init__(self, database: Database, defaults):
        self.database = database
        self.defaults = defaults

    def overrides(self) -> dict[str, str]:
        with self.database.transaction() as connection:
            rows = connection.execute("SELECT key, value FROM settings").fetchall()
            return {row["key"]: row["value"] for row in rows if row["key"] in SETTING_KEYS}

    def effective(self) -> ModelConfig:
        overrides = self.overrides()
        return ModelConfig(
            base_url=overrides.get("base_url", self.defaults.LLM_BASE_URL),
            api_key=overrides.get("api_key", self.defaults.LLM_API_KEY),
            model=overrides.get("model", self.defaults.LLM_MODEL),
        )

    def public(self) -> dict:
        overrides = self.overrides()
        return {
            "base_url": overrides.get("base_url", ""),
            "model": overrides.get("model", ""),
            "default_base_url": self.defaults.LLM_BASE_URL,
            "default_model": self.defaults.LLM_MODEL,
            "api_key_source": "settings" if overrides.get("api_key") else (
                "environment" if self.defaults.LLM_API_KEY else "none"
            ),
        }

    def update(self, changes: dict[str, str | None]) -> None:
        now = utc_now()
        with self.database.transaction() as connection:
            for key, value in changes.items():
                if key not in SETTING_KEYS:
                    raise ValueError("无效的设置项")
                if value is None:
                    connection.execute("DELETE FROM settings WHERE key = ?", (key,))
                else:
                    connection.execute(
                        """
                        INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
                        ON CONFLICT(key) DO UPDATE
                        SET value = excluded.value, updated_at = excluded.updated_at
                        """,
                        (key, value, now),
                    )
