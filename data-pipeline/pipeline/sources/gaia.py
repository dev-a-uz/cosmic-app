"""Gaia (release from settings, DR4 by default — see ADR 0002): parallaxes for HYG stars.

Cross-match: Gaia's own `hipparcos2_best_neighbour` table pairs each Hipparcos star with its best
Gaia counterpart. That's exact and avoids the classic cone-search mistake of picking the wrong star
in a double. Stars without a HIP number aren't cross-matched yet (they're logged).

DR4 is released on 2 Dec 2026. Its table and column names are NOT assumed: before querying, we
read the archive's own schema (TAP_SCHEMA) and fail loudly if something is missing. If the release
isn't online, the pipeline carries on without Gaia and says so in the summary.
"""

import contextlib
import io

import pandas as pd

# Tables we expect inside the release's schema, and the columns we need from each.
REQUIRED = {
    "hipparcos2_best_neighbour": ["source_id", "original_ext_source_id"],
    "gaia_source": ["source_id", "parallax", "parallax_error", "ruwe", "phot_g_mean_mag"],
}
# Nice to have: physical parameters. Used only if the columns exist in this release.
OPTIONAL_AP = {
    "astrophysical_parameters": ["teff_gspphot", "radius_gspphot", "radius_flame", "mass_flame"],
}


class GaiaUnavailable(RuntimeError):
    """The archive is unreachable, or the requested release isn't published yet."""


def _run(query: str, *, asynchronous: bool = False) -> pd.DataFrame:
    # astroquery prints the raw server reply when something goes wrong (e.g. a whole HTML
    # maintenance page), on stdout or stderr, and may already do so while being imported (it
    # fetches server notices). We report errors ourselves, so keep all of that out of the build
    # log, and look in it for the maintenance notice (the exception itself only says "syntax
    # error": it tried to read the HTML page as XML).
    captured = io.StringIO()
    with contextlib.redirect_stdout(captured), contextlib.redirect_stderr(captured):
        try:
            from astroquery.gaia import Gaia  # imported lazily: tests never touch the network

            job = Gaia.launch_job_async(query) if asynchronous else Gaia.launch_job(query)
            return job.get_results().to_pandas()
        except Exception as error:
            if "maintenance" in captured.getvalue().lower():
                raise GaiaUnavailable("Gaia archive is down for maintenance") from error
            raise


def available_columns(release: str) -> dict[str, set[str]]:
    """{table: {columns}} for every table in the release's schema."""
    try:
        rows = _run(
            "SELECT table_name, column_name FROM tap_schema.columns "
            f"WHERE table_name LIKE '{release}.%'"
        )
    except GaiaUnavailable:
        raise
    except Exception as error:  # network errors come in many types; all mean "not available"
        raise GaiaUnavailable(f"Gaia archive unreachable: {error}") from error
    if rows.empty:
        raise GaiaUnavailable(f"Gaia schema '{release}' is not published (yet)")
    columns: dict[str, set[str]] = {}
    for table, column in zip(rows["table_name"], rows["column_name"], strict=True):
        columns.setdefault(str(table).split(".", 1)[1], set()).add(str(column))
    return columns


def build_query(release: str, columns: dict[str, set[str]]) -> tuple[str, list[str]]:
    """The ADQL query, plus the list of optional AP columns it includes."""
    for table, needed in REQUIRED.items():
        missing = set(needed) - columns.get(table, set())
        if missing:
            raise GaiaUnavailable(f"{release}.{table} lacks columns {sorted(missing)}")

    ap_table, ap_wanted = next(iter(OPTIONAL_AP.items()))
    ap_columns = [c for c in ap_wanted if c in columns.get(ap_table, set())]
    ap_select = "".join(f", ap.{c}" for c in ap_columns)
    ap_join = (
        f" LEFT JOIN {release}.{ap_table} AS ap ON ap.source_id = g.source_id" if ap_columns else ""
    )
    query = (
        "SELECT h.original_ext_source_id AS hip, g.source_id, g.parallax, g.parallax_error, "
        f"g.ruwe, g.phot_g_mean_mag{ap_select} "
        f"FROM {release}.hipparcos2_best_neighbour AS h "
        f"JOIN {release}.gaia_source AS g ON g.source_id = h.source_id{ap_join}"
    )
    return query, ap_columns


def fetch_gaia(release: str) -> pd.DataFrame:
    query, _ = build_query(release, available_columns(release))
    return normalise_gaia(_run(query, asynchronous=True))


def normalise_gaia(table: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(
        {
            "hip": pd.to_numeric(table["hip"], errors="coerce").astype("Int64"),
            "gaia_source_id": table["source_id"].astype("Int64"),
            "gaia_plx_mas": table["parallax"].astype(float),
            "gaia_plx_err_mas": table["parallax_error"].astype(float),
            "gaia_ruwe": table["ruwe"].astype(float),
            "gaia_g_mag": table["phot_g_mean_mag"].astype(float),
        }
    )
    for column in ["teff_gspphot", "radius_gspphot", "radius_flame", "mass_flame"]:
        out[f"gaia_{column}"] = table[column].astype(float) if column in table else float("nan")
    return out
