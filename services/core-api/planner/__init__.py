"""Planner module: day-plan optimizer and travel-mode rules.

Public interface: plan, choose_leg, config.
"""
from . import config
from .modes import choose_leg
from .optimizer import plan

__all__ = ["plan", "choose_leg", "config"]
