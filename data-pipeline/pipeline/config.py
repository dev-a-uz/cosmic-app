"""Every URL, table name, threshold and path the pipeline uses, in one place."""

import os
from dataclasses import dataclass, field
from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent.parent

# --- Sources -----------------------------------------------------------------------------------

# HYG v4.4 (July 2026), CC BY-SA 4.0. Stored with Git LFS on Codeberg, so we use the "media" URL.
HYG_VERSION = "v4.4"
HYG_URL = "https://codeberg.org/astronexus/hyg/media/branch/main/data/hyg/CURRENT/hyg_v44.csv.gz"

# Hipparcos, the New Reduction (van Leeuwen 2007): HEASARC table hipnewcat (= VizieR I/311).
HIPPARCOS_TAP_URL = "https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync"

# NASA Exoplanet Archive, Planetary Systems Composite Parameters table, via TAP.
EXOPLANET_TAP_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync"

# --- Distance rules (spec section 5, plus the RUWE cut you approved on 2026-11-29) -------------

MIN_PARALLAX_OVER_ERROR = 5.0  # trust 1/p only above this signal-to-noise
MAX_RUWE = 1.4  # Gaia astrometric quality; above this the solution is likely disturbed

# HYG marks "no usable parallax" with a distance of 100000 pc or more.
HYG_UNKNOWN_DISTANCE_PC = 100_000.0


@dataclass(frozen=True)
class Settings:
    raw_dir: Path = PIPELINE_DIR / "raw"
    out_dir: Path = PIPELINE_DIR / "out"
    curated_dir: Path = PIPELINE_DIR / "curated"
    # Gaia archive schema, e.g. "gaiadr4" (ADR 0002). Table names are built from it.
    gaia_release: str = field(default_factory=lambda: os.environ.get("GAIA_RELEASE", "gaiadr4"))

    @property
    def database_path(self) -> Path:
        return self.out_dir / "astro.sqlite"

    @property
    def gaia_source_id_label(self) -> str:
        """How the ID is written as an alias, e.g. 'Gaia DR4 123456'."""
        return "Gaia " + self.gaia_release.removeprefix("gaia").upper()

    @property
    def gaia_distance_source(self) -> str:
        """Value of distance_source for Gaia distances, e.g. 'gaia_dr4'."""
        return "gaia_" + self.gaia_release.removeprefix("gaia")
