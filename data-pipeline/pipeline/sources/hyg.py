"""HYG v4.4: the base star catalogue (Hipparcos + Yale Bright Star + Gliese), ~120,000 stars.

What we take from it: names, catalogue numbers, position, V magnitude, B–V colour, spectral type,
and HYG's own distance (used only when no better parallax exists).

Things in the file that are easy to get wrong:
- `ra` is in HOURS, `dec` in degrees.
- `dist >= 100000` is a placeholder meaning "no usable parallax". We store null instead.
- Row 0 is the Sun ("Sol"), at distance 0.
"""

from pathlib import Path

import numpy as np
import pandas as pd
import requests
from app.astro.coordinates import ra_hours_to_degrees

from pipeline.changelog import ChangeLog
from pipeline.config import HYG_UNKNOWN_DISTANCE_PC, HYG_URL

SUN_ID = "star:sol"


def download_hyg(path: Path, *, refresh: bool, offline: bool) -> Path:
    """Saves the gzipped CSV as-is (it's already compact) and returns its path."""
    if path.exists() and not refresh:
        return path
    if offline:
        raise FileNotFoundError(f"{path.name} is not cached and --offline was given")
    path.parent.mkdir(parents=True, exist_ok=True)
    with requests.get(HYG_URL, stream=True, timeout=120) as response:
        response.raise_for_status()
        tmp = path.with_suffix(".part")
        with tmp.open("wb") as f:
            for chunk in response.iter_content(chunk_size=1 << 20):
                f.write(chunk)
    tmp.rename(path)
    return path


def read_hyg(path: Path) -> pd.DataFrame:
    # Catalogue numbers must stay integers; pandas' nullable Int64 keeps "missing" as <NA>, not 0.
    return pd.read_csv(
        path,
        dtype={"hip": "Int64", "hd": "Int64", "hr": "Int64", "id": "Int64"},
        keep_default_na=True,
        low_memory=False,
    )


def _text(value: object) -> str | None:
    """HYG uses empty strings for missing text; normalise to None and trim spaces."""
    if value is None or (isinstance(value, float) and np.isnan(value)) or value is pd.NA:
        return None
    text = " ".join(str(value).split())
    return text or None


def _object_id(row: pd.Series) -> tuple[str, str]:
    """Our stable ID and the catalogue it's based on. Order: HIP → HD → Gliese → HYG's row id.
    HYG's own id isn't stable between versions, so it's the last resort (and gets logged)."""
    if row["id"] == 0:
        return SUN_ID, "sun"
    if pd.notna(row["hip"]):
        return f"star:hip:{int(row['hip'])}", "hip"
    if pd.notna(row["hd"]):
        return f"star:hd:{int(row['hd'])}", "hd"
    gl = _text(row.get("gl"))
    if gl:
        return "star:gl:" + gl.lower().replace(" ", "-"), "gl"
    return f"star:hyg:{int(row['id'])}", "hyg"


def _names(row: pd.Series) -> tuple[str, list[str]]:
    """Display name and every alias we know from HYG."""
    if row["id"] == 0:
        return "Sun", ["Sun", "Sol"]
    proper, bf, gl = _text(row.get("proper")), _text(row.get("bf")), _text(row.get("gl"))
    catalogue = [
        f"HIP {int(row['hip'])}" if pd.notna(row["hip"]) else None,
        f"HD {int(row['hd'])}" if pd.notna(row["hd"]) else None,
        f"HR {int(row['hr'])}" if pd.notna(row["hr"]) else None,
        gl,
    ]
    aliases = [a for a in [proper, bf, *catalogue] if a]
    name = aliases[0] if aliases else f"HYG {int(row['id'])}"
    return name, list(dict.fromkeys(aliases or [name]))  # dict.fromkeys: dedupe, keep order


def clean_hyg(raw: pd.DataFrame, log: ChangeLog) -> pd.DataFrame:
    """Turn raw HYG rows into our star table. Never invents values: unknown stays NaN/None."""
    ids_and_basis = raw.apply(_object_id, axis=1, result_type="expand")
    names = raw.apply(_names, axis=1, result_type="expand")

    stars = pd.DataFrame(
        {
            "id": ids_and_basis[0],
            "id_basis": ids_and_basis[1],
            "kind": "star",
            "name": names[0],
            "aliases": names[1],
            "hyg_id": raw["id"],
            "hip": raw["hip"],
            "hd": raw["hd"],
            "ra_deg": ra_hours_to_degrees(raw["ra"]),
            "dec_deg": raw["dec"].astype(float),
            "hyg_dist_pc": raw["dist"].astype(float),
            "hyg_x": raw["x"].astype(float),
            "hyg_y": raw["y"].astype(float),
            "hyg_z": raw["z"].astype(float),
            "hyg_absmag": raw["absmag"].astype(float),
            "apparent_mag": raw["mag"].astype(float),
            "color_bv": raw["ci"].astype(float),
            "spectral_type": raw["spect"].map(_text),
            "constellation": raw["con"].map(_text),
        }
    )

    # The Sun: its direction "from the Sun" is undefined, so RA/Dec are null; its distance is 0.
    sun = stars["id"] == SUN_ID
    stars.loc[sun, ["ra_deg", "dec_deg"]] = np.nan

    # HYG's "unknown distance" placeholder → null, and log every one.
    placeholder = stars["hyg_dist_pc"] >= HYG_UNKNOWN_DISTANCE_PC
    for object_id in stars.loc[placeholder, "id"]:
        log.add("hyg", "set_null", object_id, "HYG distance placeholder (>= 100000 pc)")
    stars.loc[placeholder, ["hyg_dist_pc", "hyg_x", "hyg_y", "hyg_z", "hyg_absmag"]] = np.nan

    for object_id in stars.loc[stars["id_basis"] == "hyg", "id"]:
        log.add("hyg", "changed", object_id, "no HIP/HD/Gliese number; using unstable HYG row id")

    # Two HYG rows can share a catalogue number (e.g. components of a double star listed under
    # one HIP). IDs must be unique, so later duplicates get the HYG row id appended.
    duplicate = stars["id"].duplicated(keep="first")
    for idx in stars.index[duplicate]:
        new_id = f"{stars.at[idx, 'id']}~hyg{int(stars.at[idx, 'hyg_id'])}"
        log.add("hyg", "changed", new_id, "duplicate catalogue id; HYG row id appended")
        stars.at[idx, "id"] = new_id

    return stars.reset_index(drop=True)
