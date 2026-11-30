"""SIMBAD name resolution: the search fallback for names our catalogue doesn't list.

Example: "alf Ori" or "HD 39801" → SIMBAD lists all identifiers of that object, including
"HIP 27989" → our star:hip:27989 (Betelgeuse). Answers (including "not found") are cached for 30
days; SIMBAD asks users to keep request rates low.
"""

import json
import time
from collections.abc import Callable

from app.data.repository import ResponseCache

CACHE_TTL_S = 30 * 24 * 3600

#: Returns every identifier SIMBAD knows for a name, or [] if it knows none.
Resolver = Callable[[str], list[str]]


def query_simbad(name: str) -> list[str]:
    from astroquery.simbad import Simbad

    simbad = Simbad()
    simbad.TIMEOUT = 10
    table = simbad.query_objectids(name)
    if table is None or len(table) == 0:
        return []
    column = "id" if "id" in table.colnames else table.colnames[0]
    return [" ".join(str(v).split()) for v in table[column]]


def identifiers(
    name: str,
    cache: ResponseCache,
    resolve: Resolver = query_simbad,
    now: Callable[[], float] = time.time,
) -> list[str]:
    """All SIMBAD identifiers for `name` ([] if unknown or SIMBAD is unreachable)."""
    key = f"simbad:ids:{name.lower()}"
    t = now()
    cached = cache.get_cached(key, t)
    if cached and cached[1]:
        return json.loads(cached[0])
    try:
        ids = resolve(name)
    except Exception:
        return json.loads(cached[0]) if cached else []
    cache.put_cached(key, json.dumps(ids), t, CACHE_TTL_S)
    return ids


def catalogue_aliases(simbad_ids: list[str]) -> list[str]:
    """The SIMBAD identifiers written the way our aliases are: 'HIP 27989', 'HD 39801',
    'HR 2061', and 'NAME Betelgeuse' → 'Betelgeuse'."""
    out = []
    for ident in simbad_ids:
        if ident.startswith("NAME "):
            out.append(ident[5:])
        elif ident.split(" ", 1)[0] in {"HIP", "HD", "HR", "Gaia"}:
            out.append(ident)
    return out
