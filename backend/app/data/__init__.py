"""Data access: the database schema and the repository the API reads through."""

from pathlib import Path

SCHEMA_PATH = Path(__file__).with_name("schema.sql")


def schema_sql() -> str:
    return SCHEMA_PATH.read_text(encoding="utf-8")
