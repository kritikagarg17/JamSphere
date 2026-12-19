"""S2-4: day-plan optimizer."""
import random
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from planner import choose_leg, config, plan, plan_sequence  # noqa: E402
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
    """Visit stops only; the lunch stop is checked by its own tests."""
    return [s["id"] for s in result["stops"] if s["kind"] == "visit"]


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
    r = plan([place("fort")], day(lunch=False), M)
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
    assert len(ids(r)) == config.DEFAULT_MAX_STOPS == 6  # the lunch stop does not count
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
        assert (leg["mode"] in config.MODES or leg["mode"] == "none") and leg["mode_reason"]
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
                        needs_cab=rng.random() < 0.2, lat=22.75 + rng.random() / 20, lng=86.15 + rng.random() / 20,
                        category=["food"] if rng.random() < 0.3 else ["heritage"]))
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
    if r["stops"] and r["stops"][0]["id"] is None:
        t = m(cons["start"])  # a free lunch first is taken at the start point, before leaving
    assert len(ids(r)) <= cons["max_stops"]  # lunch does not count toward max_stops
    lunches = [s for s in r["stops"] if s["kind"] == "lunch"]
    assert len(lunches) <= 1
    for n, (stop, leg) in enumerate(zip(r["stops"], r["legs"])):
        arrive, begin, depart = m(stop["arrive"]), m(stop["visit_start"]), m(stop["depart"])
        after_free_lunch = n > 0 and all(s["id"] is None for s in r["stops"][:n])
        if stop["id"] is not None and after_free_lunch:
            assert arrive >= t + leg["minutes"]["high"]  # leaves the start point after lunch, maybe later
            assert m(r["suggested_departure"]) in (m(cons["start"]), arrive - leg["minutes"]["high"])
        else:
            assert arrive == t + leg["minutes"]["high"]
        if stop["kind"] == "lunch":
            assert config.LUNCH_EARLIEST <= begin <= config.LUNCH_LATEST
        if stop["id"] is None:  # free lunch slot: no place, no travel, any wait
            assert stop["kind"] == "lunch" and stop["name"] == config.LUNCH_BREAK_NAME and leg["mode"] == "none"
            assert depart - begin == config.LUNCH_MINUTES and begin >= arrive
            t = depart
            continue
        p = by_id[stop["id"]]
        assert 0 <= begin - arrive <= config.MAX_WAIT_MIN  # a longer first wait is moved into the departure
        if n == 0 and t > m(cons["start"]):
            assert begin == arrive
        if stop["kind"] == "lunch":
            assert "food" in p["category"] and p["access"] == "regular"
            assert depart - begin == max(config.LUNCH_MINUTES, p["avg_visit_minutes"])
        else:
            assert depart - begin == p["avg_visit_minutes"]
        assert p["access"] != "event_based"
        if p["access"] != "exterior_only":
            assert weekday not in p["closed_days"]
            assert any(s <= begin and depart <= e for s, e in windows(p, weekday)), (stop, p["opening_hours"][weekday])
        t = depart
    if r["stops"]:
        assert t + r["legs"][-1]["minutes"]["high"] == m(r["finish"]) <= m(cons["end"])
    long_day = m(cons["end"]) - m(cons["start"]) > config.LUNCH_MIN_DAY_MIN
    if not long_day or not r["stops"]:
        assert not lunches
    elif not lunches:  # a long day without lunch always says why
        assert any(note.startswith("No lunch stop") for note in r["notes"])
    placed = [s["id"] for s in r["stops"] if s["id"] is not None]
    assert sorted(placed + [d["id"] for d in r["dropped"]]) == sorted(by_id)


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


# --- lunch -------------------------------------------------------------------------

def food(pid, hours=("11:00-23:00",), minutes=40, **over):
    return place(pid, hours=hours, minutes=minutes, category=["food"], **over)


def sights(n=3, minutes=90):
    return [place(f"s{i}", score=1 - i / 10, minutes=minutes, category=["heritage"]) for i in range(n)]


def lunch(result):
    found = [s for s in result["stops"] if s["kind"] == "lunch"]
    assert len(found) <= 1
    return found[0] if found else None


def in_window(stop):
    return m("12:30") <= m(stop["visit_start"]) <= m("14:00")


def test_five_hour_day_has_no_lunch():
    r = plan([*sights(), food("dosa")], day(start="09:00", end="14:00"), M)
    assert lunch(r) is None
    assert not any("lunch" in n.lower() for n in r["notes"])


def test_exactly_six_hours_has_no_lunch():
    assert lunch(plan(sights(), day(start="09:00", end="15:00"), M)) is None


def test_seven_hour_day_gets_lunch_in_the_window():
    r = plan(sights(), day(start="09:00", end="16:00"), M)
    stop = lunch(r)
    assert stop is not None and in_window(stop)
    assert m(stop["depart"]) - m(stop["visit_start"]) == 45
    assert len(ids(r)) >= 1


def test_food_place_that_fits_is_the_lunch_stop():
    r = plan([*sights(), food("dosa", score=0.2)], day(start="09:00", end="16:00"), M)
    stop = lunch(r)
    assert stop["id"] == "dosa" and stop["kind"] == "lunch" and in_window(stop)
    assert m(stop["depart"]) - m(stop["visit_start"]) == 45  # 40-minute visit, lunch is at least 45
    assert stop["open_window"] == "11:00-23:00"
    assert "dosa" not in dropped(r)
    assert config.LUNCH_FREE_NOTE not in r["notes"]


def test_food_place_with_longer_visit_keeps_its_own_duration():
    r = plan([*sights(2), food("thali", minutes=75)], day(start="09:00", end="17:00"), M)
    stop = lunch(r)
    assert stop["id"] == "thali" and m(stop["depart"]) - m(stop["visit_start"]) == 75


def test_food_place_closed_at_lunchtime_is_not_used():
    evening = food("rolls", hours=("17:00-22:00",))
    morning = food("chai", hours=("07:00-12:30",))  # closes before lunch can start
    r = plan([*sights(), evening, morning], day(start="09:00", end="16:00"), M)
    stop = lunch(r)
    assert stop is not None and stop["id"] is None and stop["name"] == "Lunch break"
    assert config.LUNCH_FREE_NOTE in r["notes"]


def test_food_place_open_for_only_part_of_the_lunch_is_not_used():
    r = plan([*sights(), food("snack", hours=("12:00-13:00",))], day(start="09:00", end="16:00"), M)
    assert lunch(r)["id"] is None  # 12:30-13:00 leaves 30 minutes, lunch needs 45


def test_no_food_place_gives_a_free_slot_with_no_venue():
    r = plan(sights(), day(start="09:00", end="17:00"), M)
    stop = lunch(r)
    assert stop["id"] is None and stop["zone"] is None and stop["open_window"] is None
    leg = r["legs"][r["stops"].index(stop)]
    assert leg["mode"] == "none" and leg["minutes"]["high"] == 0 and leg["fare_inr"]["high"] == 0
    assert len(r["legs"]) == len(r["stops"]) + 1
    assert config.LUNCH_FREE_NOTE in r["notes"]


def test_exterior_only_and_event_based_food_never_become_lunch():
    outside = food("facade", access="exterior_only")
    fair = food("mela", access="event_based")
    r = plan([*sights(), outside, fair], day(start="09:00", end="16:00"), M)
    assert lunch(r)["id"] is None
    assert dropped(r)["mela"] == "event_based"


def test_day_starting_after_1330_has_lunch_by_1400():
    r = plan([*sights(), food("dosa")], day(start="13:45", end="21:00"), M)
    stop = lunch(r)
    assert stop is not None and m("13:45") <= m(stop["visit_start"]) <= m("14:00")


def test_day_starting_after_1400_has_no_lunch_and_says_why():
    r = plan(sights(), day(start="14:15", end="21:30"), M)
    assert lunch(r) is None
    assert config.LUNCH_OUTSIDE_NOTE in r["notes"]


def test_day_ending_before_lunch_can_finish_has_no_lunch():
    r = plan(sights(), day(start="06:00", end="13:00"), M)
    assert lunch(r) is None and config.LUNCH_OUTSIDE_NOTE in r["notes"]


def test_lowest_ranked_stop_is_dropped_for_lunch_never_the_lunch():
    # Two 3-hour visits fill 09:00-16:00; with a 45-minute lunch only one fits.
    top = place("top", score=1.0, minutes=180)
    low = place("low", score=0.5, minutes=180)
    r = plan([top, low], day(start="09:00", end="16:00"), M)
    assert ids(r) == ["top"] and in_window(lunch(r))
    assert dropped(r)["low"] == "lunch"
    assert any("Low" in n and "left out" in n for n in r["notes"])
    assert m(r["finish"]) <= m("16:00")


def test_lunch_that_cannot_fit_never_breaks_the_plan():
    # One visit covers the whole lunch window; it is never dropped, so the day has no lunch and says why.
    long_visit = place("trek", hours=("09:00-17:00",), minutes=330)
    r = plan([long_visit], day(start="09:00", end="16:00"), M)
    assert ids(r) == ["trek"] and lunch(r) is None
    assert config.LUNCH_NO_FIT_NOTE in r["notes"]


def test_empty_plan_gets_no_lunch_slot():
    r = plan([place("shut", hours=())], day(start="09:00", end="17:00"), M)
    assert r["stops"] == [] and r["legs"] == []


def test_lunch_does_not_count_toward_max_stops():
    ps = [place(f"p{i}", minutes=20, category=["heritage"]) for i in range(4)]
    r = plan([*ps, food("dosa")], day(start="09:00", end="17:00", max_stops=4), M)
    assert len(ids(r)) == 4 and lunch(r)["id"] == "dosa"


def test_lunch_can_be_switched_off():
    assert lunch(plan(sights(), day(start="09:00", end="17:00", lunch=False), M)) is None


# --- shared plans (old share links carry only ids) -----------------------------------------

def test_shared_sequence_short_day_is_unchanged():
    r = plan_sequence(sights(2), day(start="09:00", end="14:00"), M)
    assert ids(r) == ["s0", "s1"] and lunch(r) is None


def test_old_share_link_gets_a_free_lunch_and_keeps_every_stop_in_order():
    r = plan_sequence(sights(3), day(start="09:00", end="17:00"), M)
    assert ids(r) == ["s0", "s1", "s2"] and r["dropped"] == []
    stop = lunch(r)
    assert stop["id"] is None and in_window(stop)
    assert m(r["finish"]) <= m("17:00")


def test_shared_food_stop_in_the_window_becomes_the_lunch():
    seq = [place("s0", minutes=180, category=["heritage"]), food("dosa"), place("s1", minutes=60)]
    r = plan_sequence(seq, day(start="09:00", end="17:00"), M)
    assert [s["id"] for s in r["stops"]] == ["s0", "dosa", "s1"]
    assert lunch(r)["id"] == "dosa" and in_window(lunch(r))


def test_shared_plan_never_drops_a_stop_for_lunch():
    r = plan_sequence([place("top", minutes=180), place("low", minutes=180)], day(start="09:00", end="16:00"), M)
    assert ids(r) == ["top", "low"] and lunch(r) is None
    assert config.LUNCH_NO_FIT_NOTE in r["notes"]


def test_food_stop_planned_too_early_moves_into_the_lunch_window():
    ps = [place("fort", score=1.0, minutes=120), place("museum", score=0.9, minutes=120),
          food("dosa", score=0.95)]
    r = plan(ps, day(start="09:00", end="17:00"), M)
    stop = lunch(r)
    assert stop["id"] == "dosa" and in_window(stop)
    assert [s["id"] for s in r["stops"]].count("dosa") == 1


def test_day_whose_places_open_late_takes_lunch_first_then_leaves_later():
    # Every place opens at 16:00: lunch near the start at 12:30, then leave in time for 16:00, no long wait.
    late = [place(f"e{i}", hours=("16:00-21:00",), minutes=30, score=1 - i / 10) for i in range(3)]
    r = plan(late, day(start="12:00", end="20:00"), M)
    stop = lunch(r)
    assert stop is not None and stop["id"] is None and stop["visit_start"] == "12:30"
    first = r["stops"][1]
    assert first["arrive"] == first["visit_start"] == "16:00" and first["wait_minutes"] == 0
    # Lunch near the start point, then leave in time to reach the first place as it opens.
    assert m(r["suggested_departure"]) == m("16:00") - r["legs"][1]["minutes"]["high"]
    assert len(ids(r)) == 3 and not any(d["reason"] == "lunch" for d in r["dropped"])


def test_free_lunch_shows_the_real_free_time_from_the_end_of_the_stop_before():
    # A morning place, then nothing open until 13:30: the free lunch slot starts when that place (and its
    # zero-minute "eat near here" leg) ends, and its wait is the real gap to 12:30, not 0.
    morning = place("morning", hours=("09:00-11:00",), minutes=60, score=1.0)
    later = place("later", hours=("13:30-17:00",), minutes=60, score=0.9)
    r = plan([morning, later], day(start="09:00", end="17:00"), M)
    i = next(k for k, s in enumerate(r["stops"]) if s["kind"] == "lunch")
    slot, before = r["stops"][i], r["stops"][i - 1]
    assert slot["id"] is None and before["id"] == "morning"
    assert r["legs"][i]["minutes"]["high"] == 0
    assert slot["arrive"] == before["depart"] != r["start"]
    assert slot["visit_start"] == "12:30"
    assert slot["wait_minutes"] == m("12:30") - m(before["depart"]) > 0


def test_free_lunch_first_counts_its_wait_from_the_day_start():
    late = [place(f"e{i}", hours=("16:00-21:00",), minutes=30, score=1 - i / 10) for i in range(3)]
    r = plan(late, day(start="12:00", end="20:00"), M)
    slot = lunch(r)
    assert slot["arrive"] == "12:00" and slot["visit_start"] == "12:30" and slot["wait_minutes"] == 30
