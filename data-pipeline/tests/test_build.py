"""The whole pipeline, end to end, on the tiny offline fixtures."""

import json
import sqlite3

import numpy as np
import pytest

from pipeline.build import Sources, build
from pipeline.config import PIPELINE_DIR, Settings
from pipeline.sources.gaia import GaiaUnavailable
from pipeline.starfile import FLAG_EXOPLANET_HOST, FLAG_SUN, read_star_file
from tests import fixtures


def fake_sources(gaia_available: bool = True) -> Sources:
    def no_gaia(_release):
        raise GaiaUnavailable("schema 'gaiadr4' is not published (yet)")

    return Sources(
        hyg=lambda *_: fixtures.hyg_raw(),
        hipparcos=fixtures.hipparcos,
        gaia=(lambda _release: fixtures.gaia()) if gaia_available else no_gaia,
        exoplanets=fixtures.exoplanets,
    )


@pytest.fixture
def settings(tmp_path):
    return Settings(
        raw_dir=tmp_path / "raw",
        out_dir=tmp_path / "out",
        curated_dir=PIPELINE_DIR / "curated",
        gaia_release="gaiadr4",
    )


@pytest.fixture
def built(settings):
    summary = build(settings, fake_sources(), echo=lambda _: None)
    db = sqlite3.connect(settings.database_path)
    db.row_factory = sqlite3.Row
    yield summary, db, settings
    db.close()


def row(db, object_id):
    return db.execute("SELECT * FROM objects WHERE id = ?", (object_id,)).fetchone()


def test_summary_counts_distances_by_source(built):
    summary, _, _ = built
    assert summary["star_distances_by_source"]["gaia_dr4"] == 1
    assert summary["star_distances_by_source"]["hipparcos_2007"] == 2
    assert summary["star_distances_by_source"]["exoplanet_archive"] == 1
    assert summary["inputs"]["Exoplanet Archive pscomppars"] == 4


def test_unknown_stays_null_in_database(built):
    _, db, _ = built
    r = row(db, "star:hip:1002")
    assert r["distance_pc"] is None and r["x_pc"] is None and r["distance_source"] is None


def test_every_field_records_its_source(built):
    _, db, _ = built
    sources = json.loads(row(db, "star:hip:1000")["sources"])
    assert sources["distance"] == "gaia_dr4"
    assert sources["temperature_k"] == "gaia_dr4: GSP-Phot"
    assert sources["mass"] == "gaia_dr4: FLAME"


def test_xyz_matches_hyg_for_unchanged_distances(built):
    summary, _, _ = built
    check = summary["check_xyz_vs_hyg_relative_diff"]
    assert check["stars"] == 2 and check["max"] == pytest.approx(0.0, abs=1e-12)
    assert summary["star_distances_by_source"]["origin (the Sun)"] == 1


def test_absolute_magnitude_uses_chosen_distance(built):
    _, db, _ = built
    r = row(db, "star:hip:1000")
    assert r["absolute_mag"] == pytest.approx(7.0 - 5 * np.log10(50.0 / 10))


def test_full_text_search_finds_aliases(built):
    _, db, _ = built
    hits = {
        r[0]
        for r in db.execute(
            "SELECT object_id FROM name_search WHERE name_search MATCH ?", ('"HD 48915"',)
        )
    }
    assert hits == {"star:hip:32349"}
    hits = {
        r[0]
        for r in db.execute("SELECT object_id FROM name_search WHERE name_search MATCH 'sirius'")
    }
    assert hits == {"star:hip:32349"}


def test_exoplanets_are_linked_and_labelled(built):
    _, db, _ = built
    b = row(db, "exo:test-1-b")
    assert b["host_id"] == "star:hip:1000" and b["distance_source"] == "gaia_dr4"
    assert json.loads(row(db, "exo:test-1-c")["extra"])["mass_kind"] == "minimum_mass"
    calc = json.loads(row(db, "exo:hd-777-b")["extra"])
    assert calc["mass_kind"] == "calculated_mass" and calc["radius_kind"] == "calculated_radius"
    assert row(db, "exo:hd-777-b")["host_id"] == "star:hd:777"
    new_host = row(db, "star:exo:kepler-9999")
    assert new_host["distance_source"] == "exoplanet_archive"
    assert new_host["distance_err_pc"] == pytest.approx(175.0)
    assert new_host["distance_low_confidence"] == 1  # 175/600 > 1/5
    assert row(db, "exo:kepler-9999-b")["mass_value"] is None  # unknown stays unknown


def test_solar_system_is_present(built):
    _, db, _ = built
    earth = row(db, "planet:sol:earth")
    assert earth["mass_value"] == pytest.approx(1.0) and earth["radius_value"] == pytest.approx(1.0)
    assert row(db, "planet:sol:jupiter")["mass_value"] == pytest.approx(1898 / 5.97)
    assert row(db, "star:sol")["temperature_k"] == 5772.0


def test_star_file_round_trip(built):
    _, db, settings = built
    data = read_star_file(settings.out_dir / "stars.bin")
    ids = json.loads((settings.out_dir / "stars-ids.json").read_text())
    assert len(ids) == len(data["xyz"])
    # Brightest first: the Sun, then Sirius.
    assert ids[:2] == ["star:sol", "star:hip:32349"]
    assert data["flags"][0] & FLAG_SUN
    assert data["flags"][ids.index("star:hip:1000")] & FLAG_EXOPLANET_HOST
    assert "star:hip:1002" not in ids  # unknown distance can't be placed
    sirius = row(db, "star:hip:32349")
    np.testing.assert_allclose(
        data["xyz"][1], [sirius["x_pc"], sirius["y_pc"], sirius["z_pc"]], rtol=1e-6
    )


def test_change_log_is_written(built):
    _, _, settings = built
    text = (settings.out_dir / "changes.csv").read_text()
    assert text.startswith("step,action,object_id,reason,detail")
    assert "Gaia rejected: ruwe >= 1.4" in text


def test_build_without_gaia_still_works_and_says_so(settings):
    summary = build(settings, fake_sources(gaia_available=False), echo=lambda _: None)
    assert "gaia_dr4" not in summary["star_distances_by_source"]
    assert summary["gaia"].startswith("NOT USED")
    assert any("Gaia skipped" in n for n in summary["notes"])


def test_rebuild_uses_cache(settings):
    build(settings, fake_sources(), echo=lambda _: None)

    def fail():
        raise AssertionError("should have used the cached download")

    cached = Sources(
        hyg=lambda *_: fixtures.hyg_raw(), hipparcos=fail, gaia=lambda _r: fail(), exoplanets=fail
    )
    build(settings, cached, echo=lambda _: None)


def test_star_labels_file(built):
    _, _, settings = built
    labels = json.loads((settings.out_dir / "stars-labels.json").read_text())
    ids = json.loads((settings.out_dir / "stars-ids.json").read_text())
    assert [ids[i] for i, _ in labels] == ["star:sol", "star:hip:32349"]
    assert labels[1][1] == "Sirius"


def test_russian_and_uzbek_names_are_searchable(built):
    _, db, _ = built

    def find(alias):
        rows = db.execute(
            "SELECT object_id FROM name_search WHERE name_search MATCH ?", (f'"{alias}"',)
        )
        return {r[0] for r in rows}

    assert find("Сириус") == {"star:hip:32349"}
    assert find("Sirius") == {"star:hip:32349"}
    assert find("Quyosh") == {"star:sol"}
    assert find("Солнце") == {"star:sol"}
    assert find("Марс") == {"planet:sol:mars"}
    assert find("Mirrix") == {"planet:sol:mars"}
    assert find("Shi'ro") == {"star:hip:32349"}  # plain-apostrophe spelling of Shiʼro


def test_localized_display_names_file(built):
    _, _, settings = built
    rows = json.loads((settings.out_dir / "names-localized.json").read_text())
    by_id = {r["id"]: r for r in rows}
    ids = json.loads((settings.out_dir / "stars-ids.json").read_text())
    # The first name in each language is the display name ("Sirius|Shiʼro" → "Sirius").
    assert by_id["star:hip:32349"]["ru"] == "Сириус"
    assert by_id["star:hip:32349"]["uz"] == "Sirius"
    assert by_id["planet:sol:mars"] == {"id": "planet:sol:mars", "ru": "Марс", "uz": "Mars"}
    # Stars carry their position in stars.bin, so map labels can be translated directly.
    assert ids[by_id["star:hip:32349"]["index"]] == "star:hip:32349"
    assert ids[by_id["star:sol"]["index"]] == "star:sol"
    assert by_id["moon:earth:moon"]["uz"] == "Oy" and "index" not in by_id["moon:earth:moon"]
    # Only stars on the map carry an index, and it always points at the right star.
    assert all(ids[r["index"]] == r["id"] for r in rows if "index" in r)
