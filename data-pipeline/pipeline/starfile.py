"""The compact binary star file the 3D map loads directly (no API call for 120k rows).

Layout (little-endian), described in docs/star-file-format.md:

    header   16 bytes   magic "CSTR", version u32, count u32, reserved u32 (0)
    xyz      count × 3 × float32     positions in parsecs, ICRS axes, Sun at origin
    app_mag  count × float32         apparent V magnitude (NaN = unknown)
    abs_mag  count × float32         absolute V magnitude (NaN = unknown)
    bv       count × float32         B–V colour index (NaN = unknown)
    flags    count × uint8           bit 0: hosts exoplanets, bit 1: low-confidence distance,
                                     bit 2: has a proper name, bit 3: is the Sun
    padding  0–3 bytes, so the file length is a multiple of 4

One array per field ("structure of arrays") because WebGL wants each attribute as one contiguous
typed array: `new Float32Array(buffer, 16, count * 3)` is the position buffer, with no copying.

Stars are sorted brightest first, so the map can draw the first N stars while the rest load.
A matching `stars-ids.json` lists each star's object id in the same order.
`stars-labels.json` lists [index, name] for stars with a proper name (and the Sun).
`names-localized.json` lists the reviewed Russian/Uzbek display names (see write_localized_names).
"""

import json
import struct
from pathlib import Path

import numpy as np
import pandas as pd

MAGIC = b"CSTR"
VERSION = 1
FLAG_EXOPLANET_HOST = 1 << 0
FLAG_LOW_CONFIDENCE = 1 << 1
FLAG_PROPER_NAME = 1 << 2
FLAG_SUN = 1 << 3


def select_map_stars(objects: pd.DataFrame) -> pd.DataFrame:
    """Stars that can be placed in 3D (known x/y/z), brightest first; unknown magnitude last."""
    stars = objects[(objects["kind"] == "star") & objects["x_pc"].notna()].copy()
    return stars.sort_values("apparent_mag", na_position="last", kind="stable")


def write_star_file(
    stars: pd.DataFrame, exo_host_ids: set[str], proper_named: set[str], out_dir: Path
) -> int:
    count = len(stars)
    xyz = stars[["x_pc", "y_pc", "z_pc"]].to_numpy(dtype="<f4")
    flags = np.zeros(count, dtype=np.uint8)
    ids = stars["id"].to_numpy()
    flags[np.isin(ids, list(exo_host_ids))] |= FLAG_EXOPLANET_HOST
    flags[
        stars["distance_low_confidence"].fillna(False).to_numpy(dtype=bool)
    ] |= FLAG_LOW_CONFIDENCE
    flags[np.isin(ids, list(proper_named))] |= FLAG_PROPER_NAME
    flags[ids == "star:sol"] |= FLAG_SUN

    out_dir.mkdir(parents=True, exist_ok=True)
    with (out_dir / "stars.bin").open("wb") as f:
        f.write(MAGIC + struct.pack("<III", VERSION, count, 0))
        f.write(xyz.tobytes())
        for column in ["apparent_mag", "absolute_mag", "color_bv"]:
            f.write(stars[column].to_numpy(dtype="<f4").tobytes())
        f.write(flags.tobytes())
        f.write(b"\0" * (-count % 4))
    (out_dir / "stars-ids.json").write_text(json.dumps(ids.tolist()))
    # Small file the map loads first: [index, display name] for every star with a proper name
    # (and the Sun), so it can label stars without downloading all 120,000 ids.
    named = np.flatnonzero(flags & (FLAG_PROPER_NAME | FLAG_SUN))
    labels = [[int(i), str(stars["name"].iat[i])] for i in named]
    (out_dir / "stars-labels.json").write_text(json.dumps(labels, ensure_ascii=False))
    return count


def write_localized_names(
    names: dict[str, dict[str, str]], stars: pd.DataFrame, out_dir: Path
) -> int:
    """names-localized.json: [{"id", "ru", "uz", "index"}] for objects with reviewed names.

    `index` (position in stars.bin) is there for stars on the map, so map labels can be translated
    without loading the 2 MB id list; planets and the Moon have no index.
    """
    index_of = {object_id: i for i, object_id in enumerate(stars["id"])}
    rows = []
    for object_id, by_lang in sorted(names.items()):
        row: dict[str, object] = {"id": object_id, **by_lang}
        if object_id in index_of:
            row["index"] = index_of[object_id]
        rows.append(row)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "names-localized.json").write_text(json.dumps(rows, ensure_ascii=False))
    return len(rows)


def read_star_file(path: Path) -> dict[str, np.ndarray]:
    """Reader used by tests (and as a reference for the TypeScript loader in Stage 4)."""
    data = path.read_bytes()
    if data[:4] != MAGIC:
        raise ValueError("not a Cosmic App star file")
    version, count, _ = struct.unpack_from("<III", data, 4)
    if version != VERSION:
        raise ValueError(f"unsupported star file version {version}")
    offset = 16
    xyz = np.frombuffer(data, "<f4", count * 3, offset).reshape(count, 3)
    offset += count * 12
    arrays = {"xyz": xyz}
    for name in ["apparent_mag", "absolute_mag", "color_bv"]:
        arrays[name] = np.frombuffer(data, "<f4", count, offset)
        offset += count * 4
    arrays["flags"] = np.frombuffer(data, np.uint8, count, offset)
    return arrays
