"""Database rows → API models, and → `Location` for the distance math."""

from app.api.models import CelestialObject, Position, Quantity, SourceRef
from app.astro.distance import Location
from app.data.repository import ObjectRow
from app.services.horizons import BODIES, Positions

SUN_ID = "star:sol"


def is_solar_system_body(object_id: str) -> bool:
    return object_id in BODIES


def position_model(object_id: str, positions: Positions) -> Position | None:
    au, pc = positions.xyz_au.get(object_id), positions.xyz_pc(object_id)
    if au is None or pc is None:
        return None
    return Position(xyz_au=au, xyz_pc=pc, epoch=positions.date.isoformat(), stale=positions.stale)


def _quantity(row: ObjectRow, field: str) -> Quantity | None:
    value, unit = row.get(f"{field}_value"), row.get(f"{field}_unit")
    if value is None or unit is None:
        return None
    extra = row["extra"]
    return Quantity(
        value=value,
        unit=unit,
        kind=extra.get(f"{field}_kind"),
        err_plus=extra.get(f"{field}_err_plus"),
        err_minus=extra.get(f"{field}_err_minus"),
        reference_url=extra.get(f"{field}_reference_url"),
    )


def object_model(
    row: ObjectRow, aliases: list[str], position: Position | None = None
) -> CelestialObject:
    xyz = (row["x_pc"], row["y_pc"], row["z_pc"]) if row.get("x_pc") is not None else None
    extra = {
        k: v
        for k, v in row["extra"].items()
        if not k.startswith(("mass_", "radius_")) and k != "temperature_kind"
    }
    return CelestialObject(
        id=row["id"],
        kind=row["kind"],
        name=row["name"],
        aliases=aliases,
        ra_deg=row["ra_deg"],
        dec_deg=row["dec_deg"],
        distance_pc=row["distance_pc"],
        distance_err_pc=row["distance_err_pc"],
        distance_source=row["distance_source"],
        distance_low_confidence=row["distance_low_confidence"],
        parallax_mas=row["parallax_mas"],
        parallax_err_mas=row["parallax_err_mas"],
        xyz_pc=xyz,
        position=position,
        mass=_quantity(row, "mass"),
        radius=_quantity(row, "radius"),
        temperature_k=row["temperature_k"],
        temperature_kind=row["extra"].get("temperature_kind"),
        spectral_type=row["spectral_type"],
        apparent_mag=row["apparent_mag"],
        absolute_mag=row["absolute_mag"],
        color_bv=row["color_bv"],
        host_id=row["host_id"],
        extra=extra,
        sources=[SourceRef(field=k, source=str(v)) for k, v in sorted(row["sources"].items())],
    )


def location(row: ObjectRow, positions: Positions | None) -> Location:
    """How well we know where this object is (see Location in app/astro/distance.py)."""
    if row["id"] == SUN_ID:
        return Location(fixed_xyz_pc=(0.0, 0.0, 0.0))
    if is_solar_system_body(row["id"]):
        xyz = positions.xyz_pc(row["id"]) if positions else None
        return Location(fixed_xyz_pc=xyz) if xyz else Location()
    if row["parallax_mas"] is not None:
        return Location(
            ra_deg=row["ra_deg"],
            dec_deg=row["dec_deg"],
            parallax_mas=row["parallax_mas"],
            parallax_err_mas=row["parallax_err_mas"],
        )
    return Location(
        ra_deg=row["ra_deg"],
        dec_deg=row["dec_deg"],
        distance_pc=row["distance_pc"],
        distance_err_pc=row["distance_err_pc"],
    )
