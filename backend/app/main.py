"""FastAPI application entry point.

Run locally with `make dev` (or `uvicorn app.main:app --reload` from the backend folder).
Interactive API docs are served at /docs, the machine-readable schema at /openapi.json.
"""

from functools import partial

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import __version__
from app.api.routes import Services, router, today_utc
from app.config import load_settings
from app.data.repository import SqliteRepository
from app.services.horizons import fetch_from_horizons
from app.services.simbad import query_simbad


class Health(BaseModel):
    status: str
    version: str


def create_app(services: Services | None = None) -> FastAPI:
    """`services` lets tests swap the database, Horizons and SIMBAD for offline fakes."""
    settings = load_settings()
    app = FastAPI(
        title="Cosmic App API",
        version=__version__,
        description="Stars, planets and exoplanets: search, properties, distances with "
        "uncertainty. Every value carries its source. Unknown values are null, never 0.",
    )
    app.state.services = services or Services(
        open_repository=partial(SqliteRepository.open, settings.database_path),
        horizons_fetch=fetch_from_horizons,
        simbad_resolve=query_simbad,
        today=today_utc,
    )

    # In development the frontend reaches us through Vite's proxy (same origin), so CORS only
    # matters in production, where the frontend lives on a different domain.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET"],
        allow_headers=["*"],
    )

    @app.get("/health", response_model=Health, tags=["meta"])
    def health() -> Health:
        """Liveness check. Also used by the frontend to wake a sleeping free-tier server."""
        return Health(status="ok", version=__version__)

    app.include_router(router)
    return app


app = create_app()
