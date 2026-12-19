"""Explain module: a short "Why this stop" reason for every place in a plan.

Public interface: Explainer, PlanContext, Explanations, TemplateExplainer, LlmExplainer, AiServiceTransport,
make_explainer, template_reason, check, check_rewrite, config.
"""
from . import config
from .llm import AiServiceTransport, LlmExplainer, make_explainer
from .template import TemplateExplainer, template_reason
from .types import Explainer, Explanations, PlanContext
from .validate import check, check_rewrite

__all__ = ["Explainer", "PlanContext", "Explanations", "TemplateExplainer", "LlmExplainer", "AiServiceTransport",
           "make_explainer", "template_reason", "check", "check_rewrite", "config"]
