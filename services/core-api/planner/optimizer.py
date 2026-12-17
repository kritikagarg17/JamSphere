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


def plan(candidates, constraints, matrix):
    """Build a day plan.

    candidates: place dicts with score and zone (plus opening_hours, closed_days, access,
    avg_visit_minutes, needs_cab, lat, lng). constraints: date, start, end, start_zone,
    end_zone (default start_zone), group, max_stops (default 6). matrix: travel.TravelMatrix.
    Raises ValueError for bad constraints.
    """
    c = _constraints(constraints or {}, matrix)
    ids = [p.get("id") for p in candidates]
    if len(ids) != len(set(ids)) or None in ids:
        raise ValueError("candidate ids must be present and unique")
    pool, dropped = _prefilter(candidates, c, matrix)
    search = _Search(pool, c, matrix)
    seq, finish = search.run()

    stops, legs = [], []
    prev_name = c["start_zone"]
    # A long wait before the first stop becomes a later departure: leave later, arrive at opening.
    shift = 0
    if seq and seq[0][2] - seq[0][1] > config.MAX_WAIT_MIN:
        shift = seq[0][2] - seq[0][1]
        seq[0] = (seq[0][0], seq[0][2], *seq[0][2:])
    for order, (i, arrive, begin, depart, win, leg) in enumerate(seq, start=1):
        p = pool[i]
        legs.append(_leg_out(leg, prev_name, p.get("name")))
        stops.append({
            "order": order, "id": p["id"], "name": p.get("name"), "zone": p["zone"],
            "access": p.get("access"), "score": p.get("score"),
            "arrive": hhmm(arrive), "visit_start": hhmm(begin), "depart": hhmm(depart),
            "wait_minutes": begin - arrive, "visit_minutes": p["avg_visit_minutes"],
            "open_window": None if p.get("access") == EXTERIOR else f"{hhmm(win[0])}-{hhmm(win[1])}",
        })
        prev_name = p.get("name")
    if seq:
        legs.append(_leg_out(search.back[seq[-1][0]], prev_name, c["end_zone"]))
    chosen = {i for i, *_ in seq}
    chosen_order = [i for i, *_ in seq]
    dropped += [_why_not(search, i, chosen_order) for i in range(len(pool)) if i not in chosen]
    order = {p["id"]: n for n, p in enumerate(sorted(candidates, key=lambda p: (-float(p.get("score") or 0), p["id"])))}
    dropped.sort(key=lambda d: order[d["id"]])

    return {
        "date": c["date"].isoformat(), "weekday": c["weekday"], "start": hhmm(c["start"]),
        "end": hhmm(c["end"]), "suggested_departure": hhmm(c["start"] + shift), "start_zone": c["start_zone"], "end_zone": c["end_zone"],
        "group": c["group"], "stops": stops, "legs": legs,
        "total_score": round(sum(search.scores[i] for i in chosen), 6),
        "travel_minutes_high": sum(leg["minutes"]["high"] for leg in legs),
        "objective": round(sum(search.values[i] for i in chosen)
                           - search.penalty * sum(leg["minutes"]["high"] for leg in legs), 6),
        "total_fare_inr": {"low": sum(leg["fare_inr"]["low"] for leg in legs),
                           "high": sum(leg["fare_inr"]["high"] for leg in legs)},
        "finish": hhmm(finish), "dropped": dropped,
        "notes": ["Times and fares are approximate; travel times use the high estimate.", config.FARE_NOTE],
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
    after the stops before it, otherwise it is dropped with a reason. Returns the same shape as plan().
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
        begin, win = placed
        back = choose_leg(p["zone"], c["end_zone"], p, None, group, matrix)
        if begin + d + back["minutes"]["high"] > c["end"]:
            dropped.append(_drop(p, "out_of_time", "no time left to visit it and get back by the end time"))
            continue
        kept.append((p, t + leg["minutes"]["high"], begin, begin + d, win, leg))
        t, prev = begin + d, p

    shift = 0
    if kept and kept[0][2] - kept[0][1] > config.MAX_WAIT_MIN:
        shift = kept[0][2] - kept[0][1]
        kept[0] = (kept[0][0], kept[0][2], *kept[0][2:])
    stops, legs, prev_name = [], [], c["start_zone"]
    for order, (p, arrive, begin, depart, win, leg) in enumerate(kept, start=1):
        legs.append(_leg_out(leg, prev_name, p.get("name")))
        stops.append({
            "order": order, "id": p["id"], "name": p.get("name"), "zone": p["zone"], "access": p.get("access"),
            "arrive": hhmm(arrive), "visit_start": hhmm(begin), "depart": hhmm(depart),
            "wait_minutes": begin - arrive, "visit_minutes": p["avg_visit_minutes"],
            "open_window": None if p.get("access") == EXTERIOR else f"{hhmm(win[0])}-{hhmm(win[1])}",
        })
        prev_name = p.get("name")
    finish = c["start"]
    if kept:
        last = kept[-1][0]
        back = choose_leg(last["zone"], c["end_zone"], last, None, group, matrix)
        legs.append(_leg_out(back, prev_name, c["end_zone"]))
        finish = kept[-1][3] + back["minutes"]["high"]
    return {
        "date": c["date"].isoformat(), "weekday": c["weekday"], "start": hhmm(c["start"]),
        "end": hhmm(c["end"]), "suggested_departure": hhmm(c["start"] + shift), "start_zone": c["start_zone"],
        "end_zone": c["end_zone"], "group": group, "stops": stops, "legs": legs,
        "travel_minutes_high": sum(leg["minutes"]["high"] for leg in legs),
        "total_fare_inr": {"low": sum(leg["fare_inr"]["low"] for leg in legs),
                           "high": sum(leg["fare_inr"]["high"] for leg in legs)},
        "finish": hhmm(finish), "dropped": dropped,
        "notes": ["Times and fares are approximate; travel times use the high estimate.", config.FARE_NOTE],
    }
