"""Turn the per-source tables into one list of objects with every field's source recorded."""

import numpy as np
import pandas as pd
from app.astro.coordinates import spherical_to_cartesian

from pipeline.sources.hyg import SUN_ID

# The columns every object has (matching the data model in spec section 4).
OBJECT_COLUMNS = [
    "id", "kind", "name", "aliases", "ra_deg", "dec_deg",
    "parallax_mas", "parallax_err_mas",
    "distance_pc", "distance_err_pc", "distance_source", "distance_low_confidence",
    "x_pc", "y_pc", "z_pc",
    "mass_value", "mass_unit", "radius_value", "radius_unit", "temperature_k",
    "spectral_type", "apparent_mag", "absolute_mag", "color_bv", "host_id", "extra", "sources",
]  # fmt: skip


def absolute_magnitude(apparent_mag: pd.Series, distance_pc: pd.Series) -> np.ndarray:
    """Distance modulus: M = m − 5 · log10(d / 10 pc).

    M is how bright the star would look from 10 parsecs. A star twice as far looks 4× fainter
    (inverse-square law), and the magnitude scale is logarithmic (5 magnitudes = 100× in
    brightness), which together give the 5·log10 term. Unknown or zero distance → NaN.
    """
    m = apparent_mag.to_numpy(dtype=float)
    d = distance_pc.to_numpy(dtype=float)
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(d > 0, m - 5.0 * np.log10(d / 10.0), np.nan)


def _fill(series: pd.Series, values: pd.Series) -> tuple[pd.Series, pd.Series]:
    """Fill NaNs in `series` from `values`; also return which rows were filled."""
    filled = series.isna() & values.notna()
    return series.where(~filled, values), filled


def finalise_stars(stars: pd.DataFrame, gaia_source_name: str, gaia_label: str) -> pd.DataFrame:
    out = stars.copy()
    for column in ["mass_value", "radius_value", "temperature_k"]:
        if column not in out:
            out[column] = np.nan
    for column in ["mass_unit", "radius_unit", "host_id"]:
        if column not in out:
            out[column] = None

    sources = [
        {
            "position": "hyg" if object_id != SUN_ID else "origin",
            "distance": distance_source,
            "apparent_mag": "hyg",
            "color_bv": "hyg",
            "spectral_type": "hyg",
            "absolute_mag": "derived: apparent_mag and distance (distance modulus)",
        }
        for object_id, distance_source in zip(out["id"], out["distance_source"], strict=True)
    ]

    # Physical parameters from Gaia's astrophysical_parameters, where the release has them.
    # FLAME radius is preferred over GSP-Phot (it uses Gaia's own distance and luminosity).
    gaia_cols = {c: out[c] if c in out else pd.Series(np.nan, index=out.index) for c in [
        "gaia_teff_gspphot", "gaia_radius_flame", "gaia_radius_gspphot", "gaia_mass_flame"]}  # fmt: skip
    out["temperature_k"], t_filled = _fill(out["temperature_k"], gaia_cols["gaia_teff_gspphot"])
    radius = gaia_cols["gaia_radius_flame"].fillna(gaia_cols["gaia_radius_gspphot"])
    out["radius_value"], r_filled = _fill(out["radius_value"], radius)
    out["mass_value"], m_filled = _fill(out["mass_value"], gaia_cols["gaia_mass_flame"])
    out.loc[r_filled, "radius_unit"] = "solar_radius"
    out.loc[m_filled, "mass_unit"] = "solar_mass"
    for i in np.flatnonzero(t_filled):
        sources[i]["temperature_k"] = f"{gaia_source_name}: GSP-Phot"
    for i in np.flatnonzero(r_filled):
        flame = pd.notna(gaia_cols["gaia_radius_flame"].iat[i])
        sources[i]["radius"] = f"{gaia_source_name}: {'FLAME' if flame else 'GSP-Phot'}"
    for i in np.flatnonzero(m_filled):
        sources[i]["mass"] = f"{gaia_source_name}: FLAME"
    out["sources"] = sources

    # Absolute magnitude, recomputed from the distance we actually chose. The Sun keeps HYG's value
    # (its "distance" of 0 has no distance modulus).
    out["absolute_mag"] = absolute_magnitude(out["apparent_mag"], out["distance_pc"])
    sun = out["id"] == SUN_ID
    out.loc[sun, "absolute_mag"] = out.loc[sun, "hyg_absmag"]
    for idx in out.index[sun]:  # .at, not .loc: pandas would try to unpack a dict assigned via .loc
        out.at[idx, "sources"] = {
            **out.at[idx, "sources"],
            "absolute_mag": "hyg",
            "mass": "IAU 2015 Resolution B3 (definition)",
            "radius": "IAU 2015 Resolution B3 (definition)",
            "temperature_k": "IAU 2015 Resolution B3 (nominal)",
        }

    xyz = spherical_to_cartesian(out["ra_deg"], out["dec_deg"], out["distance_pc"])
    out["x_pc"], out["y_pc"], out["z_pc"] = xyz[:, 0], xyz[:, 1], xyz[:, 2]
    out.loc[sun, ["x_pc", "y_pc", "z_pc"]] = 0.0

    # Gaia ID as a searchable alias, and the raw inputs in `extra` so every choice is traceable.
    has_gaia = (
        out["gaia_source_id"].notna()
        if "gaia_source_id" in out
        else pd.Series(False, index=out.index)
    )
    out["aliases"] = [
        [*aliases, f"{gaia_label} {int(sid)}"] if g else aliases
        for aliases, sid, g in zip(
            out["aliases"],
            out.get("gaia_source_id", pd.Series(pd.NA, index=out.index)),
            has_gaia,
            strict=True,
        )
    ]
    out["extra"] = [
        {
            "constellation": con,
            "hipparcos_parallax_mas": _num(hp),
            "hipparcos_parallax_err_mas": _num(hpe),
            "gaia_source_id": int(sid) if pd.notna(sid) else None,
            "gaia_parallax_mas": _num(gp),
            "gaia_parallax_err_mas": _num(gpe),
            "gaia_ruwe": _num(ruwe),
            "hyg_distance_pc": _num(hd),
        }
        for con, hp, hpe, sid, gp, gpe, ruwe, hd in zip(
            out["constellation"], out["hip_plx_mas"], out["hip_plx_err_mas"],
            out.get("gaia_source_id", pd.Series(pd.NA, index=out.index)), out["gaia_plx_mas"],
            out["gaia_plx_err_mas"], out["gaia_ruwe"], out["hyg_dist_pc"], strict=True,
        )  # fmt: skip
    ]
    # Kept for now, dropped by build.py: hip/hd (the exoplanet step matches hosts on them) and
    # HYG's own x/y/z (the summary checks ours against them).
    return out[[*OBJECT_COLUMNS, "hip", "hd", "hyg_x", "hyg_y", "hyg_z"]]


def finalise_new_hosts(hosts: pd.DataFrame) -> pd.DataFrame:
    """Host stars created from the Exoplanet Archive (not in HYG)."""
    if hosts.empty:
        return pd.DataFrame(columns=OBJECT_COLUMNS)
    out = hosts.copy()
    xyz = spherical_to_cartesian(out["ra_deg"], out["dec_deg"], out["distance_pc"])
    out["x_pc"], out["y_pc"], out["z_pc"] = xyz[:, 0], xyz[:, 1], xyz[:, 2]
    # The archive gives no parallax for the system distance, so we can't apply the p/σ > 5 test
    # directly. Equivalent test on distance: σ_d / d < 1/5 (first-order, same threshold).
    with np.errstate(divide="ignore", invalid="ignore"):
        relative = out["distance_err_pc"] / out["distance_pc"]
    out["distance_low_confidence"] = out["distance_source"].notna() & ~(relative < 0.2)
    for column in OBJECT_COLUMNS:
        if column not in out:
            out[column] = None
    return out[OBJECT_COLUMNS]


def place_planets(planets: pd.DataFrame, stars: pd.DataFrame) -> pd.DataFrame:
    """Exoplanets share their host star's position and distance. The planet–star separation
    (a few AU at most, ~10⁻⁵ pc) is far below any distance uncertainty."""
    if planets.empty:
        return pd.DataFrame(columns=OBJECT_COLUMNS)
    host_cols = ["ra_deg", "dec_deg", "parallax_mas", "parallax_err_mas", "distance_pc", "distance_err_pc",
                 "distance_source", "distance_low_confidence", "x_pc", "y_pc", "z_pc"]  # fmt: skip
    hosts = stars.set_index("id")[host_cols]
    out = planets.join(hosts, on="host_id")
    for column in OBJECT_COLUMNS:
        if column not in out:
            out[column] = None
    return out[OBJECT_COLUMNS]


def finalise_solar_system(bodies: pd.DataFrame) -> pd.DataFrame:
    out = bodies.copy()
    for column in OBJECT_COLUMNS:
        if column not in out:
            out[column] = None
    return out[OBJECT_COLUMNS]


def _num(value: object) -> float | None:
    return float(value) if pd.notna(value) else None
