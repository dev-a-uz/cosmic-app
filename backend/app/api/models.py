"""Response models (the spec section 4 data model, plus what the decisions since then added).

These are also the OpenAPI schema at /docs, from which the frontend's TypeScript types are generated.
Every optional field is `null` when unknown, never 0.
"""

from typing import Literal

from pydantic import BaseModel, Field

Kind = Literal["star", "planet", "dwarf_planet", "moon", "exoplanet"]
DistanceSource = Literal[
    "gaia_dr4", "gaia_dr3", "hipparcos_2007", "hyg", "exoplanet_archive", "jpl_horizons"
]
UnitName = Literal["km", "au", "ly", "pc"]


class SourceRef(BaseModel):
    field: str = Field(description="Which field this is about, e.g. 'distance' or 'mass'")
    source: str = Field(description="Where the value came from, e.g. 'hipparcos_2007'")


class Quantity(BaseModel):
    value: float
    unit: str = Field(description="e.g. 'solar_mass', 'earth_mass', 'solar_radius', 'earth_radius'")
    kind: str | None = Field(
        None,
        description="What the number means: 'mass', 'minimum_mass' (M·sin i), 'calculated_mass' "
        "(from a mass–radius model, not measured), 'radius', 'calculated_radius'",
    )
    err_plus: float | None = None
    err_minus: float | None = None
    reference_url: str | None = Field(None, description="Link to the paper, for literature values")


class Position(BaseModel):
    """Position of a Solar System body on a date (review item B5: kept separate from the object,
    because it changes)."""

    xyz_au: tuple[float, float, float]
    xyz_pc: tuple[float, float, float]
    epoch: str = Field(description="ISO date, 00:00 TDB")
    frame: Literal["heliocentric ICRF, equatorial axes"] = "heliocentric ICRF, equatorial axes"
    source: Literal["jpl_horizons"] = "jpl_horizons"
    stale: bool = Field(
        False, description="True if Horizons was down and this is an older cached answer"
    )


class CelestialObject(BaseModel):
    id: str = Field(examples=["star:hip:32349"])
    kind: Kind
    name: str
    aliases: list[str]
    ra_deg: float | None = Field(None, description="ICRS, J2000")
    dec_deg: float | None = None
    distance_pc: float | None = Field(None, description="From the Sun; null = unknown")
    distance_err_pc: float | None = None
    distance_source: DistanceSource | None = None
    distance_low_confidence: bool = Field(
        False, description="True when the parallax signal-to-noise is ≤ 5, or no error is known"
    )
    parallax_mas: float | None = None
    parallax_err_mas: float | None = None
    xyz_pc: tuple[float, float, float] | None = Field(
        None, description="Heliocentric, ICRS axes. Stars only; see `position` for planets"
    )
    position: Position | None = None
    mass: Quantity | None = None
    radius: Quantity | None = None
    temperature_k: float | None = None
    temperature_kind: str | None = Field(None, description="e.g. 'equilibrium' for exoplanets")
    spectral_type: str | None = None
    apparent_mag: float | None = None
    absolute_mag: float | None = None
    color_bv: float | None = None
    host_id: str | None = None
    extra: dict[str, object] = {}
    sources: list[SourceRef]


class SearchHit(BaseModel):
    id: str
    name: str
    kind: Kind
    matched_alias: str
    score: float = Field(description="0–100, higher is a closer match")
    via: Literal["exact", "prefix", "fuzzy", "simbad"]
    apparent_mag: float | None = None
    distance_pc: float | None = None


class ObjectRef(BaseModel):
    id: str
    name: str
    kind: Kind


class DistanceUncertainty(BaseModel):
    minus: float = Field(description="In `unit`: value − minus is the 16th percentile")
    plus: float = Field(description="In `unit`: value + plus is the 84th percentile")
    minus_pc: float
    plus_pc: float
    median_pc: float
    samples: int
    rejected_samples: int = Field(description="Monte Carlo draws with parallax ≤ 0, left out")
    method: Literal["monte_carlo_parallax"] = "monte_carlo_parallax"


class LightTravel(BaseModel):
    seconds: float
    years: float
    departed_year: float = Field(
        description="When the light arriving now left (decimal year; ≤ 0 means BCE, astronomical "
        "year numbering)"
    )


class DistanceResponse(BaseModel):
    a: ObjectRef
    b: ObjectRef
    date: str = Field(description="Date used for Solar System positions and light-travel year")
    value: float = Field(description="Distance in `unit`")
    unit: UnitName = Field(
        description="Chosen automatically: km near Earth, AU in the Solar System, ly beyond"
    )
    values: dict[UnitName, float]
    distance_pc: float
    uncertainty: DistanceUncertainty | None = Field(
        None, description="null when an input has no known error (e.g. a HYG-only distance)"
    )
    uncertainty_note: str | None = None
    low_confidence: bool
    light_travel: LightTravel
    line_pc: tuple[tuple[float, float, float], tuple[float, float, float]] = Field(
        description="End points for drawing the line in the 3D map"
    )
    notices: list[str] = []


class CompareItem(BaseModel):
    object: CelestialObject
    radius_km: float | None
    radius_earth: float | None
    radius_solar: float | None
    mass_kg: float | None
    mass_earth: float | None
    mass_solar: float | None
    temperature_k: float | None


class CompareResponse(BaseModel):
    items: list[CompareItem]


class SolarSystemBody(BaseModel):
    id: str
    name: str
    kind: Kind
    position: Position
    distance_from_earth_au: float | None


class SolarSystemResponse(BaseModel):
    date: str
    bodies: list[SolarSystemBody]
    stale: bool
    notices: list[str] = []
