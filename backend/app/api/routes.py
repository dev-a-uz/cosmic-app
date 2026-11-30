"""HTTP endpoints. Thin: they parse input, call services and the pure math, and shape the output."""

from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.api import convert
from app.api.models import (
    CelestialObject,
    CompareItem,
    CompareResponse,
    DistanceResponse,
    DistanceUncertainty,
    LightTravel,
    ObjectRef,
    SearchHit,
    SolarSystemBody,
    SolarSystemResponse,
)
from app.astro import distance as dist
from app.astro.physical import mass_in, radius_in
from app.data.repository import DataNotBuilt, ObjectRow, SqliteRepository
from app.services import horizons, search
from app.services.horizons import BODIES, HorizonsUnavailable, Positions

router = APIRouter()


@dataclass
class Services:
    """What routes need from outside. `create_app` builds the real one; tests pass fakes."""

    open_repository: object  # Callable[[], ContextManager[SqliteRepository]]
    horizons_fetch: horizons.Fetcher
    simbad_resolve: object | None  # simbad.Resolver | None
    today: object  # Callable[[], date]


def get_services(request: Request) -> Services:
    return request.app.state.services


def get_repo(services: Annotated[Services, Depends(get_services)]) -> Iterator[SqliteRepository]:
    try:
        with services.open_repository() as repo:
            yield repo
    except DataNotBuilt as error:
        raise HTTPException(503, str(error)) from error


Repo = Annotated[SqliteRepository, Depends(get_repo)]
Svc = Annotated[Services, Depends(get_services)]


def _row_or_404(repo: SqliteRepository, object_id: str) -> ObjectRow:
    row = repo.get(object_id)
    if row is None:
        raise HTTPException(404, f"No object with id '{object_id}'")
    return row


def _positions(repo: SqliteRepository, svc: Services, day: date) -> Positions | None:
    try:
        return horizons.positions_for(day, repo, svc.horizons_fetch)
    except HorizonsUnavailable:
        return None


# --- endpoints ---------------------------------------------------------------------------------


@router.get("/search", response_model=list[SearchHit], tags=["objects"])
def search_objects(
    repo: Repo,
    svc: Svc,
    q: Annotated[str, Query(min_length=1, max_length=100, description="Name or catalogue id")],
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> list[SearchHit]:
    """Typo-tolerant search over names, aliases and catalogue IDs (HIP, HD, HR, Gliese, Gaia),
    with SIMBAD as a fallback for names we don't list."""
    hits = search.search(repo, repo, q, limit=limit, resolver=svc.simbad_resolve)
    return [
        SearchHit(
            id=h.object["id"],
            name=h.object["name"],
            kind=h.object["kind"],
            matched_alias=h.matched_alias,
            score=h.score,
            via=h.via,
            apparent_mag=h.object["apparent_mag"],
            distance_pc=h.object["distance_pc"],
        )
        for h in hits
    ]


@router.get("/objects/{object_id:path}", response_model=CelestialObject, tags=["objects"])
def get_object(repo: Repo, svc: Svc, object_id: str) -> CelestialObject:
    """Everything we know about one object, with the source of every field.
    Solar System bodies include today's position from JPL Horizons (null if unavailable)."""
    row = _row_or_404(repo, object_id)
    position = None
    if convert.is_solar_system_body(object_id):
        positions = _positions(repo, svc, svc.today())
        position = convert.position_model(object_id, positions) if positions else None
    return convert.object_model(row, repo.aliases(object_id), position)


@router.get("/distance", response_model=DistanceResponse, tags=["distance"])
def get_distance(
    repo: Repo,
    svc: Svc,
    a: Annotated[str, Query(description="Object id, e.g. star:hip:70890")],
    b: Annotated[str, Query(description="Object id, e.g. star:hip:71683")],
    on: Annotated[
        date | None, Query(alias="date", description="For planet positions; default today")
    ] = None,
) -> DistanceResponse:
    """Distance between two objects: auto-chosen unit, Monte Carlo uncertainty, light-travel time."""
    row_a, row_b = _row_or_404(repo, a), _row_or_404(repo, b)
    day = on or svc.today()
    notices: list[str] = []
    positions = None
    if convert.is_solar_system_body(a) or convert.is_solar_system_body(b):
        positions = _positions(repo, svc, day)
        if positions is None:
            raise HTTPException(503, "Planet positions unavailable: JPL Horizons is unreachable")
        if positions.stale:
            notices.append(
                "JPL Horizons is unreachable; planet positions are from an older cached answer."
            )
    loc_a, loc_b = convert.location(row_a, positions), convert.location(row_b, positions)
    result = dist.distance_between(loc_a, loc_b)
    if result is None:
        unknown = [
            r["name"] for r, loc in ((row_a, loc_a), (row_b, loc_b)) if loc.nominal_xyz() is None
        ]
        raise HTTPException(422, f"Distance unknown for: {', '.join(unknown)}")

    unit = dist.default_unit(result.distance_pc)
    uncertainty, note = None, None
    if result.uncertainty is not None:
        u = result.uncertainty
        uncertainty = DistanceUncertainty(
            minus=dist.convert_pc(u.minus_pc, unit),
            plus=dist.convert_pc(u.plus_pc, unit),
            minus_pc=u.minus_pc,
            plus_pc=u.plus_pc,
            median_pc=u.median_pc,
            samples=u.samples,
            rejected_samples=u.rejected_samples,
        )
    else:
        missing = [r["name"] for r, loc in ((row_a, loc_a), (row_b, loc_b)) if not loc.has_error()]
        note = f"Uncertainty unknown: no measurement error for {', '.join(missing)}."

    observed_year = day.year + (day.timetuple().tm_yday - 0.5) / 365.25
    xyz_a, xyz_b = loc_a.nominal_xyz(), loc_b.nominal_xyz()
    return DistanceResponse(
        a=ObjectRef(id=a, name=row_a["name"], kind=row_a["kind"]),
        b=ObjectRef(id=b, name=row_b["name"], kind=row_b["kind"]),
        date=day.isoformat(),
        value=dist.convert_pc(result.distance_pc, unit),
        unit=unit.value,
        values={u.value: v for u, v in dist.all_units(result.distance_pc).items()},
        distance_pc=result.distance_pc,
        uncertainty=uncertainty,
        uncertainty_note=note,
        low_confidence=bool(row_a["distance_low_confidence"] or row_b["distance_low_confidence"]),
        light_travel=LightTravel(
            seconds=dist.light_travel_seconds(result.distance_pc),
            years=dist.light_travel_years(result.distance_pc),
            departed_year=dist.light_departure_year(result.distance_pc, observed_year),
        ),
        line_pc=(tuple(xyz_a.tolist()), tuple(xyz_b.tolist())),
        notices=notices,
    )


@router.get("/compare", response_model=CompareResponse, tags=["objects"])
def compare(
    repo: Repo,
    ids: Annotated[str, Query(description="2–4 comma-separated object ids")],
) -> CompareResponse:
    """Objects side by side, with sizes and masses in common units so the comparison is fair."""
    id_list = [i.strip() for i in ids.split(",") if i.strip()]
    if not 2 <= len(id_list) <= 4:
        raise HTTPException(422, "Give between 2 and 4 object ids")
    items = []
    for object_id in id_list:
        row = _row_or_404(repo, object_id)
        r, ru, m, mu = row["radius_value"], row["radius_unit"], row["mass_value"], row["mass_unit"]
        items.append(
            CompareItem(
                object=convert.object_model(row, repo.aliases(object_id)),
                radius_km=radius_in(r, ru, "km") if r is not None and ru else None,
                radius_earth=radius_in(r, ru, "earth_radius") if r is not None and ru else None,
                radius_solar=radius_in(r, ru, "solar_radius") if r is not None and ru else None,
                mass_kg=mass_in(m, mu, "kg") if m is not None and mu else None,
                mass_earth=mass_in(m, mu, "earth_mass") if m is not None and mu else None,
                mass_solar=mass_in(m, mu, "solar_mass") if m is not None and mu else None,
                temperature_k=row["temperature_k"],
            )
        )
    return CompareResponse(items=items)


@router.get("/solar-system", response_model=SolarSystemResponse, tags=["distance"])
def solar_system(
    repo: Repo,
    svc: Svc,
    on: Annotated[date | None, Query(alias="date", description="Default: today (UTC)")] = None,
) -> SolarSystemResponse:
    """Heliocentric positions of the planets, the Moon and Pluto from JPL Horizons (cached 24 h)."""
    day = on or svc.today()
    positions = _positions(repo, svc, day)
    if positions is None:
        raise HTTPException(503, "JPL Horizons is unreachable and nothing is cached for this date")
    rows = repo.get_many(list(BODIES))
    earth = positions.xyz_au.get("planet:sol:earth")
    bodies = []
    for object_id in BODIES:
        position = convert.position_model(object_id, positions)
        if position is None or object_id not in rows:
            continue
        au = positions.xyz_au[object_id]
        from_earth = (
            sum((p - e) ** 2 for p, e in zip(au, earth, strict=True)) ** 0.5 if earth else None
        )
        row = rows[object_id]
        bodies.append(
            SolarSystemBody(
                id=object_id,
                name=row["name"],
                kind=row["kind"],
                position=position,
                distance_from_earth_au=from_earth,
            )
        )
    notices = (
        ["JPL Horizons is unreachable; showing an older cached answer."] if positions.stale else []
    )
    return SolarSystemResponse(
        date=day.isoformat(), bodies=bodies, stale=positions.stale, notices=notices
    )


def today_utc() -> date:
    return datetime.now(UTC).date()
