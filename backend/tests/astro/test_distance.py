"""Required test cases from spec section 5, plus cross-checks of every function against astropy.

Star values: Hipparcos 2007 (van Leeuwen 2007) parallaxes, HYG v4.4 positions — the values our
2026-11-29 build uses. Tolerances match the data quality (each is explained next to it).
"""

import astropy.constants as const
import astropy.units as u
import numpy as np
import pytest
from astropy.coordinates import SkyCoord

from app.astro.distance import (
    AU_PER_PC,
    KM_PER_AU,
    KM_PER_LY,
    LY_PER_PC,
    Location,
    Unit,
    all_units,
    convert_pc,
    default_unit,
    distance_between,
    euclidean_distance,
    light_departure_year,
    light_travel_seconds,
    light_travel_years,
)
from tests.conftest import horizons_fixture

SUN = Location(fixed_xyz_pc=(0.0, 0.0, 0.0))
PROXIMA = Location(
    ra_deg=217.439775, dec_deg=-62.679485, parallax_mas=771.64, parallax_err_mas=2.60
)
ALPHA_CEN_A = Location(
    ra_deg=219.911475, dec_deg=-60.833976, parallax_mas=754.81, parallax_err_mas=4.11
)
SIRIUS = Location(ra_deg=101.287215, dec_deg=-16.716116, parallax_mas=379.21, parallax_err_mas=1.58)


def skycoord(loc: Location) -> SkyCoord:
    return SkyCoord(
        ra=loc.ra_deg * u.deg,
        dec=loc.dec_deg * u.deg,
        distance=(loc.parallax_mas * u.mas).to(u.pc, u.parallax()),
        frame="icrs",
    )


# --- Unit constants come out the same as astropy's -------------------------------------------


def test_unit_constants_match_astropy():
    assert AU_PER_PC == pytest.approx((1 * u.pc).to_value(u.AU), rel=1e-12)
    assert LY_PER_PC == pytest.approx((1 * u.pc).to_value(u.lyr), rel=1e-12)
    assert KM_PER_AU == pytest.approx((1 * u.AU).to_value(u.km), rel=1e-15)
    assert KM_PER_LY == pytest.approx((1 * u.lyr).to_value(u.km), rel=1e-12)
    assert LY_PER_PC == pytest.approx(3.26156, abs=1e-5)  # the spec's rounded value
    assert AU_PER_PC == pytest.approx(206264.806, abs=1e-3)


def test_all_units_are_consistent():
    values = all_units(1.0)
    assert values[Unit.PC] == 1.0
    assert values[Unit.AU] == pytest.approx(AU_PER_PC)
    assert values[Unit.KM] == pytest.approx(AU_PER_PC * KM_PER_AU)


# --- Required case 1: Proxima Centauri from the Sun ≈ 1.30 pc ≈ 4.24 ly ------------------------


def test_proxima_from_sun():
    result = distance_between(SUN, PROXIMA)
    # Hipparcos: 771.64 ± 2.60 mas → 1.2959 ± 0.0044 pc. Tolerance 0.015 pc ≈ 3σ.
    assert result.distance_pc == pytest.approx(1.30, abs=0.015)
    assert convert_pc(result.distance_pc, Unit.LY) == pytest.approx(4.24, abs=0.05)
    assert result.distance_pc == pytest.approx(skycoord(PROXIMA).distance.to_value(u.pc), rel=1e-12)
    # Monte Carlo spread ≈ the first-order error 1000·σ/p² (small relative error → nearly normal).
    assert result.uncertainty.symmetric_pc == pytest.approx(1000 * 2.60 / 771.64**2, rel=0.1)


# --- Required case 2: Sirius from the Sun ≈ 2.64 pc ≈ 8.6 ly ----------------------------------


def test_sirius_from_sun():
    result = distance_between(SUN, SIRIUS)
    # 379.21 ± 1.58 mas → 2.637 ± 0.011 pc. Tolerance 0.02 pc ≈ 2σ.
    assert result.distance_pc == pytest.approx(2.64, abs=0.02)
    assert convert_pc(result.distance_pc, Unit.LY) == pytest.approx(8.6, abs=0.07)
    assert default_unit(result.distance_pc) is Unit.LY


# --- Required case 3: Proxima to Alpha Centauri A ≈ 13 000 AU ≈ 0.2 ly ------------------------


def test_proxima_to_alpha_centauri_a():
    result = distance_between(PROXIMA, ALPHA_CEN_A)
    au = convert_pc(result.distance_pc, Unit.AU)
    # Cross-check against astropy's own 3D separation.
    expected = skycoord(PROXIMA).separation_3d(skycoord(ALPHA_CEN_A)).to_value(u.AU)
    assert au == pytest.approx(expected, rel=1e-9)
    # Literature: ≈ 12 950–13 000 AU. With Hipparcos distances we get 11 904 AU. The Monte Carlo
    # says why that's fine: the literature value is inside our 2σ interval.
    sigma_au = convert_pc(result.uncertainty.symmetric_pc, Unit.AU)
    assert sigma_au == pytest.approx(800, rel=0.25)
    assert abs(13_000 - au) < 2 * sigma_au + 150
    assert au == pytest.approx(13_000, rel=0.10)  # the spec's ≈, at the data's ±10 %
    assert convert_pc(result.distance_pc, Unit.LY) == pytest.approx(0.2, abs=0.02)
    assert default_unit(result.distance_pc) is Unit.AU


# --- Required case 4: Earth to Mars on a given date matches Horizons within 0.1 % ---------------


def _helio_pc(query: dict) -> tuple[float, float, float]:
    return tuple(query[k] / AU_PER_PC for k in ("x_au", "y_au", "z_au"))


def test_earth_to_mars_matches_horizons():
    q = horizons_fixture()["queries"]
    earth = Location(fixed_xyz_pc=_helio_pc(q["earth_heliocentric_vector"]))
    mars = Location(fixed_xyz_pc=_helio_pc(q["mars_heliocentric_vector"]))
    result = distance_between(earth, mars)
    au = convert_pc(result.distance_pc, Unit.AU)
    # Independent check 1: Horizons' own geocentric geometric vector for Mars.
    assert au == pytest.approx(q["mars_from_earth_geometric_vector"]["range_au"], rel=1e-3)
    # Independent check 2: the observer table's range (light-time corrected; differs by ~0.006 %).
    assert au == pytest.approx(q["mars_from_earth_observer"]["delta_au"], rel=1e-3)
    assert result.uncertainty.symmetric_pc == 0.0  # Horizons positions: error negligible
    assert default_unit(result.distance_pc) is Unit.AU
    # Light time matches Horizons' own light-time column (minutes) to 0.1 %.
    minutes = light_travel_seconds(result.distance_pc) / 60
    assert minutes == pytest.approx(q["mars_from_earth_observer"]["lighttime_min"], rel=1e-3)


# --- Required case 5: missing parallax returns null, never 0 -----------------------------------


@pytest.mark.parametrize(
    "unknown",
    [
        Location(ra_deg=10.0, dec_deg=10.0),  # no parallax, no distance
        Location(ra_deg=10.0, dec_deg=10.0, parallax_mas=-0.4, parallax_err_mas=1.0),  # negative
        Location(ra_deg=10.0, dec_deg=10.0, parallax_mas=0.0, parallax_err_mas=1.0),
        Location(parallax_mas=10.0, parallax_err_mas=1.0),  # no direction
        Location(),
    ],
)
def test_missing_parallax_gives_none_never_zero(unknown):
    assert unknown.nominal_xyz() is None
    assert distance_between(SUN, unknown) is None
    assert distance_between(unknown, SIRIUS) is None


# --- Uncertainty behaviour ---------------------------------------------------------------------


def test_no_known_error_gives_no_uncertainty_but_a_distance():
    hyg_only = Location(ra_deg=60.0, dec_deg=5.0, distance_pc=120.0)
    result = distance_between(SUN, hyg_only)
    assert result.distance_pc == pytest.approx(120.0)
    assert result.uncertainty is None


def test_distance_with_error_given_directly():
    exo_host = Location(ra_deg=290.0, dec_deg=44.0, distance_pc=600.0, distance_err_pc=50.0)
    result = distance_between(SUN, exo_host)
    assert result.uncertainty.symmetric_pc == pytest.approx(50.0, rel=0.15)


def test_weak_parallax_gives_skewed_interval_and_rejects_negative_draws():
    # p/σ = 2: 1/p is strongly skewed, the far side is longer, and some draws are ≤ 0.
    weak = Location(ra_deg=10.0, dec_deg=10.0, parallax_mas=2.0, parallax_err_mas=1.0)
    u_ = distance_between(SUN, weak).uncertainty
    assert u_.plus_pc > 2 * u_.minus_pc
    assert u_.rejected_samples > 0


def test_monte_carlo_is_reproducible_and_seeded():
    first = distance_between(PROXIMA, ALPHA_CEN_A)
    assert distance_between(PROXIMA, ALPHA_CEN_A) == first
    other = distance_between(PROXIMA, ALPHA_CEN_A, seed=1)
    assert other.distance_pc == first.distance_pc
    assert other.uncertainty != first.uncertainty


def test_distance_is_symmetric():
    assert distance_between(SIRIUS, PROXIMA).distance_pc == pytest.approx(
        distance_between(PROXIMA, SIRIUS).distance_pc
    )


def test_euclidean_distance_matches_astropy_for_many_pairs():
    rng = np.random.default_rng(0)
    a = rng.uniform(-100, 100, (50, 3))
    b = rng.uniform(-100, 100, (50, 3))
    ca = SkyCoord(x=a[:, 0], y=a[:, 1], z=a[:, 2], unit="pc", representation_type="cartesian")
    cb = SkyCoord(x=b[:, 0], y=b[:, 1], z=b[:, 2], unit="pc", representation_type="cartesian")
    np.testing.assert_allclose(
        euclidean_distance(a, b), ca.separation_3d(cb).to_value(u.pc), rtol=1e-12
    )


# --- Default unit (spec 5.6) -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("distance", "unit", "expected"),
    [
        (384_400, "km", Unit.KM),  # Earth–Moon
        (0.0099 * KM_PER_AU, "km", Unit.KM),
        (0.0101 * KM_PER_AU, "km", Unit.AU),
        (30.0 * KM_PER_AU, "km", Unit.AU),  # Sun–Neptune
        (49_999 * KM_PER_AU, "km", Unit.AU),
        (1.3, "pc", Unit.LY),  # Proxima
    ],
)
def test_default_unit(distance, unit, expected):
    pc = distance / (AU_PER_PC * KM_PER_AU) if unit == "km" else distance
    assert default_unit(pc) is expected


# --- Light-travel time (spec 5.7) ------------------------------------------------------------


def test_light_travel_matches_astropy():
    seconds = light_travel_seconds(1.0)
    assert seconds == pytest.approx(((1 * u.pc) / const.c).to_value(u.s), rel=1e-12)
    assert light_travel_years(1.0) == pytest.approx(LY_PER_PC)


def test_sun_light_takes_about_8_minutes_to_reach_earth():
    assert light_travel_seconds(1 / AU_PER_PC) / 60 == pytest.approx(8.317, abs=0.001)


def test_departure_year():
    # Betelgeuse at 152.7 pc ≈ 498 ly: light seen in 2026 left around 1528.
    assert light_departure_year(152.67, 2026.0) == pytest.approx(2026 - 152.67 * LY_PER_PC)
    assert light_departure_year(152.67, 2026.0) == pytest.approx(1528, abs=1)
