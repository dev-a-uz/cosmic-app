"""Distances between objects, their uncertainty, units and light-travel time (spec section 5).

Pure functions: no I/O, no clock, no global random state. The method is explained step by step in
docs/coordinates.md, and every function is cross-checked against astropy in the tests.

Method (yours, unchanged): RA, Dec, distance → Cartesian x, y, z (coordinates.py) → Euclidean norm
of the difference vector. Uncertainty: Monte Carlo over the measurement errors (approved 29 Nov:
sample the *parallax*, not the distance, and report asymmetric errors).
"""

import math
from dataclasses import dataclass
from enum import StrEnum
from typing import Final

import numpy as np
from numpy.typing import NDArray

from app.astro.coordinates import (
    MAS_PER_PC_INVERSE,
    parallax_to_distance_pc,
    spherical_to_cartesian,
)

# --- Units, derived from their definitions (so each number can be explained) ---------------------

#: Astronomical unit, exact by IAU 2012 Resolution B2.
KM_PER_AU: Final = 149_597_870.7
#: A parsec is the distance at which 1 AU subtends 1 arcsecond: 1 pc = 1 AU / tan(1″) ≈ 648000/π AU
#: (IAU 2015 Resolution B2 defines it as exactly 648000/π AU).
AU_PER_PC: Final = 648_000 / math.pi  # 206 264.806…
KM_PER_PC: Final = KM_PER_AU * AU_PER_PC
#: A light-year is how far light goes in one Julian year (365.25 days × 86 400 s) at c.
SPEED_OF_LIGHT_KM_S: Final = 299_792.458  # exact, by the definition of the metre
SECONDS_PER_JULIAN_YEAR: Final = 365.25 * 86_400
KM_PER_LY: Final = SPEED_OF_LIGHT_KM_S * SECONDS_PER_JULIAN_YEAR
LY_PER_PC: Final = KM_PER_PC / KM_PER_LY  # 3.261 56…


class Unit(StrEnum):
    KM = "km"
    AU = "au"
    LY = "ly"
    PC = "pc"


_KM_PER_UNIT: Final = {Unit.KM: 1.0, Unit.AU: KM_PER_AU, Unit.LY: KM_PER_LY, Unit.PC: KM_PER_PC}

#: Below this, kilometres: comfortably covers the Earth–Moon distance (~0.0026 AU).
KM_LIMIT_AU: Final = 0.01
#: Below this, astronomical units: the Solar System out to the inner Oort cloud, and also wide
#: binaries such as Proxima–Alpha Centauri (~13 000 AU). Above it, light-years.
AU_LIMIT_AU: Final = 50_000.0


def convert_pc(distance_pc: float, unit: Unit) -> float:
    """A distance in parsecs, expressed in `unit`."""
    return distance_pc * KM_PER_PC / _KM_PER_UNIT[unit]


def all_units(distance_pc: float) -> dict[Unit, float]:
    return {unit: convert_pc(distance_pc, unit) for unit in Unit}


def default_unit(distance_pc: float) -> Unit:
    """km inside Earth–Moon range, AU inside the Solar System, light-years beyond (spec 5.6)."""
    au = convert_pc(distance_pc, Unit.AU)
    if au < KM_LIMIT_AU:
        return Unit.KM
    if au < AU_LIMIT_AU:
        return Unit.AU
    return Unit.LY


# --- Distance between two points -------------------------------------------------------------


def euclidean_distance(a: NDArray[np.float64], b: NDArray[np.float64]) -> NDArray[np.float64]:
    """|r_A − r_B| = √((x_A−x_B)² + (y_A−y_B)² + (z_A−z_B)²), along the last axis.
    Works for single points (shape (3,)) and for arrays of samples (shape (n, 3))."""
    diff = np.asarray(a, dtype=np.float64) - np.asarray(b, dtype=np.float64)
    return np.sqrt(np.sum(diff * diff, axis=-1))


# --- Where an object is, and how well we know it -----------------------------------------------


@dataclass(frozen=True)
class Location:
    """Everything the distance calculation needs to know about one object.

    Exactly one way of knowing the distance applies:
    - `fixed_xyz_pc`: position known with negligible error (the Sun at the origin; Solar System
      bodies from JPL Horizons, accurate to kilometres).
    - `parallax_mas` (+ error): a star measured by Gaia or Hipparcos. The error is in parallax.
    - `distance_pc` (+ optional error): a distance given directly (Exoplanet Archive; HYG, which
      gives no error).
    """

    ra_deg: float | None = None
    dec_deg: float | None = None
    parallax_mas: float | None = None
    parallax_err_mas: float | None = None
    distance_pc: float | None = None
    distance_err_pc: float | None = None
    fixed_xyz_pc: tuple[float, float, float] | None = None

    def nominal_xyz(self) -> NDArray[np.float64] | None:
        """Best-estimate position, or None if the distance is unknown (never a fake 0)."""
        if self.fixed_xyz_pc is not None:
            return np.asarray(self.fixed_xyz_pc, dtype=np.float64)
        if self.ra_deg is None or self.dec_deg is None:
            return None
        if self.parallax_mas is not None:
            d = float(parallax_to_distance_pc(self.parallax_mas))
        elif self.distance_pc is not None:
            d = self.distance_pc
        else:
            return None
        if not math.isfinite(d) or d <= 0:
            return None
        return spherical_to_cartesian(self.ra_deg, self.dec_deg, d)

    def has_error(self) -> bool:
        if self.fixed_xyz_pc is not None:
            return True  # "error" is zero, which is known
        if self.parallax_mas is not None:
            return self.parallax_err_mas is not None and self.parallax_err_mas > 0
        return self.distance_err_pc is not None and self.distance_err_pc > 0


@dataclass(frozen=True)
class Uncertainty:
    """A 68% interval around the nominal value: value −minus / +plus (the 16th–84th percentile,
    which for a normal distribution is ±1σ). Asymmetric, because 1/parallax is skewed."""

    median_pc: float
    minus_pc: float
    plus_pc: float
    samples: int
    rejected_samples: int  # draws with parallax ≤ 0 (no physical distance), left out

    @property
    def symmetric_pc(self) -> float:
        return (self.minus_pc + self.plus_pc) / 2


@dataclass(frozen=True)
class DistanceResult:
    distance_pc: float
    uncertainty: Uncertainty | None  # None = can't be estimated (an input has no known error)


DEFAULT_SAMPLES: Final = 1_000  # spec section 5.5
DEFAULT_SEED: Final = 2026  # fixed: the same question always gives the same answer


def _sample_xyz(loc: Location, n: int, rng: np.random.Generator) -> tuple[NDArray, int]:
    """n random positions consistent with the measurement, and how many draws were rejected.

    Why sample the parallax: the error a telescope reports is Gaussian in parallax, not in
    distance. Drawing p ~ N(p, σ_p) and taking 1000/p reproduces the real, skewed spread of
    possible distances (far tails are longer than near ones).
    """
    if loc.fixed_xyz_pc is not None:
        return np.broadcast_to(np.asarray(loc.fixed_xyz_pc, dtype=np.float64), (n, 3)), 0
    if loc.parallax_mas is not None:
        p = rng.normal(loc.parallax_mas, loc.parallax_err_mas or 0.0, n)
        valid = p > 0  # a draw at or below zero parallax has no distance: reject it
        d = MAS_PER_PC_INVERSE / p[valid]
    else:
        d = rng.normal(loc.distance_pc, loc.distance_err_pc or 0.0, n)
        valid = d > 0
        d = d[valid]
    direction = spherical_to_cartesian(loc.ra_deg, loc.dec_deg, 1.0)  # unit vector to the object
    rejected = int(n - valid.sum())
    xyz = d[:, None] * direction[None, :]
    # Keep array lengths equal for A and B: refill rejected draws by repeating valid ones.
    # (Rejections only happen for weak parallaxes, which are already flagged low-confidence.)
    if rejected and len(xyz):
        xyz = xyz[np.resize(np.arange(len(xyz)), n)]
    return xyz, rejected


def distance_between(
    a: Location, b: Location, *, samples: int = DEFAULT_SAMPLES, seed: int = DEFAULT_SEED
) -> DistanceResult | None:
    """Distance from A to B in parsecs, with a Monte Carlo uncertainty when both errors are known.

    Returns None if either position is unknown: a missing distance is never treated as 0.
    """
    xyz_a, xyz_b = a.nominal_xyz(), b.nominal_xyz()
    if xyz_a is None or xyz_b is None:
        return None
    nominal = float(euclidean_distance(xyz_a, xyz_b))
    if not (a.has_error() and b.has_error()):
        return DistanceResult(nominal, None)
    if a.fixed_xyz_pc is not None and b.fixed_xyz_pc is not None:
        return DistanceResult(nominal, Uncertainty(nominal, 0.0, 0.0, 0, 0))

    rng = np.random.default_rng(seed)
    sa, rej_a = _sample_xyz(a, samples, rng)
    sb, rej_b = _sample_xyz(b, samples, rng)
    if len(sa) == 0 or len(sb) == 0:
        return DistanceResult(nominal, None)
    d = euclidean_distance(sa, sb)
    p16, p50, p84 = np.percentile(d, [16, 50, 84])
    return DistanceResult(
        nominal,
        Uncertainty(
            median_pc=float(p50),
            minus_pc=max(0.0, nominal - float(p16)),
            plus_pc=max(0.0, float(p84) - nominal),
            samples=samples,
            rejected_samples=rej_a + rej_b,
        ),
    )


# --- Light-travel time -----------------------------------------------------------------------


def light_travel_seconds(distance_pc: float) -> float:
    """How long light takes to cross this distance: t = d / c."""
    return distance_pc * KM_PER_PC / SPEED_OF_LIGHT_KM_S


def light_travel_years(distance_pc: float) -> float:
    """In Julian years. Equal to the distance in light-years, by the definition of a light-year."""
    return convert_pc(distance_pc, Unit.LY)


def light_departure_year(distance_pc: float, observed_year: float) -> float:
    """The (decimal) year when the light we see in `observed_year` left the object.
    'Light from this star left it in 1782' (spec 5.7). Negative = BCE (astronomical year count:
    year 0 = 1 BCE)."""
    return observed_year - light_travel_years(distance_pc)
