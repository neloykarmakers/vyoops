import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB_PATH = (BACKEND_ROOT / "vyoops.db").as_posix()
ENV_FILE = BACKEND_ROOT / ".env"

DEFAULT_CORS_ORIGINS = (
    "http://localhost:3000,"
    "http://127.0.0.1:3000,"
    "http://localhost:3100,"
    "http://127.0.0.1:3100,"
    "http://localhost:1420,"
    "tauri://localhost"
)


class Settings(BaseSettings):
    PROJECT_NAME: str = "VyoOps Core Hub"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"

    SECRET_KEY: str = os.getenv("SECRET_KEY", "vyoops-super-secure-jwt-secret-key-change-in-production-2026")
    VAULT_MASTER_KEY: str = os.getenv("VAULT_MASTER_KEY", "VyoOpsAES256SecureMasterKey!2026")

    GITHUB_CLIENT_ID: str = os.getenv("GITHUB_CLIENT_ID", "")
    GITHUB_CLIENT_SECRET: str = os.getenv("GITHUB_CLIENT_SECRET", "")
    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET: str = os.getenv("GOOGLE_CLIENT_SECRET", "")

    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:3000")
    BACKEND_PUBLIC_URL: str = os.getenv("BACKEND_PUBLIC_URL", "http://localhost:8000")
    BACKEND_HOST: str = os.getenv("BACKEND_HOST", "0.0.0.0")
    BACKEND_PORT: int = int(os.getenv("BACKEND_PORT", "8000"))

    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

    CORS_ORIGINS: str = DEFAULT_CORS_ORIGINS
    GITHUB_REDIRECT_URI: str = ""
    GOOGLE_REDIRECT_URI: str = ""

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        case_sensitive=True,
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        raw = (self.CORS_ORIGINS or "").strip() or DEFAULT_CORS_ORIGINS
        return [item.strip() for item in raw.split(",") if item.strip()]

    @property
    def github_redirect_uri(self) -> str:
        value = (self.GITHUB_REDIRECT_URI or "").strip()
        if value:
            return value
        return f"{self.BACKEND_PUBLIC_URL.rstrip('/')}{self.API_V1_STR}/auth/github/callback"

    @property
    def google_redirect_uri(self) -> str:
        value = (self.GOOGLE_REDIRECT_URI or "").strip()
        if value:
            return value
        return f"{self.BACKEND_PUBLIC_URL.rstrip('/')}{self.API_V1_STR}/auth/google/callback"


settings = Settings()
