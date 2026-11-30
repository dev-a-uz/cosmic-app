"""Coordinate conversions used by both the API and the data pipeline.

Pure functions: no I/O, no global state. Every function accepts a single number or a NumPy array
(the pipeline converts 120,000 stars in one call), and returns NaN, never 0, for "unknown".
The method is explained in docs/coordinates.md.
"""

from typing import Final

import numpy as np
from numpy.typing import ArrayLike, NDArray

#: A parallax of 1 milliarcsecond corresponds to 1000 parsecs: d [pc] = 1000 / p [mas].
MAS_PER_PC_INVERSE: Final = 1000.0

#: Below this signal-to-noise ratio the distance 1/p is too biased to trust (spec section 5).
MIN_PARALLAX_OVER_ERROR: Final = 5.0


def parallax_to_distance_pc(parallax_mas: ArrayLike) -> NDArray[np.float64]:
    """Distance in parsecs from parallax in milliarcseconds: d = 1000 / p.

    A parallax that is missing, zero or negative has no physical distance, so it gives NaN
    ("unknown"), never 0 and never infinity. (Negative parallaxes occur in real catalogues: a
    measurement of a very distant star can scatter below zero.)
    """
    p = np.asarray(parallax_mas, dtype=np.float64)
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(p > 0, MAS_PER_PC_INVERSE / p, np.nan)


def distance_error_pc(parallax_mas: ArrayLike, parallax_err_mas: ArrayLike) -> NDArray[np.float64]:
    """First-order error on d = 1000 / p:  σ_d = 1000 · σ_p / p².

    Where it comes from: the derivative of 1000/p is −1000/p², so a small error σ_p in p becomes
    an error of 1000·σ_p/p² in d. That's only a good approximation when σ_p is small compared with
    p, which is why distances with p/σ_p ≤ 5 are flagged as low-confidence. The full uncertainty
    shown to users comes from a Monte Carlo in Stage 3.
    """
    p = np.asarray(parallax_mas, dtype=np.float64)
    s = np.asarray(parallax_err_mas, dtype=np.float64)
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where((p > 0) & (s >= 0), MAS_PER_PC_INVERSE * s / p**2, np.nan)


def is_parallax_trustworthy(
    parallax_mas: ArrayLike, parallax_err_mas: ArrayLike
) -> NDArray[np.bool_]:
    """True where p / σ_p > 5 (spec section 5). Unknown error means not trustworthy."""
    p = np.asarray(parallax_mas, dtype=np.float64)
    s = np.asarray(parallax_err_mas, dtype=np.float64)
    with np.errstate(divide="ignore", invalid="ignore"):
        return (s > 0) & (p / s > MIN_PARALLAX_OVER_ERROR)


def spherical_to_cartesian(
    ra_deg: ArrayLike, dec_deg: ArrayLike, distance_pc: ArrayLike
) -> NDArray[np.float64]:
    """Heliocentric equatorial (ICRS axes) x, y, z from right ascension, declination and distance.

        x = d · cos δ · cos α      (towards RA 0h on the celestial equator)
        y = d · cos δ · sin α      (towards RA 6h on the celestial equator)
        z = d · sin δ              (towards the north celestial pole)

    cos δ is the radius of the star's "circle of latitude" on a sphere of radius d; α then picks
    the point on that circle. Returns an array of shape (..., 3) in the same unit as distance_pc.
    Any NaN input gives NaN coordinates.
    """
    ra = np.radians(np.asarray(ra_deg, dtype=np.float64))
    dec = np.radians(np.asarray(dec_deg, dtype=np.float64))
    d = np.asarray(distance_pc, dtype=np.float64)
    cos_dec = np.cos(dec)
    return np.stack([d * cos_dec * np.cos(ra), d * cos_dec * np.sin(ra), d * np.sin(dec)], axis=-1)


def ra_hours_to_degrees(ra_hours: ArrayLike) -> NDArray[np.float64]:
    """Right ascension in hours → degrees. The sky turns 360° in 24 h, so 1 h = 15°.
    (HYG stores RA in hours; Gaia, SIMBAD and the Exoplanet Archive use degrees.)"""
    return np.asarray(ra_hours, dtype=np.float64) * 15.0
