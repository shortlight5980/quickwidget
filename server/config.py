from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """MVP 所需的运行配置。

    LLM_BASE_URL 采用 OpenAI 兼容 API 的根地址，例如：
    https://api.openai.com/v1 或自建网关的 /v1 地址。
    """

    LLM_BASE_URL: str = "https://api.openai.com/v1"
    LLM_API_KEY: str = ""
    LLM_MODEL: str = "gpt-4o-mini"
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    DATABASE_PATH: str = "data/quickwidget.sqlite3"
    MAX_PROMPT_LENGTH: int = 20_000
    MAX_OUTPUT_LENGTH: int = 2_000_000
    CORS_ORIGINS: str = (
        "http://localhost:5173,"
        "http://localhost:5174,"
        "http://localhost:5175,"
        "http://127.0.0.1:5173,"
        "http://127.0.0.1:5174,"
        "http://127.0.0.1:5175"
    )

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parent / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip()
        ]

    @property
    def database_path(self) -> str:
        path = Path(self.DATABASE_PATH)
        if not path.is_absolute():
            path = Path(__file__).resolve().parent / path
        return str(path)


settings = Settings()
