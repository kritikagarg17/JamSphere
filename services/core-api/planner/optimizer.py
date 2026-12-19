"""Day-plan optimizer. Pure and deterministic: no I/O, no randomness, no LLM.

plan(candidates, constraints, matrix) picks the subset and order of places that maximises total
score while every visit sits inside one opening window, travel uses the matrix high estimate, and
the trip returns to end_zone by the end time. See docs/optimizer.md.
"""
from datetime import date as Date

from places import DAYS, day_windows

from . import config
from .modes import choose_leg

GROUPS = {"kids", "seniors", "couple", "friends", "solo"}
EXTERIOR = "exterior_only"


def _min(hhmm, field):
    try:
        h, m = str(hhmm).split(":")
        value = int(h) * 60 + int(m)
    except (ValueError, AttributeError):
        raise ValueError(f"{field} must be HH:MM, got {hhmm!r}") from None
    if not 0 <= value <= 24 * 60 or not 0 <= int(m) < 60:
        raise ValueError(f"{field} {hhmm!r} is out of range")
    return value


def hhmm(minutes):
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _constraints(c, matrix):
    day = c.get("date")
    try:
        day = day if isinstance(day, Date) else Date.fromisoformat(str(day))
    except ValueError:
        raise ValueError(f"date must be YYYY-MM-DD, got {c.get('date')!r}") from None
    start, end = _min(c.get("start"), "start"), _min(c.get("end"), "end")
    if end <= start:
        raise ValueError("end must be after start")
    start_zone = c.get("start_zone")
    end_zone = c.get("end_zone") or start_zone
    for z, name in ((start_zone, "start_zone"), (end_zone, "end_zone")):
        if not matrix.has_zone(z):
            raise ValueError(f"unknown {name} {z!r}")
    group = c.get("group") or []
    group = {group} if isinstance(group, str) else set(group)
    if group - GROUPS:
        raise ValueError(f"unknown group {sorted(group - GROUPS)}")
    max_stops = c.get("max_stops", config.DEFAULT_MAX_STOPS)
    if not isinstance(max_stops, int) or isinstance(max_stops, bool) or max_stops < 0:
        raise ValueError("max_stops must be a whole number >= 0")
    return {"date": day, "weekday": DAYS[day.weekday()], "start": start, "end": end,
            "start_zone": start_zone, "end_zone": end_zone, "group": sorted(group), "max_stops": max_stops}


def windows(place, weekday):
    """Open windows for the day. exterior_only places have no hours constraint."""
    if place.get("access") == EXTERIOR:
        return [(0, 24 * 60)]
    return day_windows(place, weekday)


def fit(arrive, duration, wins, max_wait=config.MAX_WAIT_MIN):
    """Earliest (visit_start, window) for a visit that must sit inside one window, or None.

    Arriving inside a window with enough time left: start now. Arriving before a window opens:
    wait if the wait is max_wait or less (None = any wait). Otherwise the place does not fit here.
    """
    for s, e in wins:
        begin = max(arrive, s)
        if (max_wait is None or begin - arrive <= max_wait) and begin + duration <= e:
            return begin, (s, e)
    return None


def _max_wait(position):
    """The first stop may wait any time (the visitor leaves later); later stops use MAX_WAIT_MIN."""
    return None if position == 0 else config.MAX_WAIT_MIN


def _drop(place, reason, detail):
    return {"id": place["id"], "name": place.get("name"), "reason": reason, "detail": detail}


def _prefilter(candidates, c, matrix):
    ordered = sorted(candidates, key=lambda p: (-float(p.get("score") or 0), p["id"]))
    pool, dropped = [], []
    day_name = c["date"].strftime("%A") + "s"
    for p in ordered:
        if p.get("access") == "event_based":
            dropped.append(_drop(p, "event_based", "event-based place: no regular hours to plan around"))
        elif not isinstance(p.get("avg_visit_minutes"), int) or p["avg_visit_minutes"] <= 0:
            dropped.append(_drop(p, "missing_data", "visit duration unknown"))
        elif not matrix.has_zone(p.get("zone")):
            dropped.append(_drop(p, "missing_data", f"zone unknown ({p.get('zone')!r})"))
        elif not windows(p, c["weekday"]):
            dropped.append(_drop(p, "closed", f"closed on {day_name}"))
        elif len(pool) < config.SEARCH_POOL:
            pool.append(p)
        else:
            dropped.append(_drop(p, "low_score", f"outside the top {config.SEARCH_POOL} open places"))
    return pool, dropped


class _Search:
    def __init__(self, pool, c, matrix):
        self.pool, self.c = pool, c
        self.scores = [round(float(p.get("score") or 0), 9) for p in pool]
        top = max((sc for sc in self.scores if sc > 0), default=1.0)
        self.values = [max(0.0, sc) / top for sc in self.scores]  # best candidate = 1.0
        self.penalty = config.TRAVEL_PENALTY_PER_MIN
        self.wins = [windows(p, c["weekday"]) for p in pool]
        n, group = len(pool), c["group"]
        # Legs: START -> i, i -> j, i -> END. Index n means the trip's start/end point.
        self.go = [choose_leg(c["start_zone"], p["zone"], None, p, group, matrix) for p in pool]
        self.back = [choose_leg(p["zone"], c["end_zone"], p, None, group, matrix) for p in pool]
        self.between = [[None if i == j else choose_leg(a["zone"], b["zone"], a, b, group, matrix)
                         for j, b in enumerate(pool)] for i, a in enumerate(pool)]
        self.home = choose_leg(c["start_zone"], c["end_zone"], None, None, group, matrix)
        self.best = None
        self.best_key = None

    def _consider(self, seq, net, t_depart, fare_high):
        if seq:
            back = self.back[seq[-1][0]]["minutes"]["high"]
            finish, net = t_depart + back, net - self.penalty * back
        else:
            finish = self.c["start"]
        if finish > self.c["end"]:
            return
        key = (-round(net, 9), finish, fare_high, tuple(self.pool[i]["id"] for i, *_ in seq))
        if self.best_key is None or key < self.best_key:
            self.best_key, self.best = key, (list(seq), finish)

    def run(self):
        self._dfs([], 0.0, self.c["start"], 0, 0)
        return self.best

    def _dfs(self, seq, net, t, used, fare_high):
        """net = sum of normalised scores minus the travel penalty so far."""
        self._consider(seq, net, t, fare_high + (self.back[seq[-1][0]]["fare_inr"]["high"] if seq else 0))
        left = self.c["max_stops"] - len(seq)
        if left <= 0:
            return
        remaining = sorted((self.values[i] for i in range(len(self.pool)) if not used >> i & 1), reverse=True)
        if self.best_key is not None and net + sum(remaining[:left]) < -self.best_key[0] - 1e-9:
            return  # even the best remaining places, with no more travel, cannot beat the plan we have
        last = seq[-1][0] if seq else None
        for i, p in enumerate(self.pool):
            if used >> i & 1:
                continue
            leg = self.go[i] if last is None else self.between[last][i]
            arrive = t + leg["minutes"]["high"]
            placed = fit(arrive, p["avg_visit_minutes"], self.wins[i], _max_wait(len(seq)))
            if placed is None:
                continue
            begin, win = placed
            depart = begin + p["avg_visit_minutes"]
            if depart + self.back[i]["minutes"]["high"] > self.c["end"]:
                continue  # could not get back in time
            seq.append((i, arrive, begin, depart, win, leg))
            self._dfs(seq, net + self.values[i] - self.penalty * leg["minutes"]["high"], depart, used | 1 << i, fare_high + leg["fare_inr"]["high"])
            seq.pop()


def _feasible(search, order):
    """True if visiting pool indices in this order fits hours, waits and the end time."""
    t, last = search.c["start"], None
    for pos, i in enumerate(order):
        leg = search.go[i] if last is None else search.between[last][i]
        placed = fit(t + leg["minutes"]["high"], search.pool[i]["avg_visit_minutes"], search.wins[i], _max_wait(pos))
        if placed is None:
            return False
        t, last = placed[0] + search.pool[i]["avg_visit_minutes"], i
    return last is None or t + search.back[last]["minutes"]["high"] <= search.c["end"]


def _why_not(search, i, chosen):
    c, p = search.c, search.pool[i]
    go, back, d = search.go[i]["minutes"]["high"], search.back[i]["minutes"]["high"], p["avg_visit_minutes"]
    earliest, latest_leave = c["start"] + go, c["end"] - back
    if earliest + d > latest_leave:
        return _drop(p, "too_far", f"{go} min there and {back} min back leave no time for a {d} min visit")
    if not any(max(s, earliest) + d <= min(e, latest_leave) for s, e in search.wins[i]):
        hours = ", ".join(f"{hhmm(s)}-{hhmm(e)}" for s, e in search.wins[i])
        return _drop(p, "closed", f"not open for {d} min while you can be there (open {hours})")
    too_far = _drop(p, "too_far", "fits in the day, but the extra travel time costs more than the place adds")
    if len(chosen) >= c["max_stops"]:
        # Could it replace a lower-scoring stop? Then travel, not score, kept it out.
        for k, j in enumerate(chosen):
            if search.values[i] > search.values[j]:
                swapped = chosen[:k] + chosen[k + 1:]
                if any(_feasible(search, swapped[:x] + [i] + swapped[x:]) for x in range(len(swapped) + 1)):
                    return too_far
        return _drop(p, "out_of_time", f"stop limit of {c['max_stops']} reached with higher-scoring places")
    if any(_feasible(search, chosen[:k] + [i] + chosen[k:]) for k in range(len(chosen) + 1)):
        return too_far
    return _drop(p, "out_of_time", "did not fit alongside higher-scoring stops")


def _leg_out(leg, from_name, to_name):
    return {"from": from_name, "to": to_name, **leg}



# --- lunch ------------------------------------------------------------------------------------

def _no_travel(reason):
    return {"mode": "none", "mode_reason": reason, "minutes": {"low": 0, "high": 0},
            "fare_inr": {"low": 0, "high": 0}, "fare_note": None, "verification": "estimated", "same_zone": True}


def is_food(place):
    return config.LUNCH_CATEGORY in [str(x).lower() for x in (place.get("category") or [])]


def _lunch_minutes(place):
    return config.LUNCH_MINUTES if place is None else max(config.LUNCH_MINUTES, place["avg_visit_minutes"])


def _retime(items, c, matrix):
    """Time items in order with the optimizer's rules. items: (place or None, kind) pairs; None is the free
    lunch slot, taken wherever the visitor is. Returns (rows, back_leg, finish), or None if anything breaks:
    a place not open for its whole visit, a wait over the limit, lunch outside 12:30-14:00, or a late finish.
    """
    t, prev, rows = c["start"], None, []
    for p, kind in items:
        places_before = sum(r[0] is not None for r in rows)  # the first place may wait any time, as in the search
        if p is None:
            begin = max(t, config.LUNCH_EARLIEST)
            if begin > config.LUNCH_LATEST:
                return None
            rows.append((None, kind, t, begin, begin + config.LUNCH_MINUTES, None,
                         _no_travel("lunch near where you are: no travel")))
            t = begin + config.LUNCH_MINUTES
            continue
        leg = choose_leg(prev["zone"] if prev else c["start_zone"], p["zone"], prev, p, c["group"], matrix)
        arrive = t + leg["minutes"]["high"]
        wins = windows(p, c["weekday"])
        if kind == "lunch":
            d = _lunch_minutes(p)
            placed = fit(arrive, d, [(max(s, config.LUNCH_EARLIEST), e) for s, e in wins], _max_wait(places_before))
            if placed is None or placed[0] > config.LUNCH_LATEST:
                return None
            placed = (placed[0], next(w for w in wins if w[0] <= placed[0] < w[1]))
        else:
            d = p["avg_visit_minutes"]
            placed = fit(arrive, d, wins, _max_wait(places_before))
            if placed is None:
                return None
        begin, win = placed
        rows.append((p, kind, arrive, begin, begin + d, win, leg))
        t, prev = begin + d, p
    if prev is None and c["start_zone"] == c["end_zone"]:
        back = _no_travel("you are already there")
    else:
        back = choose_leg(prev["zone"] if prev else c["start_zone"], c["end_zone"], prev, None, c["group"], matrix)
    finish = t + back["minutes"]["high"] if rows else c["start"]
    if finish > c["end"]:
        return None
    return rows, back, finish


def _best_insert(visits, lunch, c, matrix):
    """Try lunch (a place or None) at every position; the timing that finishes earliest, or None."""
    best = None
    for k in range(len(visits) + 1):
        items = [(p, "visit") for p in visits[:k]] + [(lunch, "lunch")] + [(p, "visit") for p in visits[k:]]
        timed = _retime(items, c, matrix)
        if timed is not None and (best is None or timed[2] < best[2]):
            best = timed
    return best


def _place_lunch(visits, food, c, matrix, ranked):
    """Lunch for these visits: a food stop already in the plan, then the ranked food places, then the free slot.

    ranked: a food stop of the plan may move to any position to become lunch. A shared plan (not ranked)
    keeps its order, so its food stops can become lunch only where they already are.
    """
    for k, p in enumerate(visits):
        if p in food:
            if ranked:
                timed = _best_insert(visits[:k] + visits[k + 1:], p, c, matrix)
            else:
                timed = _retime([(q, "lunch" if j == k else "visit") for j, q in enumerate(visits)], c, matrix)
            if timed is not None:
                return timed
    for p in food:
        if p not in visits:
            timed = _best_insert(visits, p, c, matrix)
            if timed is not None:
                return timed
    return _best_insert(visits, None, c, matrix)


def _with_lunch(visits, food, c, matrix, ranked, rank):
    """Add lunch to a day longer than six hours. Returns (timed, removed, note).

    timed is None when the day needs no lunch or none can fit; the caller then keeps the plan as it was.
    ranked (a ranked plan, not a shared one): drop the lowest-ranked visit (by rank, never the lunch) and retry until lunch fits. The loop
    ends because each round removes a visit and it stops at one; if lunch still cannot fit, nothing is dropped.
    """
    if c["end"] - c["start"] <= config.LUNCH_MIN_DAY_MIN or not visits:
        return None, [], None  # a short day, or nothing planned: no lunch stop on its own
    earliest = max(c["start"], config.LUNCH_EARLIEST)
    if earliest > config.LUNCH_LATEST or earliest + config.LUNCH_MINUTES > c["end"]:
        return None, [], config.LUNCH_OUTSIDE_NOTE
    left, removed = list(visits), []
    while True:
        timed = _place_lunch(left, [p for p in food if p not in removed], c, matrix, ranked)
        if timed is not None:
            return timed, removed, None
        if not ranked or len(left) <= 1:  # never empty the day for lunch
            return None, [], config.LUNCH_NO_FIT_NOTE
        worst = max(left, key=rank)
        left.remove(worst)
        removed.append(worst)


def _stop_out(order, p, kind, arrive, begin, depart, win):
    if p is None:
        return {"order": order, "kind": "lunch", "id": None, "name": config.LUNCH_BREAK_NAME, "zone": None,
                "access": None, "arrive": hhmm(arrive), "visit_start": hhmm(begin), "depart": hhmm(depart),
                "wait_minutes": begin - arrive, "visit_minutes": depart - begin, "open_window": None}
    return {"order": order, "kind": kind, "id": p["id"], "name": p.get("name"), "zone": p["zone"],
            "access": p.get("access"), "arrive": hhmm(arrive), "visit_start": hhmm(begin), "depart": hhmm(depart),
            "wait_minutes": begin - arrive, "visit_minutes": depart - begin,
            "open_window": None if p.get("access") == EXTERIOR else f"{hhmm(win[0])}-{hhmm(win[1])}"}


def _assemble(rows, back, finish, c, with_score):
    """Stops and legs from timed rows. A long wait before the first place becomes a later departure: from the
    start point (suggested_departure), or, after a free lunch at the start, from the lunch spot."""
    rows = list(rows)
    shift = 0
    first = next((k for k, r in enumerate(rows) if r[0] is not None), None)
    if first is not None and rows[first][3] - rows[first][2] > config.MAX_WAIT_MIN:
        # Only a free lunch can come before the first place, and it is taken at the start point, so the
        # visitor leaves the start point later either way.
        begin, leg = rows[first][3], rows[first][6]
        shift = begin - leg["minutes"]["high"] - c["start"]
        rows[first] = (*rows[first][:2], begin, *rows[first][3:])
    stops, legs, prev_name = [], [], c["start_zone"]
    for order, (p, kind, arrive, begin, depart, win, leg) in enumerate(rows, start=1):
        stop = _stop_out(order, p, kind, arrive, begin, depart, win)
        if with_score:
            stop["score"] = None if p is None else p.get("score")
        stops.append(stop)
        legs.append(_leg_out(leg, prev_name, stop["name"]))
        if p is not None:
            prev_name = p.get("name")
    if rows:
        legs.append(_leg_out(back, prev_name, c["end_zone"]))
    return stops, legs, shift


def _totals(legs):
    return {"travel_minutes_high": sum(leg["minutes"]["high"] for leg in legs),
            "total_fare_inr": {"low": sum(leg["fare_inr"]["low"] for leg in legs),
                               "high": sum(leg["fare_inr"]["high"] for leg in legs)}}


def _lunch_food(candidates, c, matrix, exclude):
    """Food places from the ranked list that lunch may use: plannable, regular hours, best score first."""
    ok = [p for p in candidates if p["id"] not in exclude and is_food(p) and p.get("access") == "regular"
          and _unplannable(p, c, matrix) is None]
    return sorted(ok, key=lambda p: (-float(p.get("score") or 0), p["id"]))


def _lunch_notes(timed, removed, note):
    notes = [note] if note else []
    if removed:
        names = ", ".join(p.get("name") or p["id"] for p in removed)
        notes.append(config.LUNCH_DROPPED_NOTE.format(names=names, were="was" if len(removed) == 1 else "were"))
    if timed is not None and any(r[0] is None for r in timed[0]):
        notes.append(config.LUNCH_FREE_NOTE)
    return notes


def plan(candidates, constraints, matrix):
    """Build a day plan.

    candidates: place dicts with score and zone (plus opening_hours, closed_days, access,
    avg_visit_minutes, needs_cab, lat, lng, category). constraints: date, start, end, start_zone,
    end_zone (default start_zone), group, max_stops (default 6), lunch (default True: a day longer than
    six hours gets a lunch stop, which does not count toward max_stops). matrix: travel.TravelMatrix.
    Raises ValueError for bad constraints.
    """
    c = _constraints(constraints or {}, matrix)
    ids = [p.get("id") for p in candidates]
    if len(ids) != len(set(ids)) or None in ids:
        raise ValueError("candidate ids must be present and unique")
    pool, dropped = _prefilter(candidates, c, matrix)
    search = _Search(pool, c, matrix)
    seq, _ = search.run()
    chosen_order = [i for i, *_ in seq]
    dropped += [_why_not(search, i, chosen_order) for i in range(len(pool)) if i not in set(chosen_order)]

    visits = [pool[i] for i in chosen_order]
    rank = {p["id"]: n for n, p in enumerate(sorted(candidates, key=lambda p: (-float(p.get("score") or 0), p["id"])))}
    timed, removed, lunch_note = None, [], None
    if (constraints or {}).get("lunch", True):
        food = _lunch_food(candidates, c, matrix, exclude=set())
        timed, removed, lunch_note = _with_lunch(visits, food, c, matrix, True, lambda p: rank[p["id"]])
    if timed is None:
        timed = _retime([(p, "visit") for p in visits], c, matrix)
    rows, back, finish = timed
    in_plan = {r[0]["id"] for r in rows if r[0] is not None}
    dropped = [d for d in dropped if d["id"] not in in_plan]
    dropped += [_drop(p, "lunch", "left out to make room for the lunch break") for p in removed]
    dropped.sort(key=lambda d: rank[d["id"]])

    stops, legs, shift = _assemble(rows, back, finish, c, with_score=True)
    places = [r[0] for r in rows if r[0] is not None]
    top = max((sc for sc in search.scores if sc > 0), default=1.0)
    values = [max(0.0, round(float(p.get("score") or 0), 9)) / top for p in places]  # as in _Search
    totals = _totals(legs)
    return {
        "date": c["date"].isoformat(), "weekday": c["weekday"], "start": hhmm(c["start"]),
        "end": hhmm(c["end"]), "suggested_departure": hhmm(c["start"] + shift), "start_zone": c["start_zone"],
        "end_zone": c["end_zone"], "group": c["group"], "stops": stops, "legs": legs,
        "total_score": round(sum(round(float(p.get("score") or 0), 9) for p in places), 6),
        "travel_minutes_high": totals["travel_minutes_high"],
        "objective": round(sum(values) - search.penalty * totals["travel_minutes_high"], 6),
        "total_fare_inr": totals["total_fare_inr"],
        "finish": hhmm(finish), "dropped": dropped,
        "notes": ["Times and fares are approximate; travel times use the high estimate.", config.FARE_NOTE]
        + _lunch_notes(timed, removed, lunch_note),
    }


def _unplannable(p, c, matrix):
    """The prefilter's reasons, for one place: a drop entry, or None if the place can be planned."""
    if p.get("access") == "event_based":
        return _drop(p, "event_based", "event-based place: no regular hours to plan around")
    if not isinstance(p.get("avg_visit_minutes"), int) or p["avg_visit_minutes"] <= 0:
        return _drop(p, "missing_data", "visit duration unknown")
    if not matrix.has_zone(p.get("zone")):
        return _drop(p, "missing_data", f"zone unknown ({p.get('zone')!r})")
    if not windows(p, c["weekday"]):
        return _drop(p, "closed", f"closed on {c['date'].strftime('%A')}s")
    return None


def plan_sequence(places, constraints, matrix):
    """Time a fixed list of places in the given order (a shared plan), with the same rules as plan().

    No ranking and no reordering: each place is kept if it fits opening hours, waits and the end time
    after the stops before it, otherwise it is dropped with a reason. A day longer than six hours gets
    lunch: a food stop of the plan that falls in the lunch window, else a free slot. Nothing is added
    and nothing is dropped for lunch; if it cannot fit, a note says so. Returns the same shape as plan().
    """
    c = _constraints(constraints or {}, matrix)
    group, kept, dropped = c["group"], [], []
    t, prev = c["start"], None
    for p in places:
        bad = _unplannable(p, c, matrix)
        if bad:
            dropped.append(bad)
            continue
        leg = choose_leg(prev["zone"] if prev else c["start_zone"], p["zone"], prev, p, group, matrix)
        d = p["avg_visit_minutes"]
        placed = fit(t + leg["minutes"]["high"], d, windows(p, c["weekday"]), _max_wait(len(kept)))
        if placed is None:
            dropped.append(_drop(p, "closed", f"not open for {d} min when you would reach it"))
            continue
        begin, _ = placed
        back = choose_leg(p["zone"], c["end_zone"], p, None, group, matrix)
        if begin + d + back["minutes"]["high"] > c["end"]:
            dropped.append(_drop(p, "out_of_time", "no time left to visit it and get back by the end time"))
            continue
        kept.append(p)
        t, prev = begin + d, p

    timed, removed, lunch_note = None, [], None
    if (constraints or {}).get("lunch", True):
        food = [p for p in kept if is_food(p) and p.get("access") == "regular"]
        timed, removed, lunch_note = _with_lunch(kept, food, c, matrix, False, None)
    if timed is None:
        timed = _retime([(p, "visit") for p in kept], c, matrix)
    rows, back, finish = timed
    stops, legs, shift = _assemble(rows, back, finish, c, with_score=False)
    totals = _totals(legs)
    return {
        "date": c["date"].isoformat(), "weekday": c["weekday"], "start": hhmm(c["start"]),
        "end": hhmm(c["end"]), "suggested_departure": hhmm(c["start"] + shift), "start_zone": c["start_zone"],
        "end_zone": c["end_zone"], "group": group, "stops": stops, "legs": legs, **totals,
        "finish": hhmm(finish), "dropped": dropped,
        "notes": ["Times and fares are approximate; travel times use the high estimate.", config.FARE_NOTE]
        + _lunch_notes(timed, removed, lunch_note),
    }
