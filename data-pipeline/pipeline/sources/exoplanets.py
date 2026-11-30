"""NASA Exoplanet Archive, Planetary Systems Composite Parameters (`pscomppars`): one row per planet.

Decisions (2026-11-29, spec review A5):
- Planets are linked to a host star already in our catalogue (by HIP, then HD, then exact name).
- Hosts that aren't in HYG (most of them: Kepler/TESS stars are faint) become new star objects,
  using the archive's own position and distance.
- About half the masses are not measured: the archive fills them from a mass–radius relation
  (`pl_bmassprov = "M-R relationship"`). We keep them but label them "calculated (model)".
  The same goes for radii whose reference says "Calculated Value".
- `pl_bmassprov = "Msini"` means a MINIMUM mass (M·sin i): labelled as such.

Composite rows mix values from different papers, so every field records its own reference.
"""

import io
import re

import numpy as np
import pandas as pd
import requests

from pipeline.changelog import ChangeLog
from pipeline.config import EXOPLANET_TAP_URL

COLUMNS = [
    "pl_name", "hostname", "hip_name", "hd_name", "gaia_dr3_id", "ra", "dec", "sy_snum",
    "sy_dist", "sy_disterr1", "sy_disterr2", "sy_dist_reflink",
    "pl_bmasse", "pl_bmasseerr1", "pl_bmasseerr2", "pl_bmassprov", "pl_bmasse_reflink",
    "pl_rade", "pl_radeerr1", "pl_radeerr2", "pl_rade_reflink",
    "pl_eqt", "pl_eqt_reflink", "pl_orbper", "discoverymethod", "disc_year",
    "st_teff", "st_rad", "st_mass",
]  # fmt: skip

MASS_KIND = {  # pl_bmassprov → what the number means
    "Mass": "mass",
    "Msini": "minimum_mass",
    "Msin(i)/sin(i)": "mass",  # true mass recovered from M·sin i and a known inclination
    "M-R relationship": "calculated_mass",
}


def fetch_exoplanets() -> pd.DataFrame:
    """One plain SELECT of the whole table (≈6,500 rows) as CSV."""
    query = f"SELECT {', '.join(COLUMNS)} FROM pscomppars"
    response = requests.get(
        EXOPLANET_TAP_URL, params={"query": query, "format": "csv"}, timeout=120
    )
    response.raise_for_status()
    if not response.text.startswith(COLUMNS[0]):
        raise RuntimeError("Exoplanet Archive returned something that isn't our CSV (blocked?)")
    return pd.read_csv(io.StringIO(response.text), low_memory=False)


def slug(text: str) -> str:
    """'Kepler-452 b' → 'kepler-452-b'. Used for stable, URL-safe IDs."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _catalogue_number(value: object, prefix: str) -> int | None:
    """'HIP 70890' → 70890; anything else (incl. 'HIP 70890 A') → None, to avoid wrong matches."""
    if not isinstance(value, str):
        return None
    match = re.fullmatch(rf"{prefix}\s+(\d+)", value.strip())
    return int(match.group(1)) if match else None


def _reference(reflink: object) -> str | None:
    """The archive's reference cell is an HTML link; keep only the visible text."""
    if not isinstance(reflink, str) or not reflink.strip():
        return None
    return re.sub(r"<[^>]+>", "", reflink).strip() or None


def _symmetric_error(err1: float, err2: float) -> float:
    """The archive gives + and − errors separately; we store their mean absolute value.
    (A Monte Carlo in Stage 3 can use them separately; they're kept in `extra`.)"""
    errors = [abs(e) for e in (err1, err2) if pd.notna(e)]
    return float(np.mean(errors)) if errors else np.nan


def link_hosts(planets: pd.DataFrame, stars: pd.DataFrame, log: ChangeLog) -> dict[str, str]:
    """Map each hostname to the id of an existing star, or of a new one we'll create."""
    by_hip = dict(
        zip(stars["hip"].dropna().astype(int), stars.loc[stars["hip"].notna(), "id"], strict=True)
    )
    by_hd = dict(
        zip(stars["hd"].dropna().astype(int), stars.loc[stars["hd"].notna(), "id"], strict=True)
    )
    by_name: dict[str, str] = {}
    for object_id, aliases in zip(stars["id"], stars["aliases"], strict=True):
        for alias in aliases:
            by_name.setdefault(alias.lower(), object_id)

    hosts: dict[str, str] = {}
    for host, rows in planets.groupby("hostname", sort=False):
        first = rows.iloc[0]
        hip = _catalogue_number(first["hip_name"], "HIP")
        hd = _catalogue_number(first["hd_name"], "HD")
        if hip is not None and hip in by_hip:
            hosts[host] = by_hip[hip]
        elif hd is not None and hd in by_hd:
            hosts[host] = by_hd[hd]
        elif host.lower() in by_name:
            hosts[host] = by_name[host.lower()]
            log.add("exoplanets", "changed", hosts[host], "host matched by name only", host)
        else:
            hosts[host] = f"star:exo:{slug(host)}"
            log.add(
                "exoplanets", "added", hosts[host], "host star not in HYG; created from archive"
            )
    return hosts


def build_exoplanet_objects(
    planets: pd.DataFrame, stars: pd.DataFrame, log: ChangeLog
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Returns (new host stars, planets) as tables in our object format."""
    hosts = link_hosts(planets, stars, log)
    existing = set(stars["id"])

    new_hosts = []
    for host, rows in planets.groupby("hostname", sort=False):
        host_id = hosts[host]
        if host_id in existing:
            continue
        r = rows.iloc[0]
        new_hosts.append(
            {
                "id": host_id,
                "kind": "star",
                "name": host,
                "aliases": list(
                    dict.fromkeys(
                        [host, *[a for a in (r["hip_name"], r["hd_name"]) if isinstance(a, str)]]
                    )
                ),
                "ra_deg": float(r["ra"]),
                "dec_deg": float(r["dec"]),
                "distance_pc": float(r["sy_dist"]) if pd.notna(r["sy_dist"]) else np.nan,
                "distance_err_pc": _symmetric_error(r["sy_disterr1"], r["sy_disterr2"]),
                "distance_source": "exoplanet_archive" if pd.notna(r["sy_dist"]) else None,
                "temperature_k": float(r["st_teff"]) if pd.notna(r["st_teff"]) else np.nan,
                "radius_value": float(r["st_rad"]) if pd.notna(r["st_rad"]) else np.nan,
                "radius_unit": "solar_radius",
                "mass_value": float(r["st_mass"]) if pd.notna(r["st_mass"]) else np.nan,
                "mass_unit": "solar_mass",
                "sources": {
                    "position": "exoplanet_archive",
                    "distance": f"exoplanet_archive: {_reference(r['sy_dist_reflink']) or 'unknown reference'}",
                    "temperature_k": "exoplanet_archive",
                    "radius": "exoplanet_archive",
                    "mass": "exoplanet_archive",
                },
                "extra": {
                    "gaia_dr3_id": r["gaia_dr3_id"] if isinstance(r["gaia_dr3_id"], str) else None
                },
            }
        )

    rows = []
    for _, p in planets.iterrows():
        mass_kind = MASS_KIND.get(p["pl_bmassprov"]) if isinstance(p["pl_bmassprov"], str) else None
        if pd.notna(p["pl_bmasse"]) and mass_kind is None:
            log.add(
                "exoplanets",
                "changed",
                f"exo:{slug(p['pl_name'])}",
                "unknown pl_bmassprov",
                str(p["pl_bmassprov"]),
            )
        radius_ref = _reference(p["pl_rade_reflink"])
        radius_calculated = bool(radius_ref and "calculated" in radius_ref.lower())
        rows.append(
            {
                "id": f"exo:{slug(p['pl_name'])}",
                "kind": "exoplanet",
                "name": p["pl_name"],
                "aliases": [p["pl_name"]],
                "host_id": hosts[p["hostname"]],
                "mass_value": float(p["pl_bmasse"]) if pd.notna(p["pl_bmasse"]) else np.nan,
                "mass_unit": "earth_mass",
                "radius_value": float(p["pl_rade"]) if pd.notna(p["pl_rade"]) else np.nan,
                "radius_unit": "earth_radius",
                # For planets the archive gives the *equilibrium* temperature (computed from the
                # star's light and the orbit), not a measured surface temperature. Kept, and labelled.
                "temperature_k": float(p["pl_eqt"]) if pd.notna(p["pl_eqt"]) else np.nan,
                "sources": {
                    "mass": f"exoplanet_archive: {_reference(p['pl_bmasse_reflink']) or 'unknown reference'}",
                    "radius": f"exoplanet_archive: {radius_ref or 'unknown reference'}",
                    "temperature_k": f"exoplanet_archive: {_reference(p['pl_eqt_reflink']) or 'unknown reference'}",
                    "position": "host star",
                    "distance": "host star",
                },
                "extra": {
                    "mass_kind": mass_kind if pd.notna(p["pl_bmasse"]) else None,
                    "mass_err_plus": p["pl_bmasseerr1"] if pd.notna(p["pl_bmasseerr1"]) else None,
                    "mass_err_minus": p["pl_bmasseerr2"] if pd.notna(p["pl_bmasseerr2"]) else None,
                    "radius_kind": (
                        ("calculated_radius" if radius_calculated else "radius")
                        if pd.notna(p["pl_rade"])
                        else None
                    ),
                    "radius_err_plus": p["pl_radeerr1"] if pd.notna(p["pl_radeerr1"]) else None,
                    "radius_err_minus": p["pl_radeerr2"] if pd.notna(p["pl_radeerr2"]) else None,
                    "temperature_kind": "equilibrium" if pd.notna(p["pl_eqt"]) else None,
                    "orbital_period_days": p["pl_orbper"] if pd.notna(p["pl_orbper"]) else None,
                    "discovery_method": (
                        p["discoverymethod"] if isinstance(p["discoverymethod"], str) else None
                    ),
                    "discovery_year": int(p["disc_year"]) if pd.notna(p["disc_year"]) else None,
                },
            }
        )
    return pd.DataFrame(new_hosts), pd.DataFrame(rows)
