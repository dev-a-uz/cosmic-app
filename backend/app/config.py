"""Settings read from environment variables (see .env.example at the repo root)."""

import os
from dataclasses import dataclass
from pathlib import Path

#: The repository root (backend/app/config.py → up two levels). Relative paths in settings are
#: resolved from here, so the server finds the data whichever folder it's started from.
REPO_ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    cors_origins: list[str]
    database_path: Path


def load_settings() -> Settings:
    raw_origins = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://localhost:4173")
    db = Path(os.environ.get("DATABASE_PATH", "data-pipeline/out/astro.sqlite"))
    return Settings(
        cors_origins=[origin.strip() for origin in raw_origins.split(",") if origin.strip()],
        database_path=db if db.is_absolute() else REPO_ROOT / db,
    )
