"""Chat module: friendlier wording of one Ask note, off unless LLM_ENABLED is true.

Public interface: rewrite, RewriteRequest, RewriteResponse, SYSTEM.
"""
from .schemas import RewriteRequest, RewriteResponse
from .service import SYSTEM, rewrite

__all__ = ["rewrite", "RewriteRequest", "RewriteResponse", "SYSTEM"]
