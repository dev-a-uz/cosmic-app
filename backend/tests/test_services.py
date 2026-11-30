"""Caching behaviour of the Horizons and SIMBAD services, search normalisation, unit conversions."""

import astropy.constants as const
import astropy.units as u
import pytest

from app.astro.physical import mass_in, radius_in
from app.services import horizons, simbad
from app.services.search import normalise
from tests.conftest import HORIZONS_DAY, fake_horizons


class Clock:
    def __init__(self, t: float = 1_000_000.0):
        self.t = t

    def __call__(self) -> float:
        return self.t


def test_horizons_is_cached_for_24_hours(repo):
    calls = []

    def fetch(day):
        calls.append(day)
        return fake_horizons(day)

    clock = Clock()
    horizons.positions_for(HORIZONS_DAY, repo, fetch, clock)
    horizons.positions_for(HORIZONS_DAY, repo, fetch, clock)
    assert len(calls) == 1
    clock.t += 25 * 3600
    horizons.positions_for(HORIZONS_DAY, repo, fetch, clock)
    assert len(calls) == 2


def test_horizons_outage_serves_stale_cache(repo):
    clock = Clock()
    horizons.positions_for(HORIZONS_DAY, repo, fake_horizons, clock)
    clock.t += 48 * 3600

    def broken(_day):
        raise ConnectionError("down")

    stale = horizons.positions_for(HORIZONS_DAY, repo, broken, clock)
    assert stale.stale is True
    assert stale.xyz_pc("planet:sol:mars") is not None


def test_horizons_outage_without_cache_raises(repo):
    with pytest.raises(horizons.HorizonsUnavailable):
        horizons.positions_for(HORIZONS_DAY, repo, lambda d: 1 / 0, Clock())


def test_simbad_answers_are_cached_and_outages_tolerated(repo):
    calls = []

    def resolve(name):
        calls.append(name)
        return ["HIP 27989"]

    clock = Clock()
    assert simbad.identifiers("alf Ori", repo, resolve, clock) == ["HIP 27989"]
    assert simbad.identifiers("ALF ORI", repo, resolve, clock) == ["HIP 27989"]
    assert len(calls) == 1
    clock.t += 31 * 24 * 3600
    assert simbad.identifiers("alf Ori", repo, lambda n: 1 / 0, clock) == ["HIP 27989"]  # stale ok
    assert simbad.identifiers("never seen", repo, lambda n: 1 / 0, clock) == []


def test_simbad_identifiers_to_our_aliases():
    assert simbad.catalogue_aliases(
        ["* alf Ori", "HIP 27989", "NAME Betelgeuse", "2MASS J0555"]
    ) == [
        "HIP 27989",
        "Betelgeuse",
    ]


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("  Betelgeuse  ", "Betelgeuse"),
        ("hip27989", "HIP 27989"),
        ("HD  39801", "HD 39801"),
        ("Barnardʻs Star", "Barnard's Star"),  # Uzbek-style apostrophe (spec review F3)
        ("Barnard’s   Star", "Barnard's Star"),
    ],
)
def test_normalise(raw, expected):
    assert normalise(raw) == expected


def test_physical_units_match_astropy():
    assert radius_in(1, "solar_radius", "km") == pytest.approx(const.R_sun.to_value(u.km))
    assert radius_in(1, "earth_radius", "km") == pytest.approx(const.R_earth.to_value(u.km))
    assert mass_in(1, "solar_mass", "kg") == pytest.approx(const.M_sun.to_value(u.kg))
    assert mass_in(1, "earth_mass", "kg") == pytest.approx(const.M_earth.to_value(u.kg))
    assert mass_in(1, "solar_mass", "earth_mass") == pytest.approx(332_946, rel=1e-4)
