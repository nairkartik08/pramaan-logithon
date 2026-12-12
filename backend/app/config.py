"""Application configuration for PRAMAAN backend."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env_file(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file(BASE_DIR / ".env")
_load_env_file(BASE_DIR.parent / ".env")


class Settings:
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    GEMINI_TIMEOUT_SECONDS: float = float(os.getenv("GEMINI_TIMEOUT_SECONDS", "8"))
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    DEMO_CACHE: bool = os.getenv("DEMO_CACHE", "false").lower() in ("1", "true", "yes")
    JWT_SECRET: str = os.getenv("JWT_SECRET", "")
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_EXPIRE_MINUTES: int = int(os.getenv("JWT_EXPIRE_MINUTES", "60"))
    JWT_ISSUER: str = os.getenv("JWT_ISSUER", "pramaan-backend")
    AUTH_BOOTSTRAP_USERNAME: str = os.getenv("AUTH_BOOTSTRAP_USERNAME", "")
    AUTH_BOOTSTRAP_PASSWORD: str = os.getenv("AUTH_BOOTSTRAP_PASSWORD", "")
    AUTH_BOOTSTRAP_ROLE: str = os.getenv("AUTH_BOOTSTRAP_ROLE", "")
    DATABASE_PATH: Path = Path(os.getenv("DATABASE_PATH", str(BASE_DIR / "pramaan.db")))
    UPLOADS_DIR: Path = Path(os.getenv("UPLOADS_DIR", str(BASE_DIR / "uploads")))
    GENERATED_DIR: Path = Path(os.getenv("GENERATED_DIR", str(BASE_DIR / "generated")))
    DATA_DIR: Path = Path(__file__).resolve().parent / "data"


settings = Settings()
settings.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
settings.GENERATED_DIR.mkdir(parents=True, exist_ok=True)
