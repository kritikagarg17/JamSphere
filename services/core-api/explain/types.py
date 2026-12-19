"""The Explainer interface and the data it gets."""
from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class PlanContext:
    """stops and legs as in the response (legs[i] leads into stops[i]); places: every place, by id.
    matched: interest words the ranker matched, by place id. ai_down: why ai-service is known to be
    unreachable for this plan (timeout or error), or None."""
    stops: list
    legs: list
    places: dict
    group: list = field(default_factory=list)
    matched: dict = field(default_factory=dict)
    shared: bool = False
    start_zone: str = ""
    ai_down: str | None = None


@dataclass
class Explanations:
    """reasons: {place id: {"text", "source"}} with source "template" or "ai".
    fallback: one of config.FALLBACK_CODES when the template was used instead of AI wording, else None."""
    reasons: dict
    fallback: str | None = None


class Explainer(Protocol):
    def explain(self, ctx: PlanContext) -> Explanations: ...
