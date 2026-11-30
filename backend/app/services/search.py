"""Typo-tolerant name search (spec 6.1 "Search", review item C1).

Three ways to find candidates, then one way to rank them:

1. Exact alias, ignoring case: "hip 27989", "SIRIUS".
2. Word prefixes (FTS5 `name_search`): "betel" → Betelgeuse, "alp cen" → "Alp Cen" aliases.
3. Shared trigrams (FTS5 `name_trigram`): "Betelguese" still shares most 3-letter pieces with
   "Betelgeuse". We ask for names containing ANY of the query's trigrams and let FTS5 rank them.

Ranking: rapidfuzz's WRatio (0–100) between the query and the alias that matched; exact matches score
100. Ties go to the brighter star (a name most people mean). If nothing scores well, SIMBAD is asked
for the object's other names (fallback).
"""

import re
import unicodedata
from dataclasses import dataclass

from rapidfuzz import fuzz

from app.data.repository import ObjectRepository, ObjectRow, ResponseCache
from app.services import simbad

MIN_SCORE = 60.0
GOOD_SCORE = 80.0  # below this, try SIMBAD too
CANDIDATES = 200

_APOSTROPHES = str.maketrans({c: "'" for c in "ʻʼ‘’`´"})
# "HIP27989" → "HIP 27989" (people often leave out the space).
_CATALOGUE = re.compile(r"^(hip|hd|hr|gl|gj|gaia dr[0-9])\s*(\d+)$", re.IGNORECASE)


@dataclass(frozen=True)
class Hit:
    object: ObjectRow
    matched_alias: str
    score: float
    via: str  # "exact" | "prefix" | "fuzzy" | "simbad"


def normalise(query: str) -> str:
    q = unicodedata.normalize("NFKC", query).translate(_APOSTROPHES)
    q = " ".join(q.split())
    m = _CATALOGUE.match(q)
    if m:
        q = f"{m.group(1).upper().replace('GJ', 'Gl')} {m.group(2)}"
    return q


def _quote(token: str) -> str:
    return '"' + token.replace('"', '""') + '"'


def _prefix_query(q: str) -> str | None:
    tokens = re.findall(r"\w+", q)
    return " AND ".join(_quote(t) + "*" for t in tokens) if tokens else None


def _trigram_query(q: str) -> str | None:
    text = q.lower()
    grams = {text[i : i + 3] for i in range(len(text) - 2)}
    grams = {g for g in grams if g.strip() and len(g) == 3}
    return " OR ".join(_quote(g) for g in sorted(grams)) if grams else None


def search(
    repo: ObjectRepository,
    cache: ResponseCache,
    query: str,
    *,
    limit: int = 10,
    resolver: simbad.Resolver | None = None,
) -> list[Hit]:
    q = normalise(query)
    if not q:
        return []
    found: dict[str, tuple[str, float, str]] = {}  # object_id → (alias, score, via)

    def consider(pairs: list[tuple[str, str]], via: str, exact: bool = False) -> None:
        for object_id, alias in pairs:
            score = 100.0 if exact else float(fuzz.WRatio(q.lower(), alias.lower()))
            if via == "prefix" and alias.lower().startswith(q.lower()):
                score = max(score, 95.0)  # the user typed the beginning of this name
            if object_id not in found or score > found[object_id][1]:
                found[object_id] = (alias, score, via)

    consider(repo.find_exact_alias(q), "exact", exact=True)
    if (pq := _prefix_query(q)) is not None:
        consider(repo.prefix_candidates(pq, CANDIDATES), "prefix")
    if len(q) >= 3 and (tq := _trigram_query(q)) is not None:
        consider(repo.trigram_candidates(tq, CANDIDATES), "fuzzy")

    if resolver is not None and max((s for _, s, _ in found.values()), default=0) < GOOD_SCORE:
        for alias in simbad.catalogue_aliases(simbad.identifiers(q, cache, resolver)):
            for object_id, matched in repo.find_exact_alias(alias):
                if object_id not in found or found[object_id][1] < 90.0:
                    found[object_id] = (matched, 90.0, "simbad")

    good = {k: v for k, v in found.items() if v[1] >= MIN_SCORE}
    objects = repo.get_many(list(good))

    def rank(object_id: str) -> tuple[float, int, float]:
        obj = objects[object_id]
        is_named = 0 if obj["name"] == good[object_id][0] else 1  # matched its display name
        mag = obj["apparent_mag"] if obj["apparent_mag"] is not None else 99.0
        return (-good[object_id][1], is_named, mag)

    ordered = sorted((k for k in good if k in objects), key=rank)[:limit]
    return [Hit(objects[k], good[k][0], round(good[k][1], 1), good[k][2]) for k in ordered]
