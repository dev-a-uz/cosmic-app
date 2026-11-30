"""Mass and radius unit conversions, so comparisons are fair (spec 6.1, "Comparison").

All reference values are the IAU 2015 Resolution B3 nominal values (the same ones astropy uses):
"""

from typing import Final

NOMINAL_EARTH_EQUATORIAL_RADIUS_KM: Final = 6_378.1
NOMINAL_SOLAR_RADIUS_KM: Final = 695_700.0
#: Masses: IAU gives GM (known far more precisely than G); dividing by G (CODATA 2018) gives kg.
EARTH_MASS_KG: Final = 5.972_167_867_791_379e24  # GM_earth / G
SOLAR_MASS_KG: Final = 1.988_409_870_698_051e30  # GM_sun / G

RADIUS_KM: Final = {
    "km": 1.0,
    "earth_radius": NOMINAL_EARTH_EQUATORIAL_RADIUS_KM,
    "solar_radius": NOMINAL_SOLAR_RADIUS_KM,
}
MASS_KG: Final = {"kg": 1.0, "earth_mass": EARTH_MASS_KG, "solar_mass": SOLAR_MASS_KG}


def radius_in(value: float, from_unit: str, to_unit: str) -> float:
    """e.g. radius_in(1.0, 'solar_radius', 'earth_radius') ≈ 109.1"""
    return value * RADIUS_KM[from_unit] / RADIUS_KM[to_unit]


def mass_in(value: float, from_unit: str, to_unit: str) -> float:
    """e.g. mass_in(1.0, 'solar_mass', 'earth_mass') ≈ 332 946"""
    return value * MASS_KG[from_unit] / MASS_KG[to_unit]
