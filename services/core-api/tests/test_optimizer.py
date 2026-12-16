"""S2-4: day-plan optimizer."""
import random
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from planner import choose_leg, config, plan  # noqa: E402
from planner.optimizer import fit, windows  # noqa: E402
from travel import load_travel_matrix  # noqa: E402

M = load_travel_matrix()
BN, SJ, KA, JG = "Bistupur & Northern Town", "Sakchi & Jubilee Park", "Kadma", "Jadugora & Ghatshila"
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
WED = "2026-12-16"   # a Wednesday
MON = "2026-12-14"


def place(pid, zone=BN, score=1.0, hours=("09:00-17:00",), minutes=60, **over):
    base = {"id": pid, "name": pid.title(), "zone": zone, "score": score, "access": "regular",
            "opening_hours": {d: list(hours) for d in DAYS}, "closed_days": [],
            "avg_visit_minutes": minutes, "needs_cab": False, "lat": 22.79, "lng": 86.18}
    base.update(over)
    return base


def day(start="09:00", end="18:00", zone=BN, group=(), **over):
    return {"date": WED, "start": start, "end": end, "start_zone": zone, "group": list(group), **over}


def ids(result):
    return [s["id"] for s in result["stops"]]


def dropped(result):
    return {d["id"]: d["reason"] for d in result["dropped"]}


def m(hhmm):
    h, mm = hhmm.split(":")
    return int(h) * 60 + int(mm)


# --- edge cases from the story -----------------------------------------------------

def test_empty_candidates():
    r = plan([], day(), M)
    assert r["stops"] == [] and r["legs"] == [] and r["dropped"] == []
    assert r["total_fare_inr"] == {"low": 0, "high": 0}


def test_single_place():
    r = plan([place("fort")], day(), M)
    assert ids(r) == ["fort"]
    [s] = r["stops"]
    assert (s["arrive"], s["visit_start"], s["depart"]) == ("09:10", "09:10", "10:10")  # same-zone hop 10 min
    assert [leg["to"] for leg in r["legs"]] == ["Fort", BN]  # out and back


def test_closed_place_dropped():
    r = plan([place("shut", hours=())], day(), M)
    assert ids(r) == [] and dropped(r) == {"shut": "closed"}


def test_zoo_style_closed_day():
    zoo = place("zoo", closed_days=["mon"], opening_hours={d: ([] if d == "mon" else ["09:00-17:00"]) for d in DAYS})
    assert ids(plan([zoo], {**day(), "date": MON}, M)) == []
    assert "Mondays" in plan([zoo], {**day(), "date": MON}, M)["dropped"][0]["detail"]
    assert ids(plan([zoo], day(), M)) == ["zoo"]
    listed_but_closed = place("zoo2", closed_days=["wed"])  # hours listed, closed_days wins
    assert dropped(plan([listed_but_closed], day(), M)) == {"zoo2": "closed"}


def test_closes_before_arrival():
    r = plan([place("early", zone=KA, hours=("06:00-09:30",))], day(start="09:00"), M)
    assert ids(r) == [] and dropped(r) == {"early": "closed"}


def test_not_enough_time_left_in_window():
    r = plan([place("long", hours=("09:00-10:00",), minutes=90)], day(), M)
    assert dropped(r) == {"long": "closed"}


def test_impossible_time_budget():
    far = place("far", zone=JG, hours=("00:00-23:59",), minutes=30)
    r = plan([far], day(start="09:00", end="11:00"), M)  # 110 min each way
    assert ids(r) == [] and dropped(r) == {"far": "too_far"}


def test_split_shift_uses_second_window():
    temple = place("temple", hours=("05:30-12:00", "16:00-20:30"), minutes=45)
    r = plan([temple], day(start="15:40", end="20:00"), M)
    [s] = r["stops"]
    assert (s["arrive"], s["visit_start"], s["open_window"]) == ("15:50", "16:00", "16:00-20:30")
    assert s["wait_minutes"] == 10


def test_split_shift_visit_cannot_span_the_break():
    temple = place("temple", hours=("05:30-12:00", "16:00-20:30"), minutes=60)
    r = plan([temple], day(start="11:20", end="14:00"), M)
    assert ids(r) == []


# --- wait rule ---------------------------------------------------------------------

def test_wait_rule_constant():
    assert config.MAX_WAIT_MIN == 30


@pytest.mark.parametrize("opens,expect_wait", [("10:40", 30), ("10:41", None)])
def test_later_stops_wait_up_to_30_minutes_only(opens, expect_wait):
    # first stop 09:00-10:00 (walk-free hop 10 min) -> arrive at the second at 10:10
    first = place("first", score=2.0, minutes=50, lat=22.80)
    second = place("second", hours=(f"{opens}-17:00",), minutes=30, lat=22.70)
    r = plan([first, second], day(start="09:00", end="11:40"), M)
    if expect_wait is None:
        assert ids(r) == ["first"]
    else:
        assert ids(r) == ["first", "second"] and r["stops"][1]["wait_minutes"] == expect_wait


@pytest.mark.parametrize("opens,departure,wait", [("09:40", "09:00", 30), ("09:41", "09:31", 0), ("11:00", "10:50", 0)])
def test_first_stop_any_wait_becomes_suggested_departure(opens, departure, wait):
    r = plan([place("p", hours=(f"{opens}-17:00",))], day(start="09:00", end="13:00"), M)  # arrive 09:10
    assert ids(r) == ["p"]
    s = r["stops"][0]
    assert r["suggested_departure"] == departure
    assert s["wait_minutes"] == wait and s["visit_start"] == opens
    assert m(s["arrive"]) == m(departure) + r["legs"][0]["minutes"]["high"]


def test_suggested_departure_equals_start_without_long_wait():
    r = plan([place("p")], day(start="09:00", end="13:00"), M)
    assert r["suggested_departure"] == "09:00"
    assert plan([], day(), M)["suggested_departure"] == "09:00"


def test_long_wait_skips_position_but_place_fits_later():
    first = place("first", score=1.0, hours=("09:00-17:00",), minutes=60, lat=22.80)
    late = place("late", score=1.0, hours=("10:30-17:00",), minutes=30, lat=22.70)
    r = plan([late, first], day(start="09:00", end="13:00"), M)
    assert ids(r) == ["first", "late"]  # 09:10 is too early for late; after first it fits


def test_fit_helper():
    assert fit(600, 60, [(540, 1020)]) == (600, (540, 1020))
    assert fit(500, 60, [(540, 1020)]) is None
    assert fit(510, 60, [(540, 1020)]) == (540, (540, 1020))
    assert fit(500, 60, [(540, 1020)], max_wait=None) == (540, (540, 1020))


# --- optimisation ------------------------------------------------------------------

def test_maximises_total_score_not_greedy():
    big = place("big", score=0.9, minutes=300)
    small = [place(f"s{i}", score=0.5, minutes=60) for i in range(3)]
    r = plan([big, *small], day(start="09:00", end="14:30"), M)
    assert sorted(ids(r)) == ["s0", "s1", "s2"]  # 1.5 beats 0.9
    assert dropped(r)["big"] == "out_of_time"


def test_search_pool_and_low_score():
    ps = [place(f"p{i:02d}", score=1 - i / 100, minutes=10) for i in range(10)]
    r = plan(ps, day(max_stops=10), M)
    assert set(ids(r)) <= {f"p{i:02d}" for i in range(config.SEARCH_POOL)}
    assert dropped(r)["p08"] == dropped(r)["p09"] == "low_score"


def test_max_stops_default_and_reason():
    ps = [place(f"p{i}", score=1.0, minutes=10) for i in range(8)]
    r = plan(ps, day(end="21:00"), M)
    assert len(r["stops"]) == config.DEFAULT_MAX_STOPS == 6
    assert all("stop limit" in d["detail"] for d in r["dropped"])


def test_return_leg_must_fit():
    p = place("p", zone=KA, minutes=60)  # 22 min each way
    assert ids(plan([p], day(start="09:00", end="10:43"), M)) == []
    assert ids(plan([p], day(start="09:00", end="10:44"), M)) == ["p"]


def test_end_zone_override():
    r = plan([place("p")], day(end_zone=SJ), M)
    assert r["legs"][-1]["to"] == SJ and r["end_zone"] == SJ


def test_exterior_only_has_no_hours_constraint():
    ext = place("ext", access="exterior_only", opening_hours={d: [] for d in DAYS}, minutes=15)
    r = plan([ext], day(start="06:00", end="08:00"), M)
    assert ids(r) == ["ext"] and r["stops"][0]["open_window"] is None and r["stops"][0]["access"] == "exterior_only"


def test_event_based_and_missing_data_dropped():
    r = plan([place("ev", access="event_based"), place("nodur", minutes=None), place("nozone", zone="Atlantis")], day(), M)
    assert dropped(r) == {"ev": "event_based", "nodur": "missing_data", "nozone": "missing_data"}


def test_every_candidate_is_either_a_stop_or_dropped():
    ps = [place(f"p{i}", score=random.Random(i).random(), zone=[BN, SJ, KA][i % 3]) for i in range(12)]
    r = plan(ps, day(), M)
    assert sorted(ids(r) + [d["id"] for d in r["dropped"]]) == sorted(p["id"] for p in ps)


def test_deterministic_and_input_order_independent():
    ps = [place(f"p{i}", score=round(0.3 + (i % 4) / 10, 2), zone=[BN, SJ, KA][i % 3], minutes=40) for i in range(10)]
    first = plan(ps, day(group=["friends"]), M)
    for seed in range(5):
        shuffled = ps[:]
        random.Random(seed).shuffle(shuffled)
        assert plan(shuffled, day(group=["friends"]), M) == first


@pytest.mark.parametrize("bad", [
    {"date": "16-12-2026"}, {"start": "9am"}, {"end": "08:00"}, {"start_zone": "Atlantis"},
    {"group": ["pets"]}, {"max_stops": -1}, {"start": "25:00"},
])
def test_bad_constraints_raise(bad):
    with pytest.raises(ValueError):
        plan([place("p")], {**day(), **bad}, M)


def test_duplicate_ids_raise():
    with pytest.raises(ValueError):
        plan([place("p"), place("p")], day(), M)


# --- legs and modes ----------------------------------------------------------------

def test_same_zone_hop():
    a, b = place("a", lat=22.79), place("b", lat=22.81)  # ~2.2 km apart, same zone
    leg = choose_leg(BN, BN, a, b, [], M)
    assert leg["mode"] == "reserved_auto" and leg["same_zone"] is True
    assert leg["minutes"] == {"low": 10, "high": 10} and leg["fare_inr"] == {"low": 0, "high": 100}
    assert leg["verification"] == "estimated" and leg["mode_reason"] == config.SAME_ZONE_HOP_REASON


def test_walk_within_half_km_without_seniors():
    a, b = place("a", lat=22.7900), place("b", lat=22.7935)  # ~0.39 km
    walk = choose_leg(BN, BN, a, b, ["kids"], M)
    assert walk["mode"] == "walk" and walk["fare_inr"] == {"low": 0, "high": 0}
    assert walk["minutes"]["low"] <= walk["minutes"]["high"] and walk["verification"] == "estimated"
    assert choose_leg(BN, BN, a, b, ["seniors"], M)["mode"] == "reserved_auto"
    far = place("c", lat=22.7960)  # ~0.67 km
    assert choose_leg(BN, BN, a, far, [], M)["mode"] == "reserved_auto"


@pytest.mark.parametrize("group,to,mode,reason", [
    (["seniors"], place("x", zone=SJ), "cab", "seniors in group"),
    (["seniors", "kids"], place("x", zone=SJ), "cab", "seniors in group"),
    ([], place("x", zone=SJ, needs_cab=True), "cab", "this place needs a cab"),
    (["kids"], place("x", zone=SJ), "reserved_auto", "kids in group: a reserved auto, not a shared one"),
    (["friends"], place("x", zone=SJ), "shared_auto", "shared auto runs on this route"),
])
def test_cross_zone_mode_rules(group, to, mode, reason):
    leg = choose_leg(BN, SJ, None, to, group, M)
    assert (leg["mode"], leg["mode_reason"]) == (mode, reason)


def test_cab_recommended_route():
    leg = choose_leg(BN, JG, None, place("x", zone=JG), ["friends"], M)
    assert (leg["mode"], leg["mode_reason"]) == ("cab", "cab recommended for this route")
    assert leg["fare_inr"] == {"low": 1400, "high": 1900}


def test_shared_auto_only_with_numeric_fare():
    # Every route with a null shared fare must not pick shared_auto.
    for a in M.zones:
        for b in M.zones:
            if a == b:
                continue
            leg = choose_leg(a, b, None, None, ["friends"], M)
            if M.get(a, b)["fares_inr"]["shared_auto"]["low"] is None:
                assert leg["mode"] != "shared_auto"


def test_legs_and_total_fare():
    r = plan([place("a", zone=SJ), place("b", zone=KA, lat=22.70)], day(group=["friends"]), M)
    assert len(r["legs"]) == len(r["stops"]) + 1
    for leg in r["legs"]:
        assert leg["mode"] in config.MODES and leg["mode_reason"]
        assert leg["verification"] in {"sourced", "estimated"}
        assert leg["minutes"]["low"] <= leg["minutes"]["high"]
    assert r["total_fare_inr"]["low"] == sum(leg["fare_inr"]["low"] for leg in r["legs"])
    assert r["total_fare_inr"]["high"] == sum(leg["fare_inr"]["high"] for leg in r["legs"])


# --- property test: random inputs, every output obeys opening hours -----------------

def _random_case(rng):
    def slot():
        s = rng.randrange(5 * 60, 20 * 60, 15)
        return s, min(24 * 60 - 1, s + rng.choice([45, 60, 120, 240, 480]))

    def fmt(v):
        return f"{v // 60:02d}:{v % 60:02d}"

    ps = []
    for i in range(rng.randint(0, 12)):
        hours = {}
        for d in DAYS:
            slots = sorted(slot() for _ in range(rng.choice([0, 1, 1, 2])))
            merged = []
            for s, e in slots:
                if merged and s <= merged[-1][1]:
                    merged[-1] = (merged[-1][0], max(e, merged[-1][1]))
                else:
                    merged.append((s, e))
            hours[d] = [f"{fmt(s)}-{fmt(e)}" for s, e in merged]
        ps.append(place(f"r{i}", zone=rng.choice(M.zones), score=round(rng.random(), 3),
                        minutes=rng.choice([15, 30, 45, 60, 90, 120]), opening_hours=hours,
                        closed_days=rng.sample(DAYS, rng.choice([0, 0, 1])),
                        access=rng.choice(["regular"] * 8 + ["exterior_only", "event_based"]),
                        needs_cab=rng.random() < 0.2, lat=22.75 + rng.random() / 20, lng=86.15 + rng.random() / 20))
    start = rng.randrange(5 * 60, 14 * 60, 15)
    cons = {"date": f"2026-12-{rng.randint(14, 20)}", "start": fmt(start),
            "end": fmt(min(24 * 60 - 1, start + rng.randrange(60, 14 * 60, 15))),
            "start_zone": rng.choice(M.zones), "group": rng.sample(["kids", "seniors", "couple", "friends", "solo"], rng.randint(0, 2)),
            "max_stops": rng.randint(1, 6)}
    return ps, cons


@pytest.mark.parametrize("seed", range(500))
def test_property_every_stop_inside_opening_hours(seed):
    ps, cons = _random_case(random.Random(seed))
    r = plan(ps, cons, M)
    by_id = {p["id"]: p for p in ps}
    weekday = r["weekday"]
    t = m(r["suggested_departure"])
    assert t >= m(cons["start"])
    assert len(r["stops"]) <= cons["max_stops"]
    for n, (stop, leg) in enumerate(zip(r["stops"], r["legs"])):
        p = by_id[stop["id"]]
        arrive, begin, depart = m(stop["arrive"]), m(stop["visit_start"]), m(stop["depart"])
        assert arrive == t + leg["minutes"]["high"]
        assert 0 <= begin - arrive <= config.MAX_WAIT_MIN  # a longer first wait is moved into the departure
        if n == 0 and t > m(cons["start"]):
            assert begin == arrive
        assert depart - begin == p["avg_visit_minutes"]
        assert p["access"] != "event_based"
        if p["access"] != "exterior_only":
            assert weekday not in p["closed_days"]
            assert any(s <= begin and depart <= e for s, e in windows(p, weekday)), (stop, p["opening_hours"][weekday])
        t = depart
    if r["stops"]:
        assert t + r["legs"][-1]["minutes"]["high"] == m(r["finish"]) <= m(cons["end"])
    assert sorted(ids(r) + [d["id"] for d in r["dropped"]]) == sorted(by_id)


# --- travel penalty ----------------------------------------------------------------

def test_travel_penalty_constant():
    assert config.TRAVEL_PENALTY_PER_MIN == 0.003


def test_far_place_dropped_when_travel_outweighs_it():
    # {n0, n1}: 1.5 - 30 min x 0.003 = 1.41.  {far, n}: 1.75 - 230 min x 0.003 = 1.06.
    far = place("far", zone=JG, score=1.0, hours=("00:00-23:59",), minutes=60)
    near = [place(f"n{i}", score=0.75, minutes=60, lat=22.79 + i / 50) for i in range(2)]
    r = plan([far, *near], day(start="09:00", end="18:00", max_stops=2), M)
    assert sorted(ids(r)) == ["n0", "n1"]
    assert dropped(r)["far"] == "too_far"
    assert "travel" in next(d for d in r["dropped"] if d["id"] == "far")["detail"]


def test_far_place_kept_when_it_is_worth_it():
    far = place("far", zone=JG, score=1.0, hours=("00:00-23:59",), minutes=60)
    near = place("near", score=0.1, minutes=60)
    assert "far" in ids(plan([far, near], day(start="08:00", end="18:00"), M))


def test_zero_penalty_maximises_score_only(monkeypatch):
    monkeypatch.setattr(config, "TRAVEL_PENALTY_PER_MIN", 0.0)
    far = place("far", zone=JG, score=1.0, hours=("00:00-23:59",), minutes=60)
    near = [place(f"n{i}", score=0.75, minutes=60, lat=22.79 + i / 50) for i in range(2)]
    assert "far" in ids(plan([far, *near], day(start="09:00", end="18:00", max_stops=2), M))


def test_objective_reported():
    r = plan([place("a", zone=SJ)], day(), M)
    assert r["travel_minutes_high"] == sum(leg["minutes"]["high"] for leg in r["legs"])
    assert r["objective"] == pytest.approx(1.0 - config.TRAVEL_PENALTY_PER_MIN * r["travel_minutes_high"])


def _brute_force_best(ps, cons):
    """Best objective by simulating every order of every subset (independent of the search)."""
    from itertools import permutations
    pen, group = config.TRAVEL_PENALTY_PER_MIN, cons["group"]
    weekday = DAYS[__import__("datetime").date.fromisoformat(cons["date"]).weekday()]
    start, end, home = m(cons["start"]), m(cons["end"]), cons["start_zone"]
    usable = [p for p in ps if windows(p, weekday) and weekday not in p["closed_days"]
              or p["access"] == "exterior_only"]
    usable = sorted(usable, key=lambda p: (-p["score"], p["id"]))[:config.SEARCH_POOL]
    top = max([p["score"] for p in usable if p["score"] > 0], default=1.0)  # same scale as the optimizer
    best = 0.0
    for k in range(1, min(cons["max_stops"], len(usable)) + 1):
        for perm in permutations(usable, k):
            t, prev, obj, ok = start, None, 0.0, True
            for pos, p in enumerate(perm):
                leg = choose_leg(prev["zone"] if prev else home, p["zone"], prev, p, group, M)
                placed = fit(t + leg["minutes"]["high"], p["avg_visit_minutes"], windows(p, weekday),
                             None if pos == 0 else config.MAX_WAIT_MIN)
                if placed is None:
                    ok = False
                    break
                t, prev = placed[0] + p["avg_visit_minutes"], p
                obj += max(0.0, p["score"]) / top - pen * leg["minutes"]["high"]
            if not ok:
                continue
            back = choose_leg(prev["zone"], home, prev, None, group, M)["minutes"]["high"]
            if t + back <= end:
                best = max(best, obj - pen * back)
    return best


@pytest.mark.parametrize("seed", range(15))
def test_search_matches_brute_force(seed):
    rng = random.Random(1000 + seed)
    ps, cons = _random_case(rng)
    ps = [p for p in ps if p["access"] != "event_based"][:6]
    cons["max_stops"] = min(cons["max_stops"], 3)
    r = plan(ps, cons, M)
    if ps:
        assert r["objective"] == pytest.approx(_brute_force_best(ps, cons), abs=1e-6)
