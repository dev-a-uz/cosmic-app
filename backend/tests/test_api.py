"""The five endpoints, end to end, on the fixture database with offline Horizons/SIMBAD fakes."""

import pytest
from fastapi.testclient import TestClient

from app.api.routes import Services
from app.main import create_app
from tests.conftest import horizons_fixture, no_db


def test_openapi_lists_all_endpoints(client):
    paths = client.get("/openapi.json").json()["paths"]
    for path in [
        "/health",
        "/search",
        "/objects/{object_id}",
        "/distance",
        "/compare",
        "/solar-system",
    ]:
        assert path in paths


# --- /search -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("query", "expected_id", "via"),
    [
        ("Betelgeuse", "star:hip:27989", "exact"),
        ("betelguese", "star:hip:27989", "fuzzy"),  # typo
        ("betel", "star:hip:27989", "prefix"),
        ("HIP27989", "star:hip:27989", "exact"),  # missing space
        ("hd 48915", "star:hip:32349", "exact"),
        ("alf Ori", "star:hip:27989", "simbad"),  # not in our aliases → SIMBAD fallback
        ("Proxima", "star:hip:70890", "prefix"),
        ("Бетельгейзе", "star:hip:27989", "exact"),  # Russian
        ("бетельгеизе", "star:hip:27989", "fuzzy"),  # Russian, with a typo
        ("Betelgeyze", "star:hip:27989", "exact"),  # Uzbek
    ],
)
def test_search_finds(client, query, expected_id, via):
    hits = client.get("/search", params={"q": query}).json()
    assert hits[0]["id"] == expected_id
    assert hits[0]["via"] == via


def test_search_handles_nonsense_and_validation(client):
    assert client.get("/search", params={"q": "zzzzqqq"}).json() == []
    assert client.get("/search", params={"q": ""}).status_code == 422
    assert client.get("/search", params={"q": '"*'}).status_code == 200  # FTS syntax can't break it


# --- /objects/{id} ---------------------------------------------------------------------------


def test_object_has_sources_and_nulls(client):
    obj = client.get("/objects/star:hip:32349").json()
    assert obj["name"] == "Sirius"
    assert {"field": "distance", "source": "hipparcos_2007"} in obj["sources"]
    assert obj["mass"] is None and obj["temperature_k"] is None  # unknown → null, not 0
    assert obj["xyz_pc"] is not None


def test_exoplanet_quantity_kind(client):
    obj = client.get("/objects/exo:proxima-cen-b").json()
    assert obj["mass"] == {
        "value": 1.07,
        "unit": "earth_mass",
        "kind": "minimum_mass",
        "err_plus": None,
        "err_minus": None,
        "reference_url": None,
    }
    assert obj["temperature_kind"] == "equilibrium"
    assert obj["host_id"] == "star:hip:70890"


def test_planet_object_includes_todays_position(client):
    obj = client.get("/objects/planet:sol:mars").json()
    assert obj["position"]["epoch"] == "2026-12-01"
    assert obj["position"]["frame"] == "heliocentric ICRF, equatorial axes"


def test_unknown_object_is_404(client):
    assert client.get("/objects/star:hip:999999999").status_code == 404


# --- /distance -----------------------------------------------------------------------------


def test_distance_sun_proxima(client):
    d = client.get("/distance", params={"a": "star:sol", "b": "star:hip:70890"}).json()
    assert d["unit"] == "ly"
    assert d["value"] == pytest.approx(4.227, abs=0.01)
    assert d["uncertainty"]["method"] == "monte_carlo_parallax"
    assert d["uncertainty"]["samples"] == 1000
    assert d["light_travel"]["years"] == pytest.approx(d["value"])
    assert d["light_travel"]["departed_year"] == pytest.approx(2026.92 - 4.227, abs=0.02)
    assert d["low_confidence"] is False
    assert d["line_pc"][0] == [0.0, 0.0, 0.0]


def test_distance_proxima_alpha_cen_in_au(client):
    d = client.get("/distance", params={"a": "star:hip:70890", "b": "star:hip:71683"}).json()
    assert d["unit"] == "au"
    assert d["value"] == pytest.approx(11_904, rel=1e-3)


def test_distance_earth_mars_uses_horizons(client):
    d = client.get(
        "/distance", params={"a": "planet:sol:earth", "b": "planet:sol:mars", "date": "2026-12-01"}
    ).json()
    q = horizons_fixture()["queries"]
    assert d["unit"] == "au"
    assert d["value"] == pytest.approx(q["mars_from_earth_geometric_vector"]["range_au"], rel=1e-3)
    assert d["notices"] == []


def test_distance_earth_moon_in_km(client):
    d = client.get("/distance", params={"a": "planet:sol:earth", "b": "moon:earth:moon"}).json()
    assert d["unit"] == "km"


def test_distance_without_error_says_why(client):
    d = client.get("/distance", params={"a": "star:sol", "b": "star:hd:777"}).json()
    assert d["uncertainty"] is None
    assert "HD 777" in d["uncertainty_note"]
    assert d["low_confidence"] is True


def test_distance_to_unknown_is_422_not_zero(client):
    r = client.get("/distance", params={"a": "star:sol", "b": "star:hip:1002"})
    assert r.status_code == 422
    assert "HIP 1002" in r.json()["detail"]


def test_distance_needs_horizons_for_planets(client):
    r = client.get(
        "/distance", params={"a": "planet:sol:earth", "b": "star:hip:32349", "date": "2030-01-01"}
    )
    assert r.status_code == 503


# --- /compare ------------------------------------------------------------------------------


def test_compare_normalises_units(client):
    items = client.get(
        "/compare", params={"ids": "planet:sol:earth,planet:sol:jupiter,star:sol"}
    ).json()["items"]
    earth, jupiter, sun = items
    assert earth["radius_km"] == pytest.approx(6378.1)
    assert jupiter["mass_earth"] == pytest.approx(317.9)
    assert sun["radius_earth"] == pytest.approx(109.08, abs=0.01)
    assert sun["mass_earth"] == pytest.approx(332_946, rel=1e-4)


@pytest.mark.parametrize("ids", ["star:sol", "a,b,c,d,e"])
def test_compare_needs_two_to_four(client, ids):
    assert client.get("/compare", params={"ids": ids}).status_code == 422


def test_compare_keeps_unknown_as_null(client):
    items = client.get("/compare", params={"ids": "star:sol,star:hip:32349"}).json()["items"]
    assert items[1]["radius_km"] is None and items[1]["mass_kg"] is None


# --- /solar-system -------------------------------------------------------------------------


def test_solar_system_positions(client):
    s = client.get("/solar-system", params={"date": "2026-12-01"}).json()
    assert s["stale"] is False
    bodies = {b["id"]: b for b in s["bodies"]}
    assert len(bodies) == 10
    assert bodies["planet:sol:earth"]["distance_from_earth_au"] == 0.0
    mars = bodies["planet:sol:mars"]
    assert mars["distance_from_earth_au"] == pytest.approx(1.17756, abs=1e-4)


def test_solar_system_unavailable_without_cache(client):
    assert client.get("/solar-system", params={"date": "2031-05-05"}).status_code == 503


def test_missing_database_gives_503():
    services = Services(
        open_repository=no_db, horizons_fetch=lambda d: {}, simbad_resolve=None, today=lambda: None
    )
    client = TestClient(create_app(services))
    r = client.get("/objects/star:sol")
    assert r.status_code == 503 and "make data" in r.json()["detail"]
