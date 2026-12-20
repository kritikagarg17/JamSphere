"""Run the four planner scenarios in docs/scenarios.md against a running core-api and print the results.

Standard library only. It calls the same endpoints the frontend calls (POST /api/parse-query and
POST /api/itinerary) and prints what came back as Markdown, without rounding or editing any value.

    python scripts/run_scenarios.py                      # core-api on http://localhost:5000, date = tomorrow (IST)
    python scripts/run_scenarios.py --base http://localhost:5000 --date 2026-12-21 --json-dir /tmp/scenarios
"""
import argparse
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
HINGLISH = "Kal subah 9 baje pahunchenge, bachche ke saath, shaam 6 baje tak, park aur khana"
DEFAULT_ZONE = "Tatanagar Station"  # frontend/src/lib/planForm.ts DEFAULT_ZONE
DEFAULT_MAX_STOPS = 6               # frontend/src/lib/planForm.ts MAX_STOPS.default


def post(base, path, body):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)


def plan_body(date, start, end, group, interests, zone=DEFAULT_ZONE, exclude=None):
    body = {"date": date, "start_time": start, "end_time": end, "start_zone": zone, "group": group,
            "interests": interests, "max_stops": DEFAULT_MAX_STOPS}
    if exclude:
        body["exclude_ids"] = exclude
    return body


def money(r):
    return "null" if r is None else f"₹{r['low']}–{r['high']}"


def cell(v):
    return "null" if v is None else str(v).replace("|", "\\|")


def render_plan(status, data):
    out = [f"HTTP {status}"]
    if status != 200:
        out.append("```json\n" + json.dumps(data, indent=2, ensure_ascii=False) + "\n```")
        return "\n\n".join(out)
    it = data["itinerary"]
    out.append(
        f"- {it['weekday']} {it['date']}, window {it['start']}–{it['end']}, suggested departure "
        f"{it['suggested_departure']}, finish {it['finish']} back at {it['end_zone']}\n"
        f"- Total travel (high): {it['travel_minutes_high']} min; total fare: {money(it['total_fare_inr'])}\n"
        f"- source: `{data['source']}`, fallback_reason: `{data['fallback_reason']}`, why_fallback: "
        f"`{data['why_fallback']}`\n"
        f"- verification_mix: `{json.dumps(data['verification_mix'])}`; filtered_counts: "
        f"`{json.dumps(data['filtered_counts'])}`")
    rows = ["| # | Kind | Place | Zone | Arrive | Wait | Visit | Depart | Open | Fee ₹ | Access | Verification "
            "(last_verified) | Why (source) |", "|" + "---|" * 13]
    for s in it["stops"]:
        why = s.get("why") or {}
        rows.append("| " + " | ".join(cell(v) for v in (
            s["order"], s.get("kind", "visit"), s["name"], s["zone"], s["arrive"], f"{s['wait_minutes']} min",
            f"{s['visit_start']}, {s['visit_minutes']} min", s["depart"], s["open_window"], s["entry_fee_inr"],
            s["access"], f"{s['verification']} ({s['last_verified']})",
            f"{why.get('text')} ({why.get('source')})" if why else None)) + " |")
    out.append("\n".join(rows))
    legs = ["| Leg | From → To | Mode | Minutes | Fare | Fare note | Estimate |", "|" + "---|" * 7]
    for i, g in enumerate(it["legs"], 1):
        legs.append("| " + " | ".join(cell(v) for v in (
            i, f"{g['from']} → {g['to']}", g["mode"], f"{g['minutes']['low']}–{g['minutes']['high']}",
            money(g["fare_inr"]), g["fare_note"], g["verification"])) + " |")
    out.append("\n".join(legs))
    out.append("Notes:\n" + "\n".join(f"- {n}" for n in data["notes"]))
    out.append("Dropped:\n" + "\n".join(f"- {d['name']}: {d['reason']} ({d['detail']})" for d in data["dropped"]))
    return "\n\n".join(out)


def scenarios(date):
    day2 = (datetime.fromisoformat(date) + timedelta(days=1)).date().isoformat()
    return {
        "a": plan_body(date, "10:00", "19:00", ["kids"], ["park", "food"]),
        "b1": plan_body(date, "09:00", "18:00", ["solo"], ["nature", "heritage"]),
        "b2": (day2, "09:00", "18:00", ["solo"], ["nature", "heritage"]),  # exclude_ids filled from day 1
        "c": plan_body(date, "09:00", "13:00", ["couple", "seniors"], ["park", "lake"]),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:5000")
    ap.add_argument("--date", default=(datetime.now(IST) + timedelta(days=1)).date().isoformat())
    ap.add_argument("--json-dir", help="also save each raw response here")
    args = ap.parse_args()
    raw = {}

    def run(key, title, body):
        status, data = post(args.base, "/api/itinerary", body)
        raw[key] = {"request": body, "status": status, "response": data}
        print(f"\n### {title}\n\nRequest:\n\n```json\n{json.dumps(body, ensure_ascii=False)}\n```\n")
        print(render_plan(status, data))
        return status, data

    sc = scenarios(args.date)
    run("a", "a. Family with a 7-year-old", sc["a"])
    status, day1 = run("b1", "b. Solo, day 1", sc["b1"])
    ids = [s["id"] for s in day1["itinerary"]["stops"] if s.get("id")] if status == 200 else []
    run("b2", "b. Solo, day 2", plan_body(*sc["b2"], exclude=ids))
    run("c", "c. Couple with elderly parents", sc["c"])

    status, parsed = post(args.base, "/api/parse-query", {"text": HINGLISH})
    raw["d_parse"] = {"request": {"text": HINGLISH}, "status": status, "response": parsed}
    print(f"\n### d. Hinglish: parse-query\n\nRequest: `{json.dumps({'text': HINGLISH}, ensure_ascii=False)}`\n\n"
          f"HTTP {status}\n\n| Field | Value | Label | Source words | Lang | Use |\n|---|---|---|---|---|---|")
    for c in parsed.get("chips", []):
        print("| " + " | ".join(cell(v) for v in (c["field"], json.dumps(c["value"], ensure_ascii=False),
                                                  c["label"], c["source"], c["lang"], c["use"])) + " |")
    print(f"\nIgnored: `{json.dumps(parsed.get('ignored'), ensure_ascii=False)}`; declined: "
          f"`{json.dumps(parsed.get('declined'))}`\n\nunderstood: "
          f"`{json.dumps(parsed.get('understood'), ensure_ascii=False)}`")
    u = parsed.get("understood") or {}
    # Same fields the planner form takes from kept chips (frontend/src/lib/describe.ts applyChips); the zone and
    # stop limit stay at the form's defaults because the sentence names neither.
    run("d", "d. Hinglish: plan from the parsed fields",
        plan_body(u.get("date") or args.date, u.get("start_time") or "09:00", u.get("end_time") or "18:00",
                  u.get("group") or [], u.get("interests") or []))

    if args.json_dir:
        import pathlib
        p = pathlib.Path(args.json_dir)
        p.mkdir(parents=True, exist_ok=True)
        (p / "scenarios.json").write_text(json.dumps(raw, indent=2, ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
