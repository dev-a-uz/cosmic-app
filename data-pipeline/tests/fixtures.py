"""Tiny, hand-made stand-ins for each source, shaped exactly like the real files.

Values for real stars are rounded versions of the real catalogue values, used only to exercise the
code paths. The tests check our logic, not astronomy.
"""

import numpy as np
import pandas as pd

HYG_COLUMNS = ["id", "hip", "hd", "hr", "gl", "bf", "proper", "ra", "dec", "dist", "pmra", "pmdec", "rv", "mag", "absmag", "spect", "ci", "x", "y", "z", "vx", "vy", "vz", "rarad", "decrad", "pmrarad", "pmdecrad", "bayer", "flam", "con", "comp", "comp_primary", "base", "lum", "var", "var_min", "var_max"]  # fmt: skip


def _hyg_row(**values) -> dict:
    row = dict.fromkeys(HYG_COLUMNS, np.nan)
    row.update(values)
    # HYG's x/y/z come from its own RA (hours), Dec and distance.
    if pd.notna(row["dist"]) and row["dist"] < 100000 and pd.notna(row["ra"]):
        ra, dec, d = np.radians(row["ra"] * 15), np.radians(row["dec"]), row["dist"]
        row["x"], row["y"], row["z"] = (
            d * np.cos(dec) * np.cos(ra),
            d * np.cos(dec) * np.sin(ra),
            d * np.sin(dec),
        )
    return row


def hyg_raw() -> pd.DataFrame:
    rows = [
        _hyg_row(
            id=0,
            proper="Sol",
            ra=0.0,
            dec=0.0,
            dist=0.0,
            mag=-26.7,
            absmag=4.85,
            spect="G2V",
            ci=0.656,
        ),
        # Sirius: bright, Gaia has nothing good; Hipparcos does.
        _hyg_row(
            id=32263,
            hip=32349,
            hd=48915,
            hr=2491,
            gl="Gl 244A",
            bf="9Alp CMa",
            proper="Sirius",
            ra=6.7525,
            dec=-16.7161,
            dist=2.637,
            mag=-1.44,
            absmag=1.45,
            spect="A0m...",
            ci=0.009,
            con="CMa",
        ),
        # A star with a good Gaia parallax.
        _hyg_row(id=10, hip=1000, ra=1.0, dec=10.0, dist=50.0, mag=7.0, ci=0.6, spect="G5V"),
        # Gaia parallax precise but RUWE too high → must fall back to Hipparcos.
        _hyg_row(id=11, hip=1001, ra=2.0, dec=20.0, dist=40.0, mag=6.5, ci=1.1),
        # No usable parallax anywhere: HYG placeholder distance.
        _hyg_row(id=12, hip=1002, ra=3.0, dec=-30.0, dist=100000.0, mag=11.0),
        # Only HYG's distance (no Hipparcos entry); no HIP number → HD id.
        _hyg_row(id=13, hd=777, ra=4.0, dec=5.0, dist=120.0, mag=8.0),
        # No catalogue number at all → unstable HYG id, logged.
        _hyg_row(id=14, ra=5.0, dec=6.0, dist=80.0, mag=9.5),
    ]
    frame = pd.DataFrame(rows, columns=HYG_COLUMNS)
    for column in ["id", "hip", "hd", "hr"]:
        frame[column] = frame[column].astype("Int64")
    return frame


def hipparcos() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "hip": pd.array([32349, 1000, 1001, 1002], dtype="Int64"),
            "hip_plx_mas": [379.21, 20.1, 25.0, -0.5],
            "hip_plx_err_mas": [1.58, 1.0, 0.8, 1.2],
        }
    )


def gaia() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "hip": pd.array([1000, 1001], dtype="Int64"),
            "gaia_source_id": pd.array([111, 222], dtype="Int64"),
            "gaia_plx_mas": [20.0, 24.9],
            "gaia_plx_err_mas": [0.02, 0.03],
            "gaia_ruwe": [1.01, 2.7],
            "gaia_g_mag": [6.8, 6.3],
            "gaia_teff_gspphot": [5600.0, np.nan],
            "gaia_radius_gspphot": [0.95, np.nan],
            "gaia_radius_flame": [np.nan, np.nan],
            "gaia_mass_flame": [0.98, np.nan],
        }
    )


def exoplanets() -> pd.DataFrame:
    rows = [
        # Host in HYG by HIP number; measured mass.
        dict(
            pl_name="Test-1 b",
            hostname="Test-1",
            hip_name="HIP 1000",
            hd_name=None,
            ra=15.0,
            dec=10.0,
            sy_dist=50.0,
            sy_disterr1=0.1,
            sy_disterr2=-0.1,
            pl_bmasse=300.0,
            pl_bmassprov="Mass",
            pl_rade=11.0,
            pl_eqt=1200.0,
            disc_year=2001,
            discoverymethod="Transit",
        ),
        # Same host, minimum mass.
        dict(
            pl_name="Test-1 c",
            hostname="Test-1",
            hip_name="HIP 1000",
            hd_name=None,
            ra=15.0,
            dec=10.0,
            sy_dist=50.0,
            sy_disterr1=0.1,
            sy_disterr2=-0.1,
            pl_bmasse=20.0,
            pl_bmassprov="Msini",
        ),
        # Host matched by HD number.
        dict(
            pl_name="HD 777 b",
            hostname="HD 777",
            hip_name=None,
            hd_name="HD 777",
            ra=60.0,
            dec=5.0,
            sy_dist=118.0,
            sy_disterr1=2.0,
            sy_disterr2=-3.0,
            pl_bmasse=5.0,
            pl_bmassprov="M-R relationship",
            pl_rade=2.0,
            pl_rade_reflink="<a href=x>Calculated Value</a>",
        ),
        # Faint host not in HYG → a new star is created.
        dict(
            pl_name="Kepler-9999 b",
            hostname="Kepler-9999",
            hip_name=None,
            hd_name=None,
            ra=290.0,
            dec=44.0,
            sy_dist=600.0,
            sy_disterr1=200.0,
            sy_disterr2=-150.0,
            pl_bmasse=None,
            pl_bmassprov=None,
            st_teff=5500.0,
            st_rad=1.1,
            st_mass=1.0,
        ),
    ]
    from pipeline.sources.exoplanets import COLUMNS

    return pd.DataFrame(rows).reindex(columns=COLUMNS)
