"""Positions of the Sun's planets, the Moon and Pluto for a given date, from JPL Horizons.

- Heliocentric (centre: the Sun's body, Horizons location "@10").
- Equatorial ICRF axes, requested explicitly with refplane='earth'. astroquery's default is the
  ecliptic, which would tilt everything by 23.4° relative to the stars (spec review B4).
- Geometric positions at 00:00 TDB on the date.
- Cached for 24 h. If Horizons is down, the last cached answer is returned with `stale = True`
  (spec section 7: "show cached data and a small notice").
"""

import json
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date

from app.astro.distance import AU_PER_PC
from app.data.repository import ResponseCache

# Our object id → Horizons body id. (599 is Jupiter itself, not the Jupiter-system barycentre "5".)
BODIES: dict[str, str] = {
    "planet:sol:mercury": "199",
    "planet:sol:venus": "299",
    "planet:sol:earth": "399",
    "moon:earth:moon": "301",
    "planet:sol:mars": "499",
    "planet:sol:jupiter": "599",
    "planet:sol:saturn": "699",
    "planet:sol:uranus": "799",
    "planet:sol:neptune": "899",
    "dwarf:sol:pluto": "999",
}
CACHE_TTL_S = 24 * 3600

#: Fetches {object_id: (x, y, z) in AU} for one date. Swapped for a fake in tests.
Fetcher = Callable[[date], dict[str, tuple[float, float, float]]]


class HorizonsUnavailable(RuntimeError):
    """Horizons couldn't be reached and nothing is cached for this date."""


@dataclass(frozen=True)
class Positions:
    date: date
    xyz_au: dict[str, tuple[float, float, float]]
    stale: bool  # True = Horizons was unreachable, this is an older cached answer
    fetched_at: float

    def xyz_pc(self, object_id: str) -> tuple[float, float, float] | None:
        au = self.xyz_au.get(object_id)
        return None if au is None else (au[0] / AU_PER_PC, au[1] / AU_PER_PC, au[2] / AU_PER_PC)


def fetch_from_horizons(day: date) -> dict[str, tuple[float, float, float]]:
    from astropy.time import Time
    from astroquery.jplhorizons import Horizons

    jd = Time(day.isoformat(), scale="tdb").jd
    result = {}
    for object_id, body in BODIES.items():
        v = Horizons(id=body, location="@10", epochs=jd, id_type=None).vectors(refplane="earth")
        result[object_id] = (float(v["x"][0]), float(v["y"][0]), float(v["z"][0]))
    return result


def positions_for(
    day: date,
    cache: ResponseCache,
    fetch: Fetcher = fetch_from_horizons,
    now: Callable[[], float] = time.time,
) -> Positions:
    key = f"horizons:helio-eq:{day.isoformat()}"
    t = now()
    cached = cache.get_cached(key, t)
    if cached and cached[1]:
        payload = json.loads(cached[0])
        return Positions(day, _tuples(payload["xyz_au"]), False, payload["fetched_at"])
    try:
        xyz = fetch(day)
    except Exception as error:  # any network/parse failure: fall back to the cache if we can
        if cached:
            payload = json.loads(cached[0])
            return Positions(day, _tuples(payload["xyz_au"]), True, payload["fetched_at"])
        raise HorizonsUnavailable(f"JPL Horizons unavailable: {error}") from error
    cache.put_cached(key, json.dumps({"xyz_au": xyz, "fetched_at": t}), t, CACHE_TTL_S)
    return Positions(day, xyz, False, t)


def _tuples(raw: dict[str, list[float]]) -> dict[str, tuple[float, float, float]]:
    return {k: (v[0], v[1], v[2]) for k, v in raw.items()}
