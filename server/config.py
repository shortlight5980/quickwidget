from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """MVP 所需的运行配置。

    LLM_BASE_URL 采用 OpenAI 兼容 API 的根地址，例如：
    https://api.openai.com/v1 或自建网关的 /v1 地址。
    """

    LLM_BASE_URL: str = "https://api.openai.com/v1"
    LLM_API_KEY: str = ""
    LLM_MODEL: str = "gpt-4o-mini"
    CORS_ORIGINS: str = (
        "http://localhost:5173,"
        "http://localhost:5174,"
        "http://localhost:5175"
    )

    model_config = SettingsConfigDict(
        env_file=".env",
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


settings = Settings()
