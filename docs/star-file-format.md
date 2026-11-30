# `stars.bin`: the star file for the 3D map

Written by `data-pipeline/pipeline/starfile.py`, read by the frontend in Stage 4. Version 1.

## Why a binary file

The map draws ~120,000 stars. As JSON that would be ~15 MB to download and slow to parse. As raw
32-bit floats it's about 3 MB, and the browser can hand the bytes straight to the GPU without
parsing anything. The file is static, so it's served from the CDN next to the app, with no API call.

## Layout

All numbers little-endian. `N` = number of stars.

| Offset | Size | Type | Content |
|---|---|---|---|
| 0 | 4 | bytes | magic `CSTR` |
| 4 | 4 | uint32 | version (1) |
| 8 | 4 | uint32 | `N` |
| 12 | 4 | uint32 | reserved (0) |
| 16 | 12·N | float32 × 3 | x, y, z in parsecs (heliocentric, ICRS axes) |
| 16 + 12N | 4·N | float32 | apparent V magnitude (from Earth) |
| 16 + 16N | 4·N | float32 | absolute V magnitude |
| 16 + 20N | 4·N | float32 | B–V colour index |
| 16 + 24N | N | uint8 | flags |
| 16 + 25N | 0–3 | — | zero padding to a multiple of 4 bytes |

`NaN` means unknown (for example, a star with no colour measurement).

Flags: bit 0 = hosts known exoplanets · bit 1 = low-confidence distance · bit 2 = has a proper
name · bit 3 = the Sun.

## Design choices

- **One array per field** (structure of arrays), not one record per star. In WebGL each attribute
  is its own buffer, so `new Float32Array(buffer, 16, N * 3)` *is* the position buffer, with no
  copying. Every float array starts at a multiple of 4 bytes, which typed arrays require.
- **Brightest first.** Stars are sorted by apparent magnitude, so the map can draw the first few
  thousand (the stars you can see with your eyes) while the rest stream in.
- **Both magnitudes stored.** Apparent magnitude is right for the view from Earth. Absolute
  magnitude lets the shader recompute brightness from anywhere ("sky from another star", spec
  review B6). Storing both keeps that decision open.
- **float32 precision** is about 7 significant digits: a position at 1,000 pc is good to about
  0.0001 pc (20 AU), far finer than any distance error in the catalogue.
- **IDs are separate** (`stars-ids.json`, same order), because the map only needs them when you click
  a star.
- **Stars with unknown distance are left out** (they can't be placed in 3D). They're still in the
  database and searchable. The pipeline logs each one in `changes.csv`.

## Names in the interface language: `names-localized.json`

A small companion file (~4 KB) with the reviewed Russian and Uzbek names from
`data-pipeline/curated/localized_names.csv`:

```json
[{"id": "star:hip:27989", "ru": "Бетельгейзе", "uz": "Betelgeyze", "index": 9}, ...]
```

- The first name in each language column of the CSV is the one shown; the others stay search
  aliases only.
- `index` is the star's position in `stars.bin`, so map labels can be translated without loading
  `stars-ids.json`. Planets, the Moon and Pluto have no index (they aren't in the star file).
- Objects not in the CSV aren't in this file and keep their official name in every language. We
  don't transliterate names automatically: many accepted Russian forms differ from a letter-by-letter
  spelling.
- The file is optional: if it's missing (a data release built before it existed), the app shows
  official names.
