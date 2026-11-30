import pytest

from pipeline.sources.gaia import GaiaUnavailable, build_query

FULL = {
    "hipparcos2_best_neighbour": {"source_id", "original_ext_source_id"},
    "gaia_source": {"source_id", "parallax", "parallax_error", "ruwe", "phot_g_mean_mag"},
    "astrophysical_parameters": {"source_id", "teff_gspphot", "mass_flame"},
}


def test_query_uses_release_and_only_existing_optional_columns():
    query, ap = build_query("gaiadr4", FULL)
    assert "FROM gaiadr4.hipparcos2_best_neighbour" in query
    assert "JOIN gaiadr4.gaia_source" in query
    assert ap == ["teff_gspphot", "mass_flame"]
    assert "radius_flame" not in query


def test_query_without_astrophysical_parameters():
    query, ap = build_query(
        "gaiadr4", {k: v for k, v in FULL.items() if k != "astrophysical_parameters"}
    )
    assert ap == [] and "LEFT JOIN" not in query


def test_missing_required_column_fails_loudly():
    broken = {**FULL, "gaia_source": {"source_id", "parallax"}}
    with pytest.raises(GaiaUnavailable, match="lacks columns"):
        build_query("gaiadr4", broken)
