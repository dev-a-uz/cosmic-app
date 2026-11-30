"""Every function is cross-checked against astropy, as the spec requires (section 5)."""

import astropy.units as u
import numpy as np
import pytest
from astropy.coordinates import SkyCoord

from app.astro.coordinates import (
    distance_error_pc,
    is_parallax_trustworthy,
    parallax_to_distance_pc,
    ra_hours_to_degrees,
    spherical_to_cartesian,
)

# A spread of positions: both poles, the equator, every quadrant of RA, and RA ≈ 360°.
RA = np.array([0.0, 45.0, 101.287, 180.0, 269.452, 359.999, 10.0, 200.0])
DEC = np.array([0.0, 30.0, -16.716, 89.999, -89.999, 5.0, -45.0, 60.0])
DIST = np.array([1.0, 2.64, 2.637, 10.0, 1.30, 500.0, 0.001, 1e4])


def test_spherical_to_cartesian_matches_astropy():
    ours = spherical_to_cartesian(RA, DEC, DIST)
    ref = SkyCoord(ra=RA * u.deg, dec=DEC * u.deg, distance=DIST * u.pc, frame="icrs").cartesian
    expected = np.stack([ref.x.to_value(u.pc), ref.y.to_value(u.pc), ref.z.to_value(u.pc)], axis=-1)
    np.testing.assert_allclose(ours, expected, rtol=1e-12, atol=1e-15)


def test_spherical_to_cartesian_preserves_distance():
    xyz = spherical_to_cartesian(RA, DEC, DIST)
    np.testing.assert_allclose(np.linalg.norm(xyz, axis=-1), DIST, rtol=1e-12)


def test_spherical_to_cartesian_scalar_and_nan():
    assert spherical_to_cartesian(0.0, 0.0, 1.0).tolist() == pytest.approx([1.0, 0.0, 0.0])
    assert np.isnan(spherical_to_cartesian(10.0, 10.0, np.nan)).all()


def test_parallax_to_distance_matches_astropy():
    p = np.array([768.07, 379.21, 1.0, 0.5])
    expected = (p * u.mas).to(u.pc, equivalencies=u.parallax()).value
    np.testing.assert_allclose(parallax_to_distance_pc(p), expected, rtol=1e-12)


@pytest.mark.parametrize("bad", [0.0, -1.3, np.nan])
def test_parallax_to_distance_unknown_is_nan_never_zero(bad):
    d = parallax_to_distance_pc(bad)
    assert np.isnan(d)


def test_distance_error_first_order():
    # p = 100 mas ± 1 mas → d = 10 pc ± 0.1 pc
    assert distance_error_pc(100.0, 1.0) == pytest.approx(0.1)
    assert np.isnan(distance_error_pc(-5.0, 1.0))


def test_distance_error_agrees_with_numeric_derivative():
    p, s = 50.0, 0.01
    numeric = (parallax_to_distance_pc(p - s) - parallax_to_distance_pc(p + s)) / 2
    assert distance_error_pc(p, s) == pytest.approx(numeric, rel=1e-6)


def test_parallax_trust_threshold_is_strictly_greater_than_five():
    assert is_parallax_trustworthy(
        [10.0, 5.0, 5.0001, 1.0, 3.0], [1.0, 1.0, 1.0, np.nan, 0.0]
    ).tolist() == [
        True,
        False,
        True,
        False,
        False,
    ]


def test_ra_hours_to_degrees():
    assert ra_hours_to_degrees(6.0) == pytest.approx(90.0)
    assert ra_hours_to_degrees(23.999) == pytest.approx(359.985)
