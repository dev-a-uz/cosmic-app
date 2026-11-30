import numpy as np
import pandas as pd
import pytest

from pipeline.changelog import ChangeLog
from pipeline.distances import choose_distances
from pipeline.sources.hyg import SUN_ID, clean_hyg
from tests import fixtures


@pytest.fixture
def log():
    return ChangeLog()


@pytest.fixture
def stars(log):
    return clean_hyg(fixtures.hyg_raw(), log)


def by_id(frame: pd.DataFrame, object_id: str) -> pd.Series:
    return frame.loc[frame["id"] == object_id].iloc[0]


# --- HYG cleaning ---------------------------------------------------------------------------


def test_ids_follow_hip_hd_gliese_hyg_order(stars):
    assert list(stars["id"]) == [
        SUN_ID, "star:hip:32349", "star:hip:1000", "star:hip:1001", "star:hip:1002", "star:hd:777", "star:hyg:14",
    ]  # fmt: skip


def test_ra_is_converted_from_hours_to_degrees(stars):
    assert by_id(stars, "star:hip:32349")["ra_deg"] == pytest.approx(6.7525 * 15)


def test_placeholder_distance_becomes_null_and_is_logged(stars, log):
    row = by_id(stars, "star:hip:1002")
    assert np.isnan(row["hyg_dist_pc"])
    assert ("hyg", "set_null", "HYG distance placeholder (>= 100000 pc)") in log.counts()


def test_unstable_hyg_id_is_logged(log):
    clean_hyg(fixtures.hyg_raw(), log)
    assert any(c.object_id == "star:hyg:14" and c.action == "changed" for c in log.entries)


def test_names_and_aliases(stars):
    sirius = by_id(stars, "star:hip:32349")
    assert sirius["name"] == "Sirius"
    assert sirius["aliases"] == [
        "Sirius",
        "9Alp CMa",
        "HIP 32349",
        "HD 48915",
        "HR 2491",
        "Gl 244A",
    ]
    assert by_id(stars, SUN_ID)["name"] == "Sun"
    assert by_id(stars, "star:hd:777")["name"] == "HD 777"


def test_sun_has_no_direction(stars):
    sun = by_id(stars, SUN_ID)
    assert np.isnan(sun["ra_deg"]) and np.isnan(sun["dec_deg"])


def test_duplicate_catalogue_ids_are_made_unique():
    raw = fixtures.hyg_raw()
    dup = raw.iloc[[2]].copy()
    dup["id"] = pd.array([99], dtype="Int64")
    log = ChangeLog()
    stars = clean_hyg(pd.concat([raw, dup], ignore_index=True), log)
    assert stars["id"].is_unique
    assert "star:hip:1000~hyg99" in set(stars["id"])


# --- Distance rule --------------------------------------------------------------------------


@pytest.fixture
def chosen(stars, log):
    return choose_distances(stars, fixtures.hipparcos(), fixtures.gaia(), "gaia_dr4", log)


def test_good_gaia_parallax_is_preferred(chosen):
    row = by_id(chosen, "star:hip:1000")
    assert row["distance_source"] == "gaia_dr4"
    assert row["distance_pc"] == pytest.approx(1000 / 20.0)
    assert row["distance_err_pc"] == pytest.approx(1000 * 0.02 / 20.0**2)
    assert not row["distance_low_confidence"]


def test_high_ruwe_falls_back_to_hipparcos_and_is_logged(chosen, log):
    row = by_id(chosen, "star:hip:1001")
    assert row["distance_source"] == "hipparcos_2007"
    assert row["distance_pc"] == pytest.approx(1000 / 25.0)
    assert any(c.object_id == "star:hip:1001" and "ruwe" in c.reason for c in log.entries)


def test_bright_star_without_gaia_uses_hipparcos_with_error(chosen):
    sirius = by_id(chosen, "star:hip:32349")
    assert sirius["distance_source"] == "hipparcos_2007"
    assert sirius["distance_pc"] == pytest.approx(2.637, rel=1e-3)
    assert sirius["distance_err_pc"] == pytest.approx(1000 * 1.58 / 379.21**2)
    assert not sirius["distance_low_confidence"]


def test_negative_parallax_and_placeholder_gives_null_never_zero(chosen, log):
    row = by_id(chosen, "star:hip:1002")
    assert row["distance_source"] is None
    assert np.isnan(row["distance_pc"])
    assert any(c.object_id == "star:hip:1002" and c.action == "set_null" for c in log.entries)


def test_hyg_only_distance_is_low_confidence_without_error(chosen):
    row = by_id(chosen, "star:hd:777")
    assert row["distance_source"] == "hyg"
    assert row["distance_pc"] == pytest.approx(120.0)
    assert np.isnan(row["distance_err_pc"])
    assert row["distance_low_confidence"]


def test_low_signal_to_noise_is_flagged():
    log = ChangeLog()
    stars = clean_hyg(fixtures.hyg_raw(), log)
    hip = fixtures.hipparcos()
    hip.loc[hip["hip"] == 1000, ["hip_plx_mas", "hip_plx_err_mas"]] = [4.0, 1.0]  # p/σ = 4
    row = by_id(choose_distances(stars, hip, None, "gaia_dr4", log), "star:hip:1000")
    assert row["distance_source"] == "hipparcos_2007"
    assert row["distance_low_confidence"]


def test_sun_is_at_distance_zero(chosen):
    sun = by_id(chosen, SUN_ID)
    assert sun["distance_pc"] == 0.0
    assert sun["distance_source"] is None


def test_works_without_gaia(stars, log):
    out = choose_distances(stars, fixtures.hipparcos(), None, "gaia_dr4", log)
    assert by_id(out, "star:hip:1000")["distance_source"] == "hipparcos_2007"
