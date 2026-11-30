# Curated tables

Small, hand-checked tables for values that no bulk catalogue provides. **Every row must cite where
its numbers come from.** Never add a value you can't cite: leave the cell empty, and it becomes
"unknown" in the app.

## `solar_system.csv`

Planets, the Moon and Pluto, from the
[NASA NSSDCA Planetary Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/)
(curator D. R. Williams, page last updated 13 November 2026). Numbers are copied exactly as printed
there, in the page's own units:

- `mass_1e24_kg`: mass in 10²⁴ kg. The pipeline converts it to Earth masses by dividing by Earth's
  value in this same table (5.97), so Earth is exactly 1.
- `diameter_km`: equatorial diameter. The pipeline halves it and divides by Earth's to get Earth
  radii.
- `mean_temperature_c`: the fact sheet's "mean temperature". For the giant planets the sheet defines
  it at the 1-bar pressure level, since they have no solid surface. Converted to kelvin (+273.15).

The Sun's values are not in this file. They come from the IAU 2015 nominal solar values (IAU
Resolution B3) through `astropy.constants`: by definition the Sun has 1 solar mass and 1 solar
radius, and its nominal effective temperature is 5772 K.

## `famous_stars.csv`

Radius, mass and temperature from published papers, for well-known stars that Gaia can't measure
because they're too bright. **One row per value**, each with its own error and citation. Only
values I could check against the paper or a source quoting it (29 Nov 2026) are included; anything
uncertain is left out and shows as "unknown" (for example Rigel's mass and Proxima's radius).

| column | meaning |
|---|---|
| `id` | our object id, e.g. `star:hip:27989` (Betelgeuse) |
| `name` | for humans reading the file |
| `field` | `radius_solar`, `mass_solar` or `temperature_k` |
| `value`, `err_plus`, `err_minus` | the value and its error bars, in the field's unit |
| `reference` | short citation, e.g. `Joyce et al. 2020, ApJ 902, 63` |
| `reference_url` | DOI, ADS or arXiv link (shown in the app next to the value) |

Notes on specific rows:
- Betelgeuse's mass is reported as a range (16.5–19 M☉); we store its middle, 17.75 ± 1.25.
- Betelgeuse's radius is model-derived with asymmetric errors (764 +116/−62 R☉).
- Two values come from a source quoting the original paper (marked "as cited in…").

The pipeline never lets these override a value measured by Gaia: they only fill gaps, and every
use is logged in `changes.csv`.

## `localized_names.csv`

Russian and Uzbek (Latin) names, one row per object, matched by its English name (`english`).
Several names per language are separated by `|`.

- **Every** name becomes a search alias ("Полярная", "Temirqoziq").
- The **first** name in each column is the one the app shows when that language is chosen
  (`out/names-localized.json`); the official name then appears under it.
- Objects not listed here keep their official name in every language. To translate another star,
  add a row; please check the spelling against a Russian/Uzbek astronomy source first.
