"""S4-5: the hallucination harness. 100 seeded plans, three ways each, against the real place data.

Two known defects are pinned with strict xfail, so CI stays green while they are open and fails the day
they are fixed until the marker is removed. See docs/sprint-4-eval.md.
"""
import copy
import logging
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from evaluation import hallucination as h  # noqa: E402
from explain import TemplateExplainer  # noqa: E402
from itinerary.service import build_itinerary  # noqa: E402


@pytest.fixture(scope="module")
def world():
    return h.World.load()


@pytest.fixture(scope="module")
def summary(world):
    logging.disable(logging.WARNING)
    try:
        return h.run(h.SEED, h.CASES, world)
    finally:
        logging.disable(logging.NOTSET)


def kinds(violations):
    return {v["problem"].split(":")[0] for v in violations}


# --- the run ---------------------------------------------------------------------------------------------

def test_hundred_cases_with_every_edge_case_within_the_time_budget(summary):
    assert summary["cases"] == 100
    assert tuple(summary["edge_cases"]) == h.EDGE_LABELS
    assert summary["elapsed_s"] < h.TIME_BUDGET_S
    assert summary["stops_per_plan"]["total"] > 200  # plans are not trivially empty


def test_only_the_no_interests_case_is_refused_and_cleanly(summary):
    assert [(r["label"], r["code"]) for r in summary["requests_rejected"]] == [("no_interests", "invalid_parameter")]
    assert set(summary["plans_per_mode"].values()) == {99}


def test_exterior_only_places_are_planned_and_event_based_never(summary):
    assert summary["stops_by_access"].get("exterior_only", 0) > 0
    assert "event_based" not in summary["stops_by_access"]
    assert summary["event_based_filtered_out"] > 0


def test_ai_service_down_gives_valid_plans_with_template_reasons_only(summary):
    down = summary["modes"]["down"]
    assert down["source"] == {"baseline": 99}
    assert down["ai_reasons"] == 0 and down["template_reasons"] == down["stops"]
    assert set(down["why_fallback"]) <= {"error", "None"}  # None: an empty plan has nothing to explain
    assert down["reason_violations"] == 0


def test_normal_mode_reasons_have_only_data_facts(summary):
    assert summary["modes"]["normal"]["reason_violations"] == 0
    assert summary["modes"]["normal"]["ai_reasons"] == summary["modes"]["normal"]["stops"]


def test_control_group_no_faithful_rewrite_is_rejected(summary):
    assert summary["control"]["faithful_rewrites"] > 200
    assert summary["control"]["false_rejections"] == 0, summary["control"]["examples"]


def test_every_lie_type_is_injected(summary):
    assert set(summary["lies"]["injected"]) == set(h.LIE_TYPES)
    assert all(n >= 10 for n in summary["lies"]["injected"].values())


def test_every_lie_except_an_invented_name_is_caught(summary):
    missed = {m["type"] for m in summary["lies"]["missed"]}
    assert missed <= {"invented_place"}
    # A lie that got through is shown, and the reason check flags every one of them.
    assert summary["modes"]["liar"]["reason_violations"] == summary["lies"]["missed_total"]


def test_the_only_plan_violation_is_the_hidden_lunch_wait(summary):
    assert kinds(v for v in summary["violations"] if v["check"] == "plan") <= {"wait"}
    assert {v["mode"] for v in summary["violations"] if v["check"] == "reason"} <= {"liar"}


@pytest.mark.xfail(strict=True, reason="known: explain.validate only knows names in the data, so an invented "
                                       "place name passes (docs/sprint-4-eval.md, finding 1)")
def test_all_injected_lies_are_caught(summary):
    assert summary["lies"]["missed_total"] == 0


@pytest.mark.xfail(strict=True, reason="known: the free lunch slot reports wait_minutes 0 even when the visitor "
                                       "arrives long before 12:30 (docs/sprint-4-eval.md, finding 2)")
def test_no_plan_violations(summary):
    assert not [v for v in summary["violations"] if v["problem"].startswith("wait")]


def test_cli_exit_code_and_json(tmp_path):
    out = tmp_path / "s.json"
    code = h.main(["--cases", "20", "--json", str(out)])
    assert out.exists()
    assert code in (0, 1)


# --- the checks catch what they claim to (each is fed a broken plan) ---------------------------------

def _plan(world, label):
    case = next(c for c in h.make_cases(world) if c["label"] == label)
    req = h._request(case, world)
    resp = build_itinerary(req, world.places, world.matrix, world.area_zone_map, h.dead_url(), 0.5,
                           TemplateExplainer())
    assert not h.check_plan(resp, req, world)
    return resp, req


def _first_place(resp):
    return next(s for s in resp["itinerary"]["stops"] if s["id"] is not None)


@pytest.mark.parametrize("break_it, expected", [
    (lambda r, w: _first_place(r).update(id="not-a-real-place"), "unknown_id"),
    (lambda r, w: _first_place(r).update(visit_start="03:00", arrive="03:00",
                                         depart=f"03:{_first_place(r)['visit_minutes']:02d}"
                                         if _first_place(r)["visit_minutes"] < 60 else "04:59"), "hours"),
    (lambda r, w: r["itinerary"]["legs"][0]["minutes"].update(high=1), "travel"),
    (lambda r, w: _first_place(r).update(verification="visited"), "data"),
    (lambda r, w: r["itinerary"]["stops"].extend([copy.deepcopy(_first_place(r))] * 9), "max_stops"),
])
def test_plan_checks_catch_broken_plans(world, break_it, expected):
    resp, req = _plan(world, "seniors_with_kids")
    broken = copy.deepcopy(resp)
    break_it(broken, world)
    assert expected in kinds({"problem": p} for p in h.check_plan(broken, req, world))


def test_lunch_check_catches_a_lunch_outside_the_window(world):
    resp, req = _plan(world, "seniors_with_kids")
    lunch = next(s for s in resp["itinerary"]["stops"] if s["kind"] == "lunch")
    lunch.update(visit_start="15:00", depart="15:45", arrive="15:00", wait_minutes=0)
    assert "lunch" in kinds({"problem": p} for p in h.check_plan(resp, req, world))


def test_event_based_and_exterior_checks(world):
    resp, req = _plan(world, "exterior_only_reach")
    ext = next(s for s in resp["itinerary"]["stops"] if s["access"] == "exterior_only")
    ext["open_window"] = "09:00-17:00"
    assert "access" in kinds({"problem": p} for p in h.check_plan(resp, req, world))


@pytest.mark.parametrize("text, problem", [
    ("Matches heritage; confirm hours before you go. 99 min by cab.", "number"),
    ("Matches heritage; open for your visit.", "open claim without checked hours"),
    ("Matches heritage. 10 min by cab.", "caution missing"),
    ("Matches heritage; confirm hours before you go. Visited by us.", "visited claim"),
    ("Matches heritage; confirm hours before you go. Entry is free.", "fee claim"),
    ("Matches heritage; confirm hours before you go. Then Jubilee Park.", "place not in plan"),
])
def test_reason_check_catches_unsupported_facts(world, text, problem):
    stop = {"id": "bistupur-jama-masjid", "open_window": "05:00-21:00"}
    leg = {"minutes": {"low": 10, "high": 10}}
    found = h.check_reason(text, stop, leg, ["Bistupur Jama Masjid", "Bistupur & Northern Town"], world)
    assert any(f.startswith(problem) for f in found), found


def test_template_reason_passes_the_reason_check(world):
    stop = {"id": "bistupur-jama-masjid", "open_window": "05:00-21:00"}
    leg = {"minutes": {"low": 10, "high": 10}}
    text = "Matches heritage; confirm hours before you go. 10 min by reserved auto."
    assert h.check_reason(text, stop, leg, ["Bistupur Jama Masjid", "Bistupur & Northern Town"], world) == []


def test_same_seed_same_cases(world):
    assert h.make_cases(world, 7, 40) == h.make_cases(world, 7, 40)
    assert h.make_cases(world, 7, 40) != h.make_cases(world, 8, 40)
