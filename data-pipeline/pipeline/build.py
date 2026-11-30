"""Runs every step in order and prints a summary. Entry point: `make data`.

1. HYG           download (cached) → clean → star table
2. Hipparcos     parallax errors for HIP stars
3. Gaia          better parallaxes (skipped, with a note, if the release isn't reachable)
4. Distances     one distance per star, by the documented rule
5. Exoplanets    planets + their host stars
6. Curated       Sun, planets, Moon, Pluto; famous-star literature values
7. Output        SQLite (+FTS5), stars.bin, changes.csv, summary.json
"""

import json
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime

import numpy as np
import pandas as pd

from pipeline import catalog
from pipeline.cache import cached_table, fetched_at
from pipeline.changelog import ChangeLog
from pipeline.config import HYG_VERSION, Settings
from pipeline.database import write_database
from pipeline.distances import choose_distances
from pipeline.sources import curated, exoplanets, gaia, hipparcos, hyg
from pipeline.starfile import select_map_stars, write_localized_names, write_star_file


@dataclass
class Sources:
    """Functions that fetch each source. Tests replace them with offline fakes."""

    hyg: Callable[[Settings, bool, bool], pd.DataFrame]
    hipparcos: Callable[[], pd.DataFrame]
    gaia: Callable[[str], pd.DataFrame]
    exoplanets: Callable[[], pd.DataFrame]


def live_sources() -> Sources:
    def load_hyg(settings: Settings, refresh: bool, offline: bool) -> pd.DataFrame:
        path = hyg.download_hyg(
            settings.raw_dir / "hyg_v44.csv.gz", refresh=refresh, offline=offline
        )
        return hyg.read_hyg(path)

    return Sources(
        load_hyg, hipparcos.fetch_hipparcos, gaia.fetch_gaia, exoplanets.fetch_exoplanets
    )


def build(
    settings: Settings,
    sources: Sources,
    *,
    refresh: bool = False,
    offline: bool = False,
    use_gaia: bool = True,
    echo: Callable[[str], None] = print,
) -> dict:
    log = ChangeLog()
    started = time.monotonic()

    def step(name: str) -> None:
        echo(f"[{time.monotonic() - started:6.1f}s] {name}")

    step("1/7 HYG")
    raw_hyg = sources.hyg(settings, refresh, offline)
    stars = hyg.clean_hyg(raw_hyg, log)
    proper_named = set(
        stars.loc[raw_hyg["proper"].notna().to_numpy() & (stars["id"] != hyg.SUN_ID), "id"]
    )

    step("2/7 Hipparcos 2007")
    hip_path = settings.raw_dir / "hipparcos2007.csv"
    hip_table = cached_table(
        hip_path,
        sources.hipparcos,
        "HEASARC hipnewcat (van Leeuwen 2007, = VizieR I/311)",
        refresh=refresh,
        offline=offline,
    )
    hip_table["hip"] = hip_table["hip"].astype("Int64")

    step(f"3/7 Gaia ({settings.gaia_release})")
    gaia_table: pd.DataFrame | None = None
    gaia_status = "disabled (--no-gaia)"
    if use_gaia:
        gaia_path = settings.raw_dir / f"{settings.gaia_release}_hipparcos.csv"
        try:
            gaia_table = cached_table(
                gaia_path,
                lambda: sources.gaia(settings.gaia_release),
                f"ESA Gaia archive, {settings.gaia_release}",
                refresh=refresh,
                offline=offline,
            )
            gaia_table["hip"] = gaia_table["hip"].astype("Int64")
            gaia_status = f"used ({len(gaia_table)} cross-matched rows)"
        except (gaia.GaiaUnavailable, FileNotFoundError) as error:
            gaia_status = f"NOT USED: {error}"
            log.note(f"Gaia skipped: {error}. Distances fall back to Hipparcos 2007 / HYG.")
    echo(f"         Gaia: {gaia_status}")

    step("4/7 Distances")
    stars = choose_distances(stars, hip_table, gaia_table, settings.gaia_distance_source, log)
    stars = curated.apply_sun_values(stars)
    stars = catalog.finalise_stars(
        stars, settings.gaia_distance_source, settings.gaia_source_id_label
    )
    stars = curated.apply_famous_stars(stars, settings.curated_dir, log)

    step("5/7 Exoplanets")
    exo_path = settings.raw_dir / "pscomppars.csv"
    planets_raw = cached_table(
        exo_path,
        sources.exoplanets,
        "NASA Exoplanet Archive pscomppars",
        refresh=refresh,
        offline=offline,
    )
    new_hosts, planets = exoplanets.build_exoplanet_objects(planets_raw, stars, log)
    new_hosts = catalog.finalise_new_hosts(new_hosts)
    stars_for_summary = stars
    stars = stars[catalog.OBJECT_COLUMNS]  # hip/hd were only needed for host matching
    all_stars = pd.concat([stars, new_hosts], ignore_index=True)
    planets = catalog.place_planets(planets, all_stars)

    step("6/7 Curated Solar System")
    solar = catalog.finalise_solar_system(curated.load_solar_system(settings.curated_dir))

    objects = pd.concat([all_stars, planets, solar], ignore_index=True)
    objects = curated.apply_localized_names(objects, settings.curated_dir, log)
    duplicated = objects["id"].duplicated(keep="first")
    for object_id in objects.loc[duplicated, "id"]:
        log.add("output", "dropped", object_id, "duplicate object id across sources")
    objects = objects[~duplicated]

    step("7/7 Writing SQLite, stars.bin, changes.csv")
    exo_hosts = set(planets["host_id"].dropna())
    map_stars = select_map_stars(objects)
    dropped_from_map = objects[(objects["kind"] == "star") & objects["x_pc"].isna()]
    for object_id in dropped_from_map["id"]:
        log.add(
            "starfile",
            "skipped",
            object_id,
            "unknown distance: can't place in 3D (still searchable)",
        )
    star_count = write_star_file(map_stars, exo_hosts, proper_named, settings.out_dir)
    display_names = curated.localized_display_names(objects, settings.curated_dir)
    write_localized_names(display_names, map_stars, settings.out_dir)

    summary = _summary(
        objects,
        raw_hyg,
        hip_table,
        gaia_table,
        planets_raw,
        new_hosts,
        star_count,
        gaia_status,
        stars_for_summary,
        settings,
        log,
    )
    summary["duration_s"] = round(time.monotonic() - started, 1)
    write_database(objects, settings.database_path, {"summary": summary})
    log.write_csv(settings.out_dir / "changes.csv")
    (settings.out_dir / "summary.json").write_text(json.dumps(summary, indent=2, default=str))
    echo(format_summary(summary))
    return summary


def _summary(
    objects,
    raw_hyg,
    hip_table,
    gaia_table,
    planets_raw,
    new_hosts,
    star_count,
    gaia_status,
    stars,
    settings,
    log,
) -> dict:
    star_rows = objects[objects["kind"] == "star"]
    labels = star_rows["distance_source"].where(star_rows["id"] != hyg.SUN_ID, "origin (the Sun)")
    by_source = labels.fillna("none (unknown)").value_counts().to_dict()
    # Sanity check: for stars whose distance still comes from HYG, our x/y/z must reproduce HYG's.
    hyg_rows = stars[stars["distance_source"] == "hyg"]
    return {
        "built_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "inputs": {
            f"HYG {HYG_VERSION}": len(raw_hyg),
            "Hipparcos 2007 (HEASARC)": len(hip_table),
            f"Gaia {settings.gaia_release}": len(gaia_table) if gaia_table is not None else 0,
            "Exoplanet Archive pscomppars": len(planets_raw),
        },
        "gaia": gaia_status,
        "raw_fetched_at": {
            name: fetched_at(settings.raw_dir / file)
            for name, file in [
                ("hipparcos", "hipparcos2007.csv"),
                ("exoplanets", "pscomppars.csv"),
                ("gaia", f"{settings.gaia_release}_hipparcos.csv"),
            ]
        },
        "objects_by_kind": objects["kind"].value_counts().to_dict(),
        "star_distances_by_source": by_source,
        "low_confidence_distances": int(
            star_rows["distance_low_confidence"].fillna(False).astype(bool).sum()
        ),
        "exoplanet_hosts_created_from_archive": len(new_hosts),
        "exoplanet_masses": objects.loc[objects["kind"] == "exoplanet", "extra"]
        .map(lambda e: e.get("mass_kind") or "unknown")
        .value_counts()
        .to_dict(),
        "stars_in_star_file": star_count,
        "changes_by_reason": {
            f"{s} / {a} / {r}": n for (s, a, r), n in sorted(log.counts().items())
        },
        "notes": log.notes,
        "check_xyz_vs_hyg_relative_diff": _xyz_vs_hyg(hyg_rows),
    }


def _xyz_vs_hyg(rows: pd.DataFrame) -> dict | None:
    """|our xyz − HYG's xyz| / distance, for stars that use HYG's distance unchanged.
    Ours comes from RA/Dec/distance; HYG's own x/y/z for a few stars was computed from slightly
    different coordinates (up to ~1 arcminute), so a tiny difference is expected."""
    if rows.empty or "hyg_x" not in rows:
        return None
    ours = rows[["x_pc", "y_pc", "z_pc"]].to_numpy(float)
    theirs = rows[["hyg_x", "hyg_y", "hyg_z"]].to_numpy(float)
    with np.errstate(divide="ignore", invalid="ignore"):
        rel = np.linalg.norm(ours - theirs, axis=1) / rows["distance_pc"].to_numpy(float)
    return {"median": float(np.nanmedian(rel)), "max": float(np.nanmax(rel)), "stars": len(rows)}


def format_summary(s: dict) -> str:
    lines = ["", "=== Data build summary ===", "Input rows:"]
    lines += [f"  {k:<32} {v:>8,}" for k, v in s["inputs"].items()]
    lines += [f"Gaia: {s['gaia']}", "Objects by kind:"]
    lines += [f"  {k:<32} {v:>8,}" for k, v in s["objects_by_kind"].items()]
    lines += ["Star distances by source:"]
    lines += [f"  {k:<32} {v:>8,}" for k, v in s["star_distances_by_source"].items()]
    lines += [f"  {'(low-confidence)':<32} {s['low_confidence_distances']:>8,}"]
    lines += ["Exoplanet masses:"]
    lines += [f"  {k:<32} {v:>8,}" for k, v in s["exoplanet_masses"].items()]
    lines += [f"Host stars created from archive: {s['exoplanet_hosts_created_from_archive']:,}"]
    lines += [f"Stars in stars.bin: {s['stars_in_star_file']:,}"]
    lines += ["Dropped / changed rows (details in out/changes.csv):"]
    lines += [f"  {n:>7,}  {k}" for k, n in s["changes_by_reason"].items()]
    if s["notes"]:
        lines += ["Notes:"] + [f"  - {n}" for n in s["notes"]]
    return "\n".join(lines)
