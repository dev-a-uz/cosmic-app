"""Choose ONE distance for each star, and record where it came from.

The rule (spec section 5, plus the RUWE cut approved on 2026-11-29), tried in this order:

    1. Gaia      if parallax_over_error > 5 AND ruwe < 1.4      → source "gaia_dr4"
    2. Hipparcos if its parallax is positive                     → source "hipparcos_2007"
                 (low-confidence when parallax_over_error ≤ 5)
    3. HYG       if HYG has a distance                           → source "hyg"
                 (always low-confidence: HYG gives no error, so we can't check it)
    4. otherwise null. Never 0.

Why Gaia first: its parallaxes are typically 10–100× more precise than Hipparcos.
Why the RUWE cut: RUWE ("renormalised unit weight error") measures how well a single-star model
fits Gaia's measurements. Above ~1.4 the star is often an unresolved binary or too bright, and
the quoted parallax error can't be trusted. Then Hipparcos is the safer choice.

For every star where Gaia existed but wasn't used, the change log says why.
"""

import numpy as np
import pandas as pd
from app.astro.coordinates import (
    distance_error_pc,
    is_parallax_trustworthy,
    parallax_to_distance_pc,
)

from pipeline.changelog import ChangeLog
from pipeline.config import MAX_RUWE
from pipeline.sources.hyg import SUN_ID


def choose_distances(
    stars: pd.DataFrame,
    hipparcos: pd.DataFrame | None,
    gaia: pd.DataFrame | None,
    gaia_source_name: str,
    log: ChangeLog,
) -> pd.DataFrame:
    """Adds parallax_mas, parallax_err_mas, distance_pc, distance_err_pc, distance_source and
    distance_low_confidence columns (plus the Gaia/Hipparcos inputs, for traceability)."""
    out = stars.copy()
    for frame in (hipparcos, gaia):
        if frame is not None and not frame.empty:
            # Rows without a HIP number can't be matched. (pandas would otherwise pair a missing
            # HIP with another missing HIP, as if they were the same star.)
            frame = frame[frame["hip"].notna()]
            # One row per HIP number; if a source lists a HIP twice, keep the first and log.
            dupes = frame["hip"].duplicated(keep="first")
            for hip in frame.loc[dupes, "hip"]:
                log.add(
                    "distances", "dropped", f"star:hip:{int(hip)}", "duplicate HIP in cross-match"
                )
            out = out.merge(frame[~dupes], on="hip", how="left")
    for column in [
        "hip_plx_mas",
        "hip_plx_err_mas",
        "gaia_plx_mas",
        "gaia_plx_err_mas",
        "gaia_ruwe",
    ]:
        if column not in out:
            out[column] = np.nan
    if "gaia_source_id" not in out:
        out["gaia_source_id"] = pd.array([pd.NA] * len(out), dtype="Int64")

    gaia_ok = is_parallax_trustworthy(out["gaia_plx_mas"], out["gaia_plx_err_mas"]) & (
        out["gaia_ruwe"] < MAX_RUWE
    )
    hip_ok = out["hip_plx_mas"] > 0
    hyg_ok = out["hyg_dist_pc"].notna()

    # np.select picks, row by row, the value from the first condition that is True.
    conditions = [gaia_ok, ~gaia_ok & hip_ok, ~gaia_ok & ~hip_ok & hyg_ok]
    source = np.select(conditions, [gaia_source_name, "hipparcos_2007", "hyg"], "")
    # dtype=object so that "unknown" is a real None (pandas 3's text dtype would turn it into NaN).
    out["distance_source"] = pd.Series([s or None for s in source], index=out.index, dtype=object)
    out["parallax_mas"] = np.select(
        conditions[:2], [out["gaia_plx_mas"], out["hip_plx_mas"]], np.nan
    )
    out["parallax_err_mas"] = np.select(
        conditions[:2], [out["gaia_plx_err_mas"], out["hip_plx_err_mas"]], np.nan
    )
    out["distance_pc"] = np.where(
        conditions[2], out["hyg_dist_pc"], parallax_to_distance_pc(out["parallax_mas"])
    )
    out["distance_err_pc"] = distance_error_pc(out["parallax_mas"], out["parallax_err_mas"])
    out["distance_low_confidence"] = out["distance_source"].notna() & ~is_parallax_trustworthy(
        out["parallax_mas"], out["parallax_err_mas"]
    )

    # The Sun is the origin of our coordinates: distance exactly 0, not "unknown".
    sun = out["id"] == SUN_ID
    out.loc[sun, ["distance_pc", "distance_err_pc"]] = 0.0
    out.loc[sun, "distance_source"] = None
    out.loc[sun, "distance_low_confidence"] = False

    _log_rejected_gaia(out, gaia_ok, log)
    for object_id in out.loc[out["distance_source"].isna() & ~sun, "id"]:
        log.add("distances", "set_null", object_id, "no usable parallax or distance in any source")
    return out


def _log_rejected_gaia(out: pd.DataFrame, gaia_ok: pd.Series, log: ChangeLog) -> None:
    has_gaia = out["gaia_plx_mas"].notna()
    for _, row in out[has_gaia & ~gaia_ok].iterrows():
        if not row["gaia_ruwe"] < MAX_RUWE:
            reason = f"Gaia rejected: ruwe >= {MAX_RUWE}"
        else:
            reason = "Gaia rejected: parallax_over_error <= 5"
        detail = (
            f"plx={row['gaia_plx_mas']:.4g}±{row['gaia_plx_err_mas']:.2g} mas, ruwe={row['gaia_ruwe']:.3g}; "
            f"used {row['distance_source']}"
        )
        log.add("distances", "changed", row["id"], reason, detail)
