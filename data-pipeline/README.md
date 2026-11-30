# Data pipeline

One command rebuilds all the app's data:

```bash
make data          # downloads what isn't cached in raw/, then builds out/
make data-fresh    # re-downloads every source first
make data-offline  # uses only raw/, no network
```

Outputs in `out/` (none of them committed):

| File | What |
|---|---|
| `astro.sqlite` | every object, its aliases, an FTS5 name index, the API cache table |
| `stars.bin`, `stars-ids.json` | compact star file for the 3D map ([format](../docs/star-file-format.md)) |
| `changes.csv` | every row that was dropped or changed, and why |
| `summary.json` | the summary printed at the end |

## Steps

| # | Step | Code | Source |
|---|---|---|---|
| 1 | HYG: clean, IDs, names | `sources/hyg.py` | HYG v4.4 (Codeberg) |
| 2 | Parallax errors | `sources/hipparcos.py` | Hipparcos 2007 via NASA HEASARC (`hipnewcat`) |
| 3 | Better parallaxes | `sources/gaia.py` | ESA Gaia archive, `GAIA_RELEASE` (default `gaiadr4`) |
| 4 | One distance per star | `distances.py` | rule in [ADR 0003](../docs/decisions/0003-distance-selection-rule.md) |
| 5 | Exoplanets + hosts | `sources/exoplanets.py` | NASA Exoplanet Archive `pscomppars` |
| 6 | Sun, planets, Moon, Pluto | `sources/curated.py` | `curated/` ([sources](curated/README.md)) |
| 7 | Write outputs | `catalog.py`, `database.py`, `starfile.py` | — |

Every raw download is cached in `raw/` with a `.meta.json` saying where and when it came from.
If Gaia is unreachable or the release isn't published, the build continues without it and the
summary says so.

## Last full build (2026-11-29)

```
Input rows:   HYG v4.4 119,614 · Hipparcos 2007 117,955 · Gaia 0 (archive down for maintenance)
              · Exoplanet Archive 6,473
Objects:      123,610 stars · 6,473 exoplanets · 8 planets · 1 moon · 1 dwarf planet
Distances:    Hipparcos 113,938 · Exoplanet Archive 3,969 · HYG 1,652 · unknown 4,050
              · 55,647 low-confidence
Exoplanet masses: 3,035 calculated (model) · 2,513 measured · 894 minimum (M·sin i) · 31 unknown
stars.bin:    119,560 stars (2.99 MB)
```

## Tests

`pytest` runs entirely offline on small fixtures (`tests/fixtures.py`) and covers each distance-rule
branch, ID generation, null handling, exoplanet labelling, the database and the star file.
