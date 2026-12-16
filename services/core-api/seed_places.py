"""Load data/places.json into the places table. Safe to re-run: rows are matched by id and updated.

Runs validate_places first and writes nothing if it reports any error. Rows whose id is no longer in
the file are kept and listed as a warning, never deleted.

Usage: DATABASE_URL=mysql+pymysql://... python seed_places.py [path/to/places.json]
"""
import json
import os
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from places.models import Base, Place, place_to_row
from places.repository import make_engine
from validate_places import DEFAULT_PATH, validate_places


class SeedRefused(Exception):
    def __init__(self, errors):
        super().__init__(f"{len(errors)} validation error(s)")
        self.errors = errors


def seed(engine, places: list[dict]) -> dict:
    """Validate, then upsert every place in one transaction. Returns counts and stale ids."""
    errors, _ = validate_places(places)
    if errors:
        raise SeedRefused(errors)
    Base.metadata.create_all(engine)
    with Session(engine) as session, session.begin():
        existing = set(session.scalars(select(Place.id)))
        for position, place in enumerate(places):
            session.merge(Place(**place_to_row(place, position)))
    ids = {p["id"] for p in places}
    return {
        "inserted": len(ids - existing),
        "updated": len(ids & existing),
        "stale": sorted(existing - ids),
    }


def main(argv=None, env=os.environ) -> int:
    argv = sys.argv[1:] if argv is None else argv
    path = argv[0] if argv else DEFAULT_PATH
    url = env.get("DATABASE_URL")
    if not url:
        print("DATABASE_URL is not set.")
        return 2
    with open(path, encoding="utf-8") as f:
        places = json.load(f)
    try:
        result = seed(make_engine(url), places)
    except SeedRefused as e:
        print(f"Refusing to seed: {len(e.errors)} validation error(s). Nothing was written.")
        for err in e.errors:
            print(f" - {err}")
        return 1
    print(f"Seeded {len(places)} places: {result['inserted']} inserted, {result['updated']} updated.")
    if result["stale"]:
        print(f" warning: {len(result['stale'])} row(s) not in the file were kept: "
              + ", ".join(result["stale"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
