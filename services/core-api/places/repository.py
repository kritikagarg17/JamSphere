"""Data access for places. Routes depend only on list() and get(), so storage can change.

make_repository() picks the backend from DATA_BACKEND: json (default) or mysql (uses DATABASE_URL).
"""
import json
import os
from pathlib import Path
from typing import Optional, Protocol

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from .models import Place, row_to_place

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "places.json"


class PlaceRepository(Protocol):
    def list(self) -> list[dict]: ...

    def get(self, place_id: str) -> Optional[dict]: ...


class JsonPlaceRepository:
    """Reads places from a JSON file (a list of place objects)."""

    def __init__(self, path=DEFAULT_PATH):
        self.path = Path(path)

    def list(self) -> list[dict]:
        if not self.path.exists():
            return []
        with open(self.path, encoding="utf-8") as f:
            return json.load(f)

    def get(self, place_id: str) -> Optional[dict]:
        return next((p for p in self.list() if p.get("id") == place_id), None)


class InMemoryPlaceRepository:
    """Repository over a list already in memory. Used by tests."""

    def __init__(self, places: list[dict]):
        self._places = list(places)

    def list(self) -> list[dict]:
        return list(self._places)

    def get(self, place_id: str) -> Optional[dict]:
        return next((p for p in self._places if p.get("id") == place_id), None)


class SqlPlaceRepository:
    """Reads places from the places table (MySQL in production, any SQLAlchemy engine in tests)."""

    def __init__(self, engine):
        self.engine = engine

    def list(self) -> list[dict]:
        with Session(self.engine) as session:
            rows = session.scalars(select(Place).order_by(Place.position, Place.id))
            return [row_to_place(r) for r in rows]

    def get(self, place_id: str) -> Optional[dict]:
        with Session(self.engine) as session:
            row = session.get(Place, place_id)
            return row_to_place(row) if row is not None else None


BACKENDS = ("json", "mysql")


def make_engine(url: str):
    # pre_ping and recycle stop MySQL's idle timeout from breaking pooled connections.
    return create_engine(url, pool_pre_ping=True, pool_recycle=3600)


def make_repository(env=os.environ) -> PlaceRepository:
    backend = (env.get("DATA_BACKEND") or "json").strip().lower()
    if backend not in BACKENDS:
        raise ValueError(f"DATA_BACKEND must be one of {', '.join(BACKENDS)}, got '{backend}'")
    if backend == "json":
        return JsonPlaceRepository()
    url = env.get("DATABASE_URL")
    if not url:
        raise ValueError("DATA_BACKEND=mysql needs DATABASE_URL")
    return SqlPlaceRepository(make_engine(url))
