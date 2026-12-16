"""Itinerary module: POST /api/itinerary. Hard filters, then ranking, then the optimizer.

Public interface: build_itinerary, validate_request, InvalidRequest, itinerary_bp, config.
"""
from . import config
from .routes import itinerary_bp
from .service import build_itinerary
from .validate import InvalidRequest, validate_request

__all__ = ["build_itinerary", "validate_request", "InvalidRequest", "itinerary_bp", "config"]
