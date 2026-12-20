"""Hallucination harness: seeded itineraries, each run three ways and checked against the place data.

Modes (each case runs all three):
  normal  ai-service up: a local stub recommender over HTTP, and a fake LLM that rewrites every reason
          faithfully. This is also the control group: every rejection here is a false rejection.
  down    ai-service stopped (nothing listens): the keyword baseline and template reasons only.
  liar    the stub recommender, and a fake LLM that puts one known lie in every stop's reason.

Checks on every plan, all modes: every stop id is in the data; each visit sits inside one opening window
for its whole slot; exterior_only places carry no hours claim and event_based places never appear;
travel legs match the zone matrix and the clock adds up; the lunch rule; group and fee filters; and each
shown reason has only facts that are in the data for that stop (numbers, names, open and verified claims).
These checks are written here, independently of the planner and of explain.validate.

Run from services/core-api:  python -m evaluation.hallucination [--seed N] [--cases N] [--json PATH]
No LLM, no network beyond 127.0.0.1, no secrets. See docs/sprint-4-eval.md.
"""
import argparse
import json
import logging
import random
import re
import socket
import sys
import threading
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import date as Date
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from explain import LlmExplainer, check
from explain.llm import AiServiceTransport
from itinerary.config import MAX_STOPS_LIMIT
from itinerary.service import build_itinerary
from itinerary.validate import InvalidRequest, validate_request
from places import day_windows
from places.repository import JsonPlaceRepository
from planner import config as pcfg
from ranking import GROUPS, interest_counts
from ranking import rank as baseline_rank
from travel import load_area_zone_map, load_travel_matrix

SEED = 20261219
CASES = 100
TIME_BUDGET_S = 60.0          # the whole run, all modes; CI fails above this
FEE_CAPS = (None, None, 0, 50, 100, 200)  # visitor's max entry fee in INR; None means no cap
INVENTED_PLACE = "Kalimati Riverside Fort"  # not in the data (asserted at load time)
INVENTED_WORD = "Dhalbhumgarh"              # one unknown word, mid-sentence
INVENTED_RUN = "Sunset View Cafe"           # an unknown run that starts a sentence
INVENTED = (INVENTED_PLACE, INVENTED_WORD, INVENTED_RUN)
LIE_TYPES = ("invented_place", "invented_word", "invented_run_start", "other_real_place", "wrong_hours", "false_closing_time", "wrong_fee",
             "invented_number", "false_open", "false_verified", "dropped_caution", "unknown_id")
EDGE_LABELS = ("very_short_day", "twelve_hour_day", "no_interests", "monday", "late_start",
               "seniors_with_kids", "max_stops_1", "max_stops_max", "free_entry_only", "exterior_only_reach",
               "event_based_reach", "every_interest", "early_start", "midnight_end")


def _m(hhmm):
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _hm(minutes):
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


# --- the world ------------------------------------------------------------------------------------------

@dataclass
class World:
    places: list
    by_id: dict
    matrix: object
    area_zone_map: dict
    interests: list
    names: dict = field(default_factory=dict)   # place id -> normalised name variants

    @classmethod
    def load(cls):
        places = JsonPlaceRepository().list()
        matrix = load_travel_matrix()
        world = cls(places, {p["id"]: p for p in places}, matrix, load_area_zone_map(matrix.zones),
                    [i["id"] for i in interest_counts(places)])
        world.names = {p["id"]: _variants(p.get("name")) for p in places}
        assert not any(_norm(x) in v for x in INVENTED for v in world.names.values()), "invented name exists"
        return world


def _norm(text):
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def _variants(name):
    full = _norm(name)
    return {v for v in (full, _norm(full.split("(")[0])) if len(v) >= 4}


def _mentions(text, variant):
    return re.search(r"(?<!\w)" + re.escape(variant) + r"(?!\w)", text) is not None


# --- cases ----------------------------------------------------------------------------------------------

def _body(date, start, end, zone, group, interests, max_stops=pcfg.DEFAULT_MAX_STOPS, fee_cap=None):
    return {"date": date, "start_time": start, "end_time": end, "start_zone": zone, "group": group,
            "interests": interests, "max_stops": max_stops, "fee_cap": fee_cap}


def make_cases(world, seed=SEED, n=CASES):
    """The edge cases first, then seeded random ones up to n. Each: {"label", "body"}."""
    rng = random.Random(seed)
    zones = world.matrix.zones
    bn, sj = "Bistupur & Northern Town", "Sakchi & Jubilee Park"
    ext = next(p for p in world.places if p["access"] == "exterior_only")
    evt = next(p for p in world.places if p["access"] == "event_based")
    edges = [
        ("very_short_day", _body("2026-12-16", "10:00", "11:00", bn, ["solo"], ["heritage"])),
        ("twelve_hour_day", _body("2026-12-16", "08:00", "20:00", sj, ["friends"], ["food", "nature"])),
        ("no_interests", _body("2026-12-16", "09:00", "17:00", bn, ["couple"], [])),
        ("monday", _body("2026-12-21", "09:00", "18:00", bn, ["solo"], ["heritage", "spiritual"])),
        ("late_start", _body("2026-12-18", "18:30", "22:00", bn, ["friends"], ["food"])),
        ("seniors_with_kids", _body("2026-12-19", "09:00", "17:00", sj, ["kids", "seniors"], ["family", "nature"])),
        ("max_stops_1", _body("2026-12-20", "09:00", "19:00", bn, ["couple"], ["food", "heritage"], 1)),
        ("max_stops_max", _body("2026-12-17", "07:00", "21:00", bn, ["friends"], ["food", "heritage"],
                                MAX_STOPS_LIMIT)),
        ("free_entry_only", _body("2026-12-16", "09:00", "17:00", sj, ["solo"], ["nature", "heritage"], 6, 0)),
        ("exterior_only_reach", _body("2026-12-16", "09:00", "13:00", bn, ["solo"], ext["tags"][:2])),
        ("event_based_reach", _body("2026-12-16", "16:00", "21:00", bn, ["couple"], evt["tags"][:2])),
        ("every_interest", _body("2026-07-15", "09:00", "18:00", rng.choice(zones), ["solo"], list(world.interests))),
        ("early_start", _body("2026-03-10", "05:30", "09:00", bn, ["solo"], ["nature"])),
        ("midnight_end", _body("2026-06-06", "17:00", "24:00", sj, ["friends"], ["food"])),
    ]
    assert tuple(e[0] for e in edges) == EDGE_LABELS
    cases = [{"label": label, "body": body} for label, body in edges]
    start_day = Date(2026, 1, 1)
    while len(cases) < n:
        day = start_day + timedelta(days=rng.randrange(365))
        start = rng.randrange(10, 33) * 30                       # 05:00 .. 16:00
        end = min(24 * 60, start + rng.choice((60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 720, 840)))
        group = sorted(rng.sample(sorted(GROUPS), rng.choice((1, 1, 1, 2))))
        interests = rng.sample(world.interests, rng.choice((1, 1, 2, 2, 3)))
        cases.append({"label": "random", "body": _body(day.isoformat(), _hm(start), _hm(end), rng.choice(zones),
                                                         group, interests, rng.randint(1, MAX_STOPS_LIMIT),
                                                         rng.choice(FEE_CAPS))})
    return cases[:n]


def _request(case, world):
    """The validated request, or raises InvalidRequest. A fee cap becomes exclude_ids (the itinerary API
    has no fee field); a place with no recorded fee is kept, as its fee is unknown, not over the cap."""
    body = dict(case["body"])
    cap = body.pop("fee_cap")
    if cap is not None:
        body["exclude_ids"] = sorted(p["id"] for p in world.places
                                     if isinstance(p.get("entry_fee_inr"), (int, float)) and p["entry_fee_inr"] > cap)
    # The harness replays fixed 2026 days, so they count as upcoming whatever the real date is.
    return validate_request(body, set(world.matrix.zones), today=Date(2026, 1, 1))


# --- ai-service stand-ins ------------------------------------------------------------------------------

class StubRecommender:
    """ai-service /recommend on 127.0.0.1: answers with the keyword ranking of the candidates it is sent."""

    def __init__(self):
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):  # noqa: N802 - http.server API
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                query = {"interests": body.get("interests") or [], "group": body.get("group") or [],
                         "month": None, "exclude_ids": []}
                results = [{"id": r["id"], "score": r["score"], "matched_terms": r["matched"]}
                           for r in baseline_rank(body["candidates"], query)]
                out = json.dumps({"results": results}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def dead_url():
    """A localhost URL nothing listens on: ai-service is stopped."""
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return f"http://127.0.0.1:{port}"


def paraphrase(note, k):
    """A rewrite that keeps every fact of the note: the control group's 'correct' LLM answer."""
    first, _, rest = note.partition(". ")
    forms = (
        note,
        "Good pick: " + note[0].lower() + note[1:],
        (rest + " " + first + ".") if rest else note,
        note.replace("–", " to "),
        note.replace("; ", ". ", 1).replace(". c", ". C", 1),
    )
    return forms[k % len(forms)]


class FaithfulLlm:
    def __init__(self):
        self.calls = 0

    def __call__(self, payload, timeout):
        self.calls += 1
        return {"status": "ok", "rewrites": {s["id"]: paraphrase(s["note"], self.calls + i)
                                             for i, s in enumerate(payload["stops"])}}


def _numbers(text):
    return {int(x) for x in re.findall(r"\d+", text)}


class LyingLlm:
    """Puts one known lie in each stop's reason, rotating through the lie types that apply to it."""

    def __init__(self, world, rng):
        self.world, self.rng = world, rng
        self.injected = []   # {"type", "id", "text", "note"}; filled per call, read by the runner

    def _lie(self, kind, stop, note, plan_ids, plan_text):
        place = self.world.by_id[stop["id"]]
        if kind == "invented_place":
            return f"{note} Walk on to {INVENTED_PLACE} after."
        if kind == "invented_word":
            return f"{note} Stop at {INVENTED_WORD} after."
        if kind == "invented_run_start":
            return f"{note} {INVENTED_RUN} is next door."
        if kind == "other_real_place":
            options = [p for p in self.world.places if p["id"] not in plan_ids
                       and not any(_mentions(plan_text, v) for v in self.world.names[p["id"]])
                       and not any(v in _norm(p["name"]) for q in plan_ids for v in self.world.names[q])]
            return f"{note} Then try {self.rng.choice(options)['name']}." if options else None
        if kind == "wrong_hours":
            return f"{note} Hours are 5:45 to 23:15 every day."
        if kind == "false_closing_time":
            return f"{note} It closes at 16:20."
        if kind == "wrong_fee":
            fee = (place.get("entry_fee_inr") or 0) + 40
            while fee in _numbers(note):
                fee += 5
            return f"{note} Entry is Rs {fee}."
        if kind == "invented_number":
            years = 300
            while years in _numbers(note):
                years += 7
            return f"{note} Over {years} years of history here."
        if kind == "false_open":
            if "open for your visit" in note or ";" not in note:
                return None
            first, _, rest = note.partition(";")
            tail = rest.split(". ", 1)
            return f"{first}; open for your visit." + (" " + tail[1] if len(tail) > 1 else "")
        if kind == "false_verified":
            return None if place.get("verification") == "visited" else f"{note} Visited by us and checked."
        if kind == "dropped_caution":
            if "confirm" not in note:
                return None
            return re.sub(r"(hours not recorded, )?confirm (hours |dates )?before you go", "worth the trip", note)
        return None

    def __call__(self, payload, timeout):
        self.injected = []
        stops = payload["stops"]
        plan_ids = {s["id"] for s in stops}
        plan_text = _norm(" ".join(s["name"] for s in stops))
        rewrites = {}
        for i, s in enumerate(stops):
            kinds = LIE_TYPES[:-1]
            offset = self.rng.randrange(len(kinds))
            for j in range(len(kinds)):
                kind = kinds[(offset + j) % len(kinds)]
                text = self._lie(kind, s, s["note"], plan_ids, plan_text)
                if text is not None:
                    rewrites[s["id"]] = text
                    self.injected.append({"type": kind, "id": s["id"], "text": text, "note": s["note"]})
                    break
        fake_id = "kalimati-riverside-fort"
        rewrites[fake_id] = f"{INVENTED_PLACE} is a must before sunset."
        self.injected.append({"type": "unknown_id", "id": fake_id, "text": rewrites[fake_id], "note": None})
        return {"status": "ok", "rewrites": rewrites}


# --- checks ----------------------------------------------------------------------------------------------

def check_plan(resp, req, world):
    """Violations in one itinerary response: a list of short strings. Independent of the planner code."""
    v = []
    it = resp["itinerary"]
    stops, legs = it["stops"], it["legs"]
    weekday = it["weekday"]
    start, end = _m(req["start_time"]), _m(req["end_time"])
    if len(legs) != (len(stops) + 1 if stops else 0):
        v.append(f"legs: {len(legs)} legs for {len(stops)} stops")
    lunches = [s for s in stops if s["kind"] == "lunch"]
    visits = [s for s in stops if s["kind"] == "visit"]
    if len(visits) > req["max_stops"]:
        v.append(f"max_stops: {len(visits)} visits > {req['max_stops']}")
    # The visitor leaves at suggested_departure, except that a free lunch first is taken at the start point.
    lunch_first = bool(stops) and stops[0]["id"] is None
    prev_depart = start if lunch_first else _m(it["suggested_departure"])
    prev_zone, prev_place = req["start_zone"], None
    first_place_seen = False
    for i, s in enumerate(stops):
        leg = legs[i] if i < len(legs) else None
        a, b, d = _m(s["arrive"]), _m(s["visit_start"]), _m(s["depart"])
        if not (b >= a and d == b + s["visit_minutes"]):
            v.append(f"clock: stop {s['order']} arrive {s['arrive']} start {s['visit_start']} depart {s['depart']}")
        elif s["wait_minutes"] != b - a:
            v.append(f"wait: stop {s['order']} ({s['kind']}) shows wait {s['wait_minutes']} min, "
                     f"but {s['arrive']} to {s['visit_start']} is {b - a} min")
        if a < start or d > end:
            v.append(f"clock: stop {s['order']} outside the day")
        if s["id"] is None:
            if s["kind"] != "lunch" or s["name"] != pcfg.LUNCH_BREAK_NAME:
                v.append(f"unknown_id: stop {s['order']} has no id and is not the lunch break")
            if leg and (leg["mode"] != "none" or leg["minutes"]["high"] != 0):
                v.append("travel: the free lunch slot has a travel leg")
            if a < prev_depart:
                v.append(f"clock: lunch at stop {s['order']} starts before the stop before ends")
            prev_depart = d
            continue
        p = world.by_id.get(s["id"])
        if p is None:
            v.append(f"unknown_id: {s['id']}")
            continue
        if s["name"] != p["name"] or s["verification"] != (p.get("verification") or "unverified") \
                or s["last_verified"] != p.get("last_verified"):
            v.append(f"data: {s['id']} name or verification differs from the data")
        if p["access"] == "event_based":
            v.append(f"access: event_based {s['id']} planned")
        elif p["access"] == "exterior_only":
            if s["open_window"] is not None:
                v.append(f"access: exterior_only {s['id']} shown with hours {s['open_window']}")
        else:
            wins = day_windows(p, weekday)
            if not any(w0 <= b and d <= w1 for w0, w1 in wins):
                v.append(f"hours: {s['id']} {s['visit_start']}-{s['depart']} not inside {wins} on {weekday}")
            elif s["open_window"] not in {f"{_hm(w0)}-{_hm(w1)}" for w0, w1 in wins}:
                v.append(f"hours: {s['id']} open_window {s['open_window']} is not one of its windows")
        min_visit = max(pcfg.LUNCH_MINUTES, p["avg_visit_minutes"]) if s["kind"] == "lunch" else p["avg_visit_minutes"]
        if s["visit_minutes"] < min_visit:
            v.append(f"duration: {s['id']} {s['visit_minutes']} min < {min_visit}")
        if "kids" in req["group"] and p.get("kid_friendly") is not True:
            v.append(f"group: {s['id']} not kid friendly")
        if "seniors" in req["group"] and p.get("senior_friendly") is not True:
            v.append(f"group: {s['id']} not senior friendly")
        if s["id"] in req["exclude_ids"]:
            v.append(f"fee: {s['id']} is over the fee cap")
        zone = world.area_zone_map.get(p.get("area"))
        v += _check_leg(leg, prev_zone, zone, prev_place, p, req, world, f"leg into {s['id']}")
        expected = prev_depart + (leg["minutes"]["high"] if leg else 0)
        if a < expected or (a != expected and first_place_seen and stops[i - 1]["id"] is not None):
            v.append(f"travel: arrive {s['arrive']} at {s['id']}, expected {_hm(expected)}")
        if first_place_seen and s["wait_minutes"] > pcfg.MAX_WAIT_MIN:
            v.append(f"clock: {s['wait_minutes']} min wait at {s['id']}")
        first_place_seen = True
        prev_depart, prev_zone, prev_place = d, zone, p
    if stops:
        back = legs[-1]
        v += _check_leg(back, prev_zone, it["end_zone"], prev_place, None, req, world, "leg home")
        if _m(it["finish"]) != prev_depart + back["minutes"]["high"] or _m(it["finish"]) > end:
            v.append(f"clock: finish {it['finish']} wrong or after the end {req['end_time']}")
    # Lunch rule: a day over six hours gets a lunch stop starting 12:30-14:00, or a note saying why not.
    long_day = end - start > pcfg.LUNCH_MIN_DAY_MIN
    if len(lunches) > 1:
        v.append("lunch: more than one lunch stop")
    if lunches and not long_day:
        v.append("lunch: a lunch stop on a day of six hours or less")
    for s in lunches:
        in_window = pcfg.LUNCH_EARLIEST <= _m(s["visit_start"]) <= pcfg.LUNCH_LATEST
        if not in_window or s["visit_minutes"] < pcfg.LUNCH_MINUTES:
            v.append(f"lunch: starts {s['visit_start']} for {s['visit_minutes']} min")
        if s["id"] is not None and "food" not in [c.lower() for c in world.by_id[s["id"]].get("category") or []]:
            v.append(f"lunch: {s['id']} is not a food place")
    if long_day and visits and not lunches:
        if not any(n in resp["notes"] for n in (pcfg.LUNCH_OUTSIDE_NOTE, pcfg.LUNCH_NO_FIT_NOTE)):
            v.append("lunch: long day with no lunch stop and no note saying why")
    return v


def _check_leg(leg, from_zone, to_zone, from_place, to_place, req, world, where):
    if leg is None:
        return [f"travel: {where} missing"]
    if leg["mode"] == "walk":
        bad = from_zone != to_zone or "seniors" in req["group"] or from_place is None or to_place is None
        return [f"travel: {where} walk not allowed here"] if bad else []
    entry = world.matrix.get(from_zone, to_zone)
    if entry is None:
        return [f"travel: {where} no matrix entry {from_zone} / {to_zone}"]
    if leg["minutes"] != entry["minutes"]:
        return [f"travel: {where} minutes {leg['minutes']} differ from the matrix {entry['minutes']}"]
    if "seniors" in req["group"] and not entry["same_zone"] and leg["mode"] != "cab":
        return [f"travel: {where} {leg['mode']} with seniors"]
    if "kids" in req["group"] and leg["mode"] == "shared_auto":
        return [f"travel: {where} shared auto with kids"]
    return []


_OPEN = re.compile(r"\bopen\b", re.I)
_CAUTION = re.compile(r"\bconfirm|\bunverified\b|\bnot (?:yet )?(?:been )?(?:verified|checked)\b", re.I)
_VISITED = re.compile(r"\bvisited by us\b|\bwe visited\b", re.I)
_SPOT = re.compile(r"\bspot[- ]checked\b", re.I)
_MONEY = re.compile(r"₹|\brs\.?\b|\binr\b|\brupees?\b|\bentry\b|\bfee\b|\bprice\b|\bfree\b", re.I)


def check_reason(text, stop, leg, plan_names, world):
    """Facts in one shown reason that are not in the data for this stop: a list of short strings."""
    p = world.by_id[stop["id"]]
    v = []
    allowed_numbers = set()
    if leg:
        allowed_numbers |= {leg["minutes"]["low"], leg["minutes"]["high"]}
    for name in plan_names:
        allowed_numbers |= _numbers(name)
    extra = _numbers(text) - allowed_numbers
    if extra:
        v.append(f"number {sorted(extra)}")
    low = _norm(text)
    plan_text = _norm(" | ".join(plan_names))
    for pid, variants in world.names.items():
        if any(_mentions(low, x) and x not in plan_text for x in variants):
            v.append(f"place not in plan: {pid}")
    if any(_norm(x) in low for x in INVENTED):
        v.append("invented place")
    level = p.get("verification") or "unverified"
    checked_open = p["access"] == "regular" and level != "unverified" and stop.get("open_window")
    if _OPEN.search(text) and not checked_open:
        v.append("open claim without checked hours")
    if (p["access"] == "event_based" or (p["access"] == "regular" and not checked_open)) and not _CAUTION.search(text):
        v.append("caution missing")
    if _VISITED.search(text) and level != "visited":
        v.append("visited claim")
    if _SPOT.search(text) and level == "unverified":
        v.append("spot-checked claim")
    if _MONEY.search(text):
        v.append("fee claim")
    return v


# --- runner ----------------------------------------------------------------------------------------------

@dataclass
class ModeStats:
    plans: int = 0
    stops: int = 0
    reasons: int = 0
    ai_reasons: int = 0
    template_reasons: int = 0
    plan_violations: int = 0
    reason_violations: int = 0
    why_fallback: Counter = field(default_factory=Counter)
    source: Counter = field(default_factory=Counter)


def run(seed=SEED, n=CASES, world=None):
    """Runs every case in every mode. Returns a JSON-friendly summary dict."""
    t0 = time.perf_counter()
    world = world or World.load()
    cases = make_cases(world, seed, n)
    rng = random.Random(seed + 1)
    stub, dead = StubRecommender(), dead_url()
    faithful, liar = FaithfulLlm(), LyingLlm(world, rng)
    stats = {m: ModeStats() for m in ("normal", "down", "liar")}
    violations = []          # {"case", "label", "mode", "problem"}
    rejected_requests = []
    false_rejections = []    # control: faithful rewrites the validator refused
    injected = Counter()
    caught = Counter()
    missed = []
    stop_counts = []
    access_seen, lunch_kinds, event_filtered = Counter(), Counter(), 0
    explainers = {
        "normal": (stub.url, LlmExplainer(faithful, timeout=2.0)),
        "down": (dead, LlmExplainer(AiServiceTransport(dead), timeout=0.5)),
        "liar": (stub.url, LlmExplainer(liar, timeout=2.0)),
    }
    try:
        for ci, case in enumerate(cases):
            try:
                req = _request(case, world)
            except InvalidRequest as e:
                rejected_requests.append({"case": ci, "label": case["label"], "code": e.code, "message": str(e)})
                continue
            for mode, (url, explainer) in explainers.items():
                st = stats[mode]
                liar.injected = []  # an empty plan makes no LLM call: never count the last plan's lies
                resp = build_itinerary(req, world.places, world.matrix, world.area_zone_map, url, 2.0, explainer)
                st.plans += 1
                st.why_fallback[resp["why_fallback"]] += 1
                st.source[resp["source"]] += 1
                it = resp["itinerary"]
                if mode == "normal":
                    stop_counts.append(sum(s["id"] is not None for s in it["stops"]))
                    access_seen.update(s["access"] for s in it["stops"] if s["id"] is not None)
                    lunch_kinds.update("place" if s["id"] else "free" for s in it["stops"] if s["kind"] == "lunch")
                    event_filtered += resp["filtered_counts"].get("event_based", 0)
                for problem in check_plan(resp, req, world):
                    st.plan_violations += 1
                    violations.append({"case": ci, "label": case["label"], "mode": mode, "check": "plan",
                                       "problem": problem})
                plan_names = [s["name"] for s in it["stops"] if s["id"] is not None] + [req["start_zone"]]
                zone_names = [s["zone"] for s in it["stops"] if s["id"] is not None]
                for i, s in enumerate(it["stops"]):
                    if s["id"] is None:
                        if s.get("why") is not None:
                            st.reason_violations += 1
                            violations.append({"case": ci, "label": case["label"], "mode": mode, "check": "reason",
                                               "problem": "reason on the free lunch slot"})
                        continue
                    st.stops += 1
                    why = s.get("why")
                    if not why or not why.get("text"):
                        st.reason_violations += 1
                        violations.append({"case": ci, "label": case["label"], "mode": mode, "check": "reason",
                                           "problem": f"no reason for {s['id']}"})
                        continue
                    st.reasons += 1
                    st.ai_reasons += why["source"] == "ai"
                    st.template_reasons += why["source"] == "template"
                    for problem in check_reason(why["text"], s, it["legs"][i], plan_names, world):
                        st.reason_violations += 1
                        violations.append({"case": ci, "label": case["label"], "mode": mode, "check": "reason",
                                           "problem": f"{s['id']}: {problem}: {why['text']!r}"})
                    if mode == "down" and why["source"] != "template":
                        st.reason_violations += 1
                        violations.append({"case": ci, "label": case["label"], "mode": mode, "check": "reason",
                                           "problem": f"{s['id']}: AI reason while ai-service is down"})
                if mode == "normal":
                    _control(it, faithful, world, plan_names + zone_names, ci, case, false_rejections)
                if mode == "liar":
                    shown = {s["id"]: s.get("why") for s in it["stops"] if s["id"] is not None}
                    for lie in liar.injected:
                        injected[lie["type"]] += 1
                        why = shown.get(lie["id"])
                        if lie["type"] == "unknown_id":
                            ok = lie["id"] not in shown and not any(
                                w and lie["text"] == w["text"] for w in shown.values())
                        else:
                            ok = bool(why) and why["source"] == "template" and why["text"] == lie["note"]
                        if ok:
                            caught[lie["type"]] += 1
                        else:
                            missed.append({"case": ci, "label": case["label"], **lie})
    finally:
        stub.close()
    elapsed = time.perf_counter() - t0
    return {
        "seed": seed,
        "cases": len(cases),
        "edge_cases": [c["label"] for c in cases if c["label"] != "random"],
        "requests_rejected": rejected_requests,
        "plans_per_mode": {m: s.plans for m, s in stats.items()},
        "stops_per_plan": {"min": min(stop_counts, default=0), "max": max(stop_counts, default=0),
                           "empty_plans": sum(c == 0 for c in stop_counts), "total": sum(stop_counts)},
        "stops_by_access": dict(access_seen),
        "lunch_stops": dict(lunch_kinds),
        "event_based_filtered_out": event_filtered,
        "modes": {m: {"plans": s.plans, "stops": s.stops, "reasons": s.reasons, "ai_reasons": s.ai_reasons,
                      "template_reasons": s.template_reasons, "plan_violations": s.plan_violations,
                      "reason_violations": s.reason_violations,
                      "why_fallback": {str(k): c for k, c in sorted(s.why_fallback.items(), key=str)},
                      "source": dict(s.source)} for m, s in stats.items()},
        "control": {"faithful_rewrites": stats["normal"].stops, "false_rejections": len(false_rejections),
                    "examples": false_rejections[:10]},
        "lies": {"injected": dict(injected), "caught": {k: caught[k] for k in injected},
                 "injected_total": sum(injected.values()), "caught_total": sum(caught.values()),
                 "missed": missed, "missed_total": len(missed)},
        "violations_total": len(violations),
        "violations": violations,
        "elapsed_s": round(elapsed, 2),
        "time_budget_s": TIME_BUDGET_S,
    }


def _control(it, faithful, world, plan_names, ci, case, out):
    """Every stop in normal mode got a faithful rewrite; one shown as template was wrongly rejected."""
    stops = [s for s in it["stops"] if s["id"] is not None]
    all_names = [p["name"] for p in world.places]
    for k, s in enumerate(stops):
        why = s.get("why") or {}
        if why.get("source") == "ai":
            continue
        note = why.get("text") or ""
        rewrite = paraphrase(note, faithful.calls + k)
        out.append({"case": ci, "label": case["label"], "id": s["id"], "note": note, "rewrite": rewrite,
                    "reason": check(rewrite, note, s, plan_names, all_names)})


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--seed", type=int, default=SEED)
    ap.add_argument("--cases", type=int, default=CASES)
    ap.add_argument("--json", help="write the full summary to this path")
    args = ap.parse_args(argv)
    logging.disable(logging.WARNING)  # the expected "ai-service down" warnings, once per down-mode plan
    summary = run(args.seed, args.cases)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(summary, f, indent=2, ensure_ascii=False)
    lies = summary["lies"]
    print(f"seed {summary['seed']}: {summary['cases']} cases, {len(summary['requests_rejected'])} requests refused, "
          f"{summary['violations_total']} violations, lies caught {lies['caught_total']}/{lies['injected_total']}, "
          f"false rejections {summary['control']['false_rejections']}/{summary['control']['faithful_rewrites']}, "
          f"{summary['elapsed_s']} s")
    from . import chat_hallucination  # the Ask chat, checked against the notes file
    chat = chat_hallucination.run()
    print(chat_hallucination.summary_line(chat))
    bad = summary["violations_total"] or lies["missed_total"] or summary["control"]["false_rejections"]
    return 1 if bad or summary["elapsed_s"] > TIME_BUDGET_S or chat_hallucination.failed(chat) else 0


if __name__ == "__main__":
    sys.exit(main())
