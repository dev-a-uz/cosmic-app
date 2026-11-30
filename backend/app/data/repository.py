"""The only code that talks to the database.

Routes and services depend on the `ObjectRepository` protocol, not on SQLite. Moving to PostgreSQL
means writing one new class with the same methods (spec section 2); nothing else changes.
"""

import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Protocol

ObjectRow = dict[str, Any]


class DataNotBuilt(RuntimeError):
    """The database file doesn't exist yet: run `make data`."""


class ObjectRepository(Protocol):
    def get(self, object_id: str) -> ObjectRow | None: ...
    def get_many(self, object_ids: list[str]) -> dict[str, ObjectRow]: ...
    def find_exact_alias(self, alias: str) -> list[tuple[str, str]]: ...
    def prefix_candidates(self, fts_query: str, limit: int) -> list[tuple[str, str]]: ...
    def trigram_candidates(self, fts_query: str, limit: int) -> list[tuple[str, str]]: ...
    def aliases(self, object_id: str) -> list[str]: ...


class ResponseCache(Protocol):
    def get_cached(self, key: str, now: float) -> tuple[str, bool] | None: ...
    def put_cached(self, key: str, value: str, now: float, ttl_s: float) -> None: ...


def _row(row: sqlite3.Row) -> ObjectRow:
    out = dict(row)
    out["extra"] = json.loads(out.get("extra") or "{}")
    out["sources"] = json.loads(out.get("sources") or "{}")
    out["distance_low_confidence"] = bool(out.get("distance_low_confidence"))
    return out


class SqliteRepository:
    """Implements both ObjectRepository and ResponseCache on astro.sqlite."""

    def __init__(self, connection: sqlite3.Connection):
        self._db = connection
        self._db.row_factory = sqlite3.Row

    @classmethod
    @contextmanager
    def open(cls, path: Path) -> Iterator["SqliteRepository"]:
        """One connection per request, never shared between requests.

        check_same_thread=False: FastAPI opens this (a dependency) in one worker thread and may run
        the endpoint in another. That's safe here because the connection still belongs to a single
        request and is used by one thread at a time; SQLite's default check would wrongly refuse it
        (found on 2026-11-29: intermittent 500s under concurrent requests).
        """
        if not path.exists():
            raise DataNotBuilt(f"{path} not found: run `make data` first")
        connection = sqlite3.connect(path, timeout=5, check_same_thread=False)
        try:
            yield cls(connection)
        finally:
            connection.close()

    # --- objects ---

    def get(self, object_id: str) -> ObjectRow | None:
        row = self._db.execute("SELECT * FROM objects WHERE id = ?", (object_id,)).fetchone()
        return _row(row) if row else None

    def get_many(self, object_ids: list[str]) -> dict[str, ObjectRow]:
        if not object_ids:
            return {}
        marks = ",".join("?" for _ in object_ids)
        rows = self._db.execute(f"SELECT * FROM objects WHERE id IN ({marks})", object_ids)
        return {r["id"]: _row(r) for r in rows}

    def aliases(self, object_id: str) -> list[str]:
        rows = self._db.execute("SELECT alias FROM aliases WHERE object_id = ?", (object_id,))
        return [r[0] for r in rows]

    # --- search ---

    def find_exact_alias(self, alias: str) -> list[tuple[str, str]]:
        rows = self._db.execute(
            "SELECT object_id, alias FROM aliases WHERE alias = ? COLLATE NOCASE", (alias,)
        )
        return [(r[0], r[1]) for r in rows]

    def prefix_candidates(self, fts_query: str, limit: int) -> list[tuple[str, str]]:
        return self._match("name_search", fts_query, limit)

    def trigram_candidates(self, fts_query: str, limit: int) -> list[tuple[str, str]]:
        return self._match("name_trigram", fts_query, limit)

    def _match(self, table: str, fts_query: str, limit: int) -> list[tuple[str, str]]:
        try:
            rows = self._db.execute(
                f"SELECT object_id, alias FROM {table} WHERE {table} MATCH ? ORDER BY rank LIMIT ?",
                (fts_query, limit),
            )
            return [(r[0], r[1]) for r in rows]
        except sqlite3.OperationalError:  # a query FTS5 can't parse simply has no matches
            return []

    # --- cache (api_cache table) ---

    def get_cached(self, key: str, now: float) -> tuple[str, bool] | None:
        """(value, is_fresh), or None if never cached. Stale values are kept, so we can still
        show them, with a notice, when the external API is down (spec section 7)."""
        row = self._db.execute(
            "SELECT value, expires_at FROM api_cache WHERE key = ?", (key,)
        ).fetchone()
        return (row[0], row[1] > now) if row else None

    def put_cached(self, key: str, value: str, now: float, ttl_s: float) -> None:
        self._db.execute(
            "INSERT OR REPLACE INTO api_cache (key, value, fetched_at, expires_at) VALUES (?,?,?,?)",
            (key, value, now, now + ttl_s),
        )
        self._db.commit()
