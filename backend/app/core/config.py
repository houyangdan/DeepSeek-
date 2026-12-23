from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = (
        "mysql+pymysql://root:root@127.0.0.1:3306/deepseek_chat?charset=utf8mb4"
    )
    JWT_SECRET_KEY: str = Field(min_length=32)
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080
    COOKIE_NAME: str = "access_token"
    COOKIE_SECURE: bool = False
    FRONTEND_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    DEEPSEEK_API_KEY: str = ""
    DEEPSEEK_BASE_URL: str = "https://api.deepseek.com"
    DEEPSEEK_MODEL: str = "deepseek-flash"
    DEEPSEEK_THINKING: Literal["disabled", "enabled"] = "disabled"
    MOCK_STREAM_DELAY_MS: int = 25
    SQL_ECHO: bool = False

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.FRONTEND_ORIGINS.split(",") if origin.strip()]

    @property
    def llm_mode(self) -> Literal["deepseek", "mock"]:
        return "deepseek" if self.DEEPSEEK_API_KEY.strip() else "mock"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
