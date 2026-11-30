"""Hipparcos, the New Reduction (van Leeuwen 2007, A&A 474, 653): 117,955 stars.

Why we need it: HYG gives distances but no errors. This catalogue gives each HIP star's parallax
and its error, so stars that Gaia can't measure (the brightest ones, like Sirius and Alpha
Centauri) still get an honest uncertainty. Added on 2026-11-29 (spec review item A3).

Where from: NASA HEASARC's copy of the catalogue (`hipnewcat`), via its TAP service. It's the same
catalogue that CDS VizieR serves as I/311. On 2026-11-29 VizieR's endpoints were failing (404s,
timeouts), so HEASARC is the primary source. HEASARC only answers in VOTable (astronomy's XML
table format), which astropy reads directly.
"""

import io

import pandas as pd
import requests

from pipeline.config import HIPPARCOS_TAP_URL

QUERY = "SELECT hip_number, parallax, parallax_error FROM hipnewcat WHERE {where}"
EXPECTED_ROWS = 117_955  # entries in the catalogue

# HEASARC silently stops at 100,000 rows per reply, so we ask for the catalogue in two halves
# (HIP numbers run from 1 to 120,416) and check that nothing is missing.
PAGES = ["hip_number < 60000", "hip_number >= 60000"]


def _query(where: str) -> pd.DataFrame:
    from astropy.io.votable import parse_single_table

    response = requests.get(
        HIPPARCOS_TAP_URL,
        params={"REQUEST": "doQuery", "LANG": "ADQL", "QUERY": QUERY.format(where=where)},
        timeout=300,
    )
    response.raise_for_status()
    return parse_single_table(io.BytesIO(response.content)).to_table().to_pandas()


def fetch_hipparcos() -> pd.DataFrame:
    table = pd.concat([_query(where) for where in PAGES], ignore_index=True)
    if len(table) != EXPECTED_ROWS:
        raise RuntimeError(f"Hipparcos: got {len(table)} rows, expected {EXPECTED_ROWS}")
    return normalise_hipparcos(table)


def normalise_hipparcos(table: pd.DataFrame) -> pd.DataFrame:
    """HEASARC column names → ours. Units: milliarcseconds."""
    return pd.DataFrame(
        {
            "hip": pd.to_numeric(table["hip_number"]).astype("Int64"),
            "hip_plx_mas": table["parallax"].astype(float),
            "hip_plx_err_mas": table["parallax_error"].astype(float),
        }
    )
