"""Ranking module. Public interface: rank, GROUPS, MONTHS, WEIGHTS."""
from .baseline import GROUPS, MONTHS, WEIGHTS, rank

__all__ = ["rank", "GROUPS", "MONTHS", "WEIGHTS"]
