from dataclasses import dataclass
from urllib.parse import urlsplit

from database import Database, utc_now


SETTING_KEYS = frozenset({"base_url", "api_key", "model", "title_model"})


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
    title_model: str

    @property
    def configured(self) -> bool:
        return bool(self.base_url and self.api_key and self.model)


class ModelSettings:
    def __init__(self, database: Database):
        self.database = database

    def overrides(self) -> dict[str, str]:
        with self.database.transaction() as connection:
            rows = connection.execute("SELECT key, value FROM settings").fetchall()
            return {row["key"]: row["value"] for row in rows if row["key"] in SETTING_KEYS}

    def effective(self) -> ModelConfig:
        overrides = self.overrides()
        return ModelConfig(
            base_url=overrides.get("base_url", ""),
            api_key=overrides.get("api_key", ""),
            model=overrides.get("model", ""),
            title_model=overrides.get("title_model", ""),
        )

    def public(self) -> dict:
        overrides = self.overrides()
        return {
            "base_url": overrides.get("base_url", ""),
            "model": overrides.get("model", ""),
            "title_model": overrides.get("title_model", ""),
            "api_key_source": "settings" if overrides.get("api_key") else "none",
            "configured": bool(overrides.get("base_url") and overrides.get("api_key") and overrides.get("model")),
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
