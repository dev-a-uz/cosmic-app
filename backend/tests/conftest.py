"""A tiny astro.sqlite built from the real schema, plus offline fakes for Horizons and SIMBAD.

Star values are the real catalogue values from our 2026-11-29 build (Hipparcos 2007 parallaxes,
van Leeuwen 2007, via HEASARC), so the API tests check real numbers without the 120 MB database.
"""

import json
import sqlite3
from contextlib import contextmanager
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.astro.coordinates import parallax_to_distance_pc, spherical_to_cartesian
from app.data import schema_sql
from app.data.repository import SqliteRepository
from app.main import create_app
from app.services.horizons import BODIES

FIXTURES = Path(__file__).parent / "fixtures"
HORIZONS_DAY = date(2026, 12, 1)

# (id, name, aliases, ra, dec, parallax, err, apparent_mag)
STARS = [
    ("star:hip:70890", "Proxima Centauri", ["Proxima Centauri", "HIP 70890", "Gl 551"], 217.439775, -62.679485, 771.64, 2.60, 11.01),
    ("star:hip:71683", "Rigil Kentaurus", ["Rigil Kentaurus", "Alp1 Cen", "HIP 71683", "HD 128620"], 219.911475, -60.833976, 754.81, 4.11, -0.01),
    ("star:hip:32349", "Sirius", ["Sirius", "9Alp CMa", "HIP 32349", "HD 48915"], 101.287215, -16.716116, 379.21, 1.58, -1.44),
    ("star:hip:27989", "Betelgeuse", ["Betelgeuse", "58Alp Ori", "HIP 27989", "HD 39801", "Бетельгейзе", "Betelgeyze"], 88.792935, 7.407063, 6.55, 0.83, 0.45),
    ("star:hip:24436", "Rigel", ["Rigel", "19Bet Ori", "HIP 24436", "HD 34085"], 78.63447, -8.20164, 3.78, 0.34, 0.18),
]  # fmt: skip


def _insert(db: sqlite3.Connection, row: dict, aliases: list[str]) -> None:
    row = {"extra": "{}", "sources": "{}", **row}
    cols = ", ".join(row)
    db.execute(
        f"INSERT INTO objects ({cols}) VALUES ({', '.join('?' for _ in row)})", list(row.values())
    )
    for alias in aliases:
        db.execute("INSERT INTO aliases VALUES (?, ?)", (row["id"], alias))
        db.execute("INSERT INTO name_search VALUES (?, ?)", (row["id"], alias))
        db.execute("INSERT INTO name_trigram VALUES (?, ?)", (row["id"], alias))


def build_fixture_db(path: Path) -> Path:
    db = sqlite3.connect(path)
    db.executescript(schema_sql())
    _insert(db, {"id": "star:sol", "kind": "star", "name": "Sun", "distance_pc": 0.0, "x_pc": 0.0, "y_pc": 0.0, "z_pc": 0.0,
                 "mass_value": 1.0, "mass_unit": "solar_mass", "radius_value": 1.0, "radius_unit": "solar_radius",
                 "temperature_k": 5772.0, "apparent_mag": -26.7, "absolute_mag": 4.85,
                 "sources": json.dumps({"mass": "IAU 2015 Resolution B3 (definition)"})}, ["Sun", "Sol"])  # fmt: skip
    for object_id, name, aliases, ra, dec, plx, err, mag in STARS:
        d = float(parallax_to_distance_pc(plx))
        x, y, z = spherical_to_cartesian(ra, dec, d)
        _insert(db, {"id": object_id, "kind": "star", "name": name, "ra_deg": ra, "dec_deg": dec,
                     "parallax_mas": plx, "parallax_err_mas": err, "distance_pc": d, "distance_err_pc": 1000 * err / plx**2,
                     "distance_source": "hipparcos_2007", "x_pc": x, "y_pc": y, "z_pc": z, "apparent_mag": mag,
                     "sources": json.dumps({"distance": "hipparcos_2007", "position": "hyg"})}, aliases)  # fmt: skip
    # HYG-only distance (no error) and unknown distance.
    _insert(db, {"id": "star:hd:777", "kind": "star", "name": "HD 777", "ra_deg": 60.0, "dec_deg": 5.0, "distance_pc": 120.0,
                 "distance_source": "hyg", "distance_low_confidence": 1, "x_pc": 1.0, "y_pc": 1.0, "z_pc": 1.0}, ["HD 777"])  # fmt: skip
    _insert(
        db,
        {
            "id": "star:hip:1002",
            "kind": "star",
            "name": "HIP 1002",
            "ra_deg": 45.0,
            "dec_deg": -30.0,
        },
        ["HIP 1002"],
    )
    # An exoplanet with a calculated mass, around Proxima.
    _insert(db, {"id": "exo:proxima-cen-b", "kind": "exoplanet", "name": "Proxima Cen b", "host_id": "star:hip:70890",
                 "ra_deg": 217.439775, "dec_deg": -62.679485, "parallax_mas": 771.64, "parallax_err_mas": 2.6,
                 "distance_pc": 1.29594, "distance_source": "hipparcos_2007", "mass_value": 1.07, "mass_unit": "earth_mass",
                 "temperature_k": 234.0, "extra": json.dumps({"mass_kind": "minimum_mass", "temperature_kind": "equilibrium"})},
            ["Proxima Cen b"])  # fmt: skip
    for object_id in BODIES:
        name = object_id.rsplit(":", 1)[1].capitalize()
        kind = {"moon": "moon", "dwarf": "dwarf_planet"}.get(object_id.split(":")[0], "planet")
        _insert(db, {"id": object_id, "kind": kind, "name": name, "host_id": "star:sol"}, [name])
    db.execute(
        "UPDATE objects SET mass_value = 317.9, mass_unit = 'earth_mass', radius_value = 11.209, radius_unit = 'earth_radius' WHERE id = 'planet:sol:jupiter'"
    )
    db.execute(
        "UPDATE objects SET mass_value = 1.0, mass_unit = 'earth_mass', radius_value = 1.0, radius_unit = 'earth_radius' WHERE id = 'planet:sol:earth'"
    )
    db.commit()
    db.close()
    return path


def horizons_fixture() -> dict:
    return json.loads((FIXTURES / "horizons_2026-12-01.json").read_text())


def fake_horizons(day: date) -> dict[str, tuple[float, float, float]]:
    """Earth and Mars from the recorded fixture; other bodies at made-up but valid places."""
    if day != HORIZONS_DAY:
        raise ConnectionError("offline test: only 2026-12-01 is recorded")
    q = horizons_fixture()["queries"]
    out = {k: (1.0 + i, 0.5, 0.1) for i, k in enumerate(BODIES)}
    out["planet:sol:earth"] = tuple(
        q["earth_heliocentric_vector"][c] for c in ("x_au", "y_au", "z_au")
    )
    out["planet:sol:mars"] = tuple(
        q["mars_heliocentric_vector"][c] for c in ("x_au", "y_au", "z_au")
    )
    out["moon:earth:moon"] = tuple(v + 0.00257 for v in out["planet:sol:earth"])
    return out


SIMBAD_FAKE = {"alf ori": ["* alf Ori", "HIP 27989", "HD 39801", "NAME Betelgeuse"]}


@pytest.fixture
def db_path(tmp_path) -> Path:
    return build_fixture_db(tmp_path / "astro.sqlite")


@pytest.fixture
def repo(db_path):
    with SqliteRepository.open(db_path) as r:
        yield r


@pytest.fixture
def client(db_path) -> TestClient:
    from app.api.routes import Services

    services = Services(
        open_repository=lambda: SqliteRepository.open(db_path),
        horizons_fetch=fake_horizons,
        simbad_resolve=lambda name: SIMBAD_FAKE.get(name.lower(), []),
        today=lambda: HORIZONS_DAY,
    )
    return TestClient(create_app(services))


@contextmanager
def no_db():
    from app.data.repository import DataNotBuilt

    raise DataNotBuilt("missing: run `make data` first")
    yield  # pragma: no cover
