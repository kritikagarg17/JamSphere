"""SQLAlchemy model for places. One column per place field, so the database mirrors places.json.

place_to_row() and row_to_place() convert both ways; row_to_place(place_to_row(p)) == p.
"""
from datetime import date
from typing import Any, Optional

from sqlalchemy import JSON, Boolean, Date, Double, Integer, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class Place(Base):
    __tablename__ = "places"
    __table_args__ = {"mysql_charset": "utf8mb4", "mysql_collate": "utf8mb4_unicode_ci"}

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    source_id: Mapped[Optional[str]] = mapped_column(String(50))
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[Optional[Any]] = mapped_column(JSON)
    tags: Mapped[Optional[Any]] = mapped_column(JSON)
    description: Mapped[Optional[str]] = mapped_column(Text)
    # DOUBLE, not FLOAT: MySQL FLOAT is single precision and would change coordinates.
    lat: Mapped[Optional[float]] = mapped_column(Double)
    lng: Mapped[Optional[float]] = mapped_column(Double)
    altitude_m: Mapped[Optional[int]] = mapped_column(Integer)
    area: Mapped[Optional[str]] = mapped_column(String(100))
    opening_hours: Mapped[Optional[Any]] = mapped_column(JSON)
    access: Mapped[Optional[str]] = mapped_column(String(20))
    closed_days: Mapped[Optional[Any]] = mapped_column(JSON)
    avg_visit_minutes: Mapped[Optional[int]] = mapped_column(Integer)
    # null means the fee is unknown, which is not the same as free (0).
    entry_fee_inr: Mapped[Optional[int]] = mapped_column(Integer)
    best_season: Mapped[Optional[Any]] = mapped_column(JSON)
    avoid_season: Mapped[Optional[Any]] = mapped_column(JSON)
    kid_friendly: Mapped[Optional[bool]] = mapped_column(Boolean)
    senior_friendly: Mapped[Optional[bool]] = mapped_column(Boolean)
    walking_effort: Mapped[Optional[str]] = mapped_column(String(20))
    needs_cab: Mapped[Optional[bool]] = mapped_column(Boolean)
    local_favorite: Mapped[Optional[bool]] = mapped_column(Boolean)
    hidden_gem: Mapped[Optional[bool]] = mapped_column(Boolean)
    iconic: Mapped[Optional[bool]] = mapped_column(Boolean)
    visitor_tip: Mapped[Optional[str]] = mapped_column(Text)
    notes: Mapped[Optional[str]] = mapped_column(Text)
    last_verified: Mapped[Optional[date]] = mapped_column(Date)
    verified_source: Mapped[Optional[str]] = mapped_column(String(255))
    verification: Mapped[Optional[str]] = mapped_column(String(20))

    # Bookkeeping, never returned by the API.
    position: Mapped[int] = mapped_column(Integer, index=True)  # order in places.json
    extra: Mapped[Optional[Any]] = mapped_column(JSON)  # keys the schema does not know yet
    field_order: Mapped[Any] = mapped_column(JSON)  # source keys, so absent stays absent


BOOKKEEPING = {"position", "extra", "field_order"}
PLACE_FIELDS = [c.key for c in Place.__table__.columns if c.key not in BOOKKEEPING]


def place_to_row(place: dict, position: int) -> dict:
    """Column values for one place dict (from places.json)."""
    row = {f: place.get(f) for f in PLACE_FIELDS}
    if row["last_verified"] is not None:
        row["last_verified"] = date.fromisoformat(row["last_verified"])
    extra = {k: v for k, v in place.items() if k not in PLACE_FIELDS}
    row.update(position=position, extra=extra or None, field_order=list(place))
    return row


def row_to_place(row: Place) -> dict:
    """The place dict exactly as places.json holds it: same keys, same order, same values."""
    values = {f: getattr(row, f) for f in PLACE_FIELDS}
    if values["last_verified"] is not None:
        values["last_verified"] = values["last_verified"].isoformat()
    values.update(row.extra or {})
    return {k: values.get(k) for k in row.field_order}
