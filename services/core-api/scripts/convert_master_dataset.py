"""Convert the master dataset (metadata + places) into data/places.json in the JamSphere schema.

Usage: python scripts/convert_master_dataset.py master.json [out.json]
Every converted place is marked verification="unverified" until the developer checks it.
"""
import json
import re
import sys
from pathlib import Path

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
SLOT = re.compile(r"^(\d\d:\d\d)-(\d\d:\d\d)$")
issues = []


def slug(name, used):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    base, n = s, 2
    while s in used:
        s, n = f"{base}-{n}", n + 1
    used.add(s)
    return s


def months(text, pid, field):
    if text is None or str(text).strip().lower() in ("", "n/a") or str(text).strip().lower().startswith("none"):
        return []
    t = str(text).strip().lower()
    if "year" in t:
        return list(MONTHS)
    found = re.findall(r"([a-z]{3})[a-z]*\s*-\s*([a-z]{3})", t)
    if not found:
        issues.append(f"{pid}: cannot parse {field} '{text}'")
        return None
    out = []
    for a, b in found:
        if a not in MONTHS or b not in MONTHS:
            issues.append(f"{pid}: cannot parse {field} '{text}'")
            return None
        i = MONTHS.index(a)
        while True:
            if MONTHS[i] not in out:
                out.append(MONTHS[i])
            if MONTHS[i] == b:
                break
            i = (i + 1) % 12
    return out


def hours(h, pid):
    result, notes, access = {}, [], "regular"
    for d in DAYS:
        v = (h or {}).get(d)
        if v is None:
            issues.append(f"{pid}: no hours for {d}")
            result[d] = []
            continue
        low = str(v).strip().lower()
        if low == "closed":
            result[d] = []
        elif "exterior" in low:
            result[d] = []
            access = "exterior_only"
        elif "event" in low:
            result[d] = []
            access = "event_based"
        else:
            slots = []
            for part in str(v).split(","):
                part = part.strip().replace("24:00", "23:59")
                if SLOT.match(part):
                    slots.append(part)
                else:
                    issues.append(f"{pid}: unparsed hours '{v}' on {d}")
            result[d] = slots
    return result, notes, access


def convert(master):
    used, out = set(), []
    for p in master["places"]:
        pid = p["place_id"]
        oh, notes, access = hours(p.get("hours"), pid)
        kids, seniors = p.get("suits_kids"), p.get("suits_seniors")
        if kids not in ("Yes", None):
            notes.append(f"Kids: {kids}")
        if seniors not in ("Yes", None):
            notes.append(f"Seniors: {seniors}")
        sched = p.get("closed_dates_notes")
        if sched and sched.strip().lower() != "none":
            notes.append(sched.strip())
        vibe = p.get("vibe_status")
        out.append({
            "id": slug(p["name"], used),
            "source_id": pid,
            "name": p["name"],
            "category": [p["category"].lower()],
            "tags": p.get("tags") or [],
            "description": p.get("description") or "",
            "lat": p["latitude"],
            "lng": p["longitude"],
            "altitude_m": p.get("altitude_m"),
            "area": p.get("area_locality") or "Jamshedpur",
            "opening_hours": oh,
            "access": access,
            "closed_days": [d for d in DAYS if oh[d] == []] if access == "regular" else [],
            "avg_visit_minutes": p.get("usual_visit_mins"),
            "entry_fee_inr": p.get("entry_fee_inr"),
            "best_season": months(p.get("best_months"), pid, "best_months"),
            "avoid_season": months(p.get("months_to_avoid"), pid, "months_to_avoid"),
            "kid_friendly": kids in ("Yes", "With Supervision"),
            "senior_friendly": seniors == "Yes",
            "walking_effort": {"Minimal": "low", "Light": "low", "Moderate": "medium", "Heavy": "high"}.get(p.get("walking_needed")),
            "needs_cab": p.get("cab_needed") in ("Yes", "Recommended"),
            "local_favorite": vibe == "Local Favorite",
            "hidden_gem": vibe == "Hidden Gem",
            "iconic": vibe == "Iconic Landmark",
            "visitor_tip": p.get("practical_tip"),
            "notes": "; ".join(notes) or None,
            "last_verified": p.get("last_checked"),
            "verified_source": p.get("source_of_details") or "unknown",
            "verification": "unverified",
        })
    return out


if __name__ == "__main__":
    src = sys.argv[1]
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent.parent / "data" / "places.json"
    with open(src, encoding="utf-8") as f:
        master = json.load(f)
    places = convert(master)
    dst.write_text(json.dumps(places, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(places)} places to {dst} (master metadata says {master['metadata'].get('total_places')}).")
    for i in issues:
        print(" issue:", i)
