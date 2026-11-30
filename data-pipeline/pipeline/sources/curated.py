"""Hand-checked tables in curated/ (see curated/README.md for where every number comes from)."""

from pathlib import Path

import numpy as np
import pandas as pd

from pipeline.changelog import ChangeLog
from pipeline.sources.hyg import SUN_ID

# IAU 2015 Resolution B3, "nominal solar values". The Sun is 1 solar mass and 1 solar radius by
# definition; 5772 K is the nominal effective temperature.
IAU_2015_B3 = "IAU 2015 Resolution B3 (nominal solar values)"
SUN_TEFF_K = 5772.0


def load_solar_system(curated_dir: Path) -> pd.DataFrame:
    """Planets, the Moon and Pluto in our object format.

    Their positions change daily, so none are stored here: the API gets them from JPL Horizons
    for the requested date (Stage 3).
    """
    table = pd.read_csv(curated_dir / "solar_system.csv")
    earth = table.loc[table["id"] == "planet:sol:earth"].iloc[0]
    return pd.DataFrame(
        {
            "id": table["id"],
            "kind": table["kind"],
            "name": table["name"],
            "aliases": [[n] for n in table["name"]],
            "host_id": table["host_id"],
            # Ratios to Earth's value in the same table, so Earth comes out as exactly 1.
            "mass_value": table["mass_1e24_kg"] / earth["mass_1e24_kg"],
            "mass_unit": "earth_mass",
            "radius_value": table["diameter_km"] / earth["diameter_km"],
            "radius_unit": "earth_radius",
            "temperature_k": table["mean_temperature_c"] + 273.15,
            "sources": [
                {"mass": s, "radius": s, "temperature_k": s, "position": "jpl_horizons (per date)"}
                for s in table["source"]
            ],
            "extra": [
                {
                    "temperature_kind": "mean (at 1 bar for giant planets)",
                    "mass_kg": m * 1e24,
                    "diameter_km": d,
                }
                for m, d in zip(table["mass_1e24_kg"], table["diameter_km"], strict=True)
            ],
        }
    )


def apply_sun_values(stars: pd.DataFrame) -> pd.DataFrame:
    out = stars.copy()
    sun = out["id"] == SUN_ID
    out.loc[sun, ["mass_value", "radius_value", "temperature_k"]] = [1.0, 1.0, SUN_TEFF_K]
    out.loc[sun, ["mass_unit", "radius_unit"]] = ["solar_mass", "solar_radius"]
    return out


# famous_stars.csv `field` → (our column, unit column, unit, source/extra key)
FAMOUS_FIELDS = {
    "radius_solar": ("radius_value", "radius_unit", "solar_radius", "radius"),
    "mass_solar": ("mass_value", "mass_unit", "solar_mass", "mass"),
    "temperature_k": ("temperature_k", None, None, "temperature"),
}


def apply_famous_stars(stars: pd.DataFrame, curated_dir: Path, log: ChangeLog) -> pd.DataFrame:
    """Literature values for bright stars (one row per value, each with its own citation).

    They only fill gaps: a value measured by Gaia is never overwritten. Errors go into `extra`
    as `<field>_err_plus` / `<field>_err_minus`, where the API reads them.
    """
    table = pd.read_csv(curated_dir / "famous_stars.csv")
    out = stars.copy()
    index = {object_id: i for i, object_id in enumerate(out["id"])}
    for _, row in table.iterrows():
        i = index.get(row["id"])
        if i is None:
            log.add("curated", "skipped", row["id"], "famous_stars.csv id not in catalogue")
            continue
        if row["field"] not in FAMOUS_FIELDS:
            raise ValueError(f"famous_stars.csv: unknown field {row['field']!r}")
        target, unit_col, unit, key = FAMOUS_FIELDS[row["field"]]
        if not np.isnan(out.at[i, target]):
            log.add(
                "curated",
                "skipped",
                row["id"],
                f"{key} already measured; literature value not used",
            )
            continue
        out.at[i, target] = float(row["value"])
        if unit_col:
            out.at[i, unit_col] = unit
        source_key = "temperature_k" if key == "temperature" else key
        out.at[i, "sources"] = {
            **out.at[i, "sources"],
            source_key: f"literature: {row['reference']}",
        }
        extra = dict(out.at[i, "extra"])
        if pd.notna(row["err_plus"]):
            extra[f"{key}_err_plus"] = float(row["err_plus"])
        if pd.notna(row["err_minus"]):
            extra[f"{key}_err_minus"] = float(row["err_minus"])
        extra[f"{key}_reference_url"] = row["reference_url"]
        out.at[i, "extra"] = extra
        log.add("curated", "changed", row["id"], f"{key} from literature", row["reference"])
    return out


LANGS = ("ru", "uz")
APOSTROPHES = str.maketrans({c: "'" for c in "ʻʼ‘’"})


def _localized_rows(objects: pd.DataFrame, curated_dir: Path, log: ChangeLog | None):
    """(object position, {"ru": [...], "uz": [...]}) for each row of localized_names.csv.

    Each row is matched to an object by its English name (an existing alias), never by a number
    typed by hand. Several names per language are separated by "|"; the first is the display name.
    """
    table = pd.read_csv(curated_dir / "localized_names.csv", keep_default_na=False)
    by_alias: dict[str, int] = {}
    for i, aliases in enumerate(objects["aliases"]):
        for alias in aliases:
            by_alias.setdefault(alias.lower(), i)
    for _, row in table.iterrows():
        i = by_alias.get(row["english"].lower())
        if i is None:
            if log is not None:
                log.add(
                    "curated",
                    "skipped",
                    row["english"],
                    "localized name: no object with this English name",
                )
            continue
        yield i, {lang: [n.strip() for n in row[lang].split("|") if n.strip()] for lang in LANGS}


def apply_localized_names(objects: pd.DataFrame, curated_dir: Path, log: ChangeLog) -> pd.DataFrame:
    """Russian and Uzbek names as extra searchable aliases (curated/localized_names.csv).

    Russian names that contain "ё" also get an "е" spelling, because people often type it that way.
    """
    out = objects.copy()
    aliases_col = list(out["aliases"])
    for i, by_lang in _localized_rows(objects, curated_dir, log):
        names = [n for lang in LANGS for n in by_lang[lang]]
        names += [n.replace("ё", "е").replace("Ё", "Е") for n in names if "ё" in n.lower()]
        # Uzbek oʻ, gʻ and ʼ are often typed as a plain apostrophe: add that spelling too.
        names += [n.translate(APOSTROPHES) for n in names if any(c in n for c in "ʻʼ‘’")]
        aliases_col[i] = list(dict.fromkeys([*aliases_col[i], *names]))
    out["aliases"] = aliases_col
    return out


def localized_display_names(objects: pd.DataFrame, curated_dir: Path) -> dict[str, dict[str, str]]:
    """{object id: {"ru": name, "uz": name}}: the name the app shows in each language.

    Only reviewed names from the table; every other object keeps its official name.
    """
    names: dict[str, dict[str, str]] = {}
    for i, by_lang in _localized_rows(objects, curated_dir, None):
        shown = {lang: by_lang[lang][0] for lang in LANGS if by_lang[lang]}
        if shown:
            names[str(objects["id"].iat[i])] = shown
    return names
