"""Raw downloads are saved under raw/ with a small JSON file saying where and when they came from.

Re-running the pipeline reuses them, so a rebuild doesn't hammer the archives (and still works
when one of them is down). `--refresh` forces a new download.
"""

import json
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd


def cached_table(
    path: Path, fetch: Callable[[], pd.DataFrame], source: str, *, refresh: bool, offline: bool
) -> pd.DataFrame:
    """Return the cached CSV at `path`, or call `fetch()`, save the result there and return it."""
    if path.exists() and not refresh:
        return pd.read_csv(path, low_memory=False)
    if offline:
        raise FileNotFoundError(f"{path.name} is not cached and --offline was given")
    table = fetch()
    path.parent.mkdir(parents=True, exist_ok=True)
    table.to_csv(path, index=False)
    meta = {"source": source, "fetched_at": datetime.now(UTC).isoformat(), "rows": len(table)}
    path.with_suffix(".meta.json").write_text(json.dumps(meta, indent=2))
    return table


def fetched_at(path: Path) -> str | None:
    meta = path.with_suffix(".meta.json")
    return json.loads(meta.read_text())["fetched_at"] if meta.exists() else None
