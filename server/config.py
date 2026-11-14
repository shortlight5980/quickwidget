from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """服务和存储运行配置。模型配置保存在数据库中。"""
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
