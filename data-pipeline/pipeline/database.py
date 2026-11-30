"""Write everything to one SQLite file: objects, aliases, two FTS5 name indexes and the API cache.

The schema itself lives in backend/app/data/schema.sql.

The file is built under a temporary name and renamed at the end, so a failed build never leaves a
half-written database where the API would read it.
"""

import json
import math
import sqlite3
from pathlib import Path

import numpy as np
import pandas as pd
from app.data import schema_sql  # one schema, shared with the API


def _clean(value: object) -> object:
    """NaN / pandas NA / numpy scalars → plain Python values (NaN becomes NULL)."""
    if value is None or value is pd.NA:
        return None
    if isinstance(value, np.generic):
        value = value.item()
    if isinstance(value, float) and math.isnan(value):
        return None
    return value


def _json(value: object) -> str:
    """Compact JSON without null entries: a key that's absent means "unknown" (the API reads
    missing keys as null). Leaving them out shrinks the database by tens of megabytes."""
    if not isinstance(value, dict):
        return "{}"
    cleaned = {k: _clean(v) for k, v in value.items()}
    return json.dumps(
        {k: v for k, v in cleaned.items() if v is not None},
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )


def write_database(objects: pd.DataFrame, path: Path, build_info: dict[str, object]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".building")
    tmp.unlink(missing_ok=True)
    connection = sqlite3.connect(tmp)
    try:
        connection.executescript(schema_sql())
        columns = [c for c in objects.columns if c != "aliases"]
        placeholders = ", ".join("?" for _ in columns)
        rows = []
        for record in objects[columns].itertuples(index=False, name=None):
            row = []
            for column, value in zip(columns, record, strict=True):
                if column in ("extra", "sources"):
                    row.append(_json(value))
                elif column == "distance_low_confidence":
                    row.append(1 if value is True or value == 1 else 0)
                else:
                    row.append(_clean(value))
            rows.append(row)
        connection.executemany(
            f"INSERT INTO objects ({', '.join(columns)}) VALUES ({placeholders})", rows
        )
        alias_rows = [
            (object_id, alias)
            for object_id, aliases in zip(objects["id"], objects["aliases"], strict=True)
            for alias in dict.fromkeys(aliases)
        ]
        connection.executemany("INSERT INTO aliases VALUES (?, ?)", alias_rows)
        connection.executemany("INSERT INTO name_search VALUES (?, ?)", alias_rows)
        connection.executemany("INSERT INTO name_trigram VALUES (?, ?)", alias_rows)
        connection.executemany(
            "INSERT INTO build_info VALUES (?, ?)",
            [(k, json.dumps(_clean(v))) for k, v in build_info.items()],
        )
        connection.commit()
        connection.execute("VACUUM")
    finally:
        connection.close()
    tmp.replace(path)
