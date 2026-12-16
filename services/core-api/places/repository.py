"""Data access for places. Routes depend only on list() and get(), so storage can change."""
import json
from pathlib import Path
from typing import Optional, Protocol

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
