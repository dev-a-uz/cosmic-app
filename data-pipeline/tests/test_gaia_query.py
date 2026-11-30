import sys
import types

import pytest

from pipeline.sources.gaia import GaiaUnavailable, available_columns, build_query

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


def _fake_astroquery(monkeypatch, launch_job):
    """Put a stand-in `astroquery.gaia` in place, so the test never touches the network."""
    gaia_module = types.ModuleType("astroquery.gaia")
    gaia_module.Gaia = types.SimpleNamespace(launch_job=launch_job, launch_job_async=launch_job)
    monkeypatch.setitem(sys.modules, "astroquery.gaia", gaia_module)


def test_maintenance_page_on_stderr_is_reported_as_maintenance(monkeypatch, capsys):
    # What CI saw on 30 Nov 2026: the HTML page went to stderr, the exception only said
    # "syntax error" (astroquery tried to parse the page as XML).
    def launch_job(query):
        print("<title>Archive down for maintenance</title>", file=sys.stderr)
        raise ValueError("1:0: syntax error")

    _fake_astroquery(monkeypatch, launch_job)
    with pytest.raises(GaiaUnavailable, match="down for maintenance"):
        available_columns("gaiadr4")
    assert "maintenance" not in capsys.readouterr().err  # kept out of the build log


def test_other_failures_still_say_unreachable(monkeypatch):
    def launch_job(query):
        raise ConnectionError("timed out")

    _fake_astroquery(monkeypatch, launch_job)
    with pytest.raises(GaiaUnavailable, match="unreachable: timed out"):
        available_columns("gaiadr4")
