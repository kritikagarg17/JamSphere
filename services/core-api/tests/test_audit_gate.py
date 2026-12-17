"""scripts/audit_gate.py: CI fails only on high or critical advisories."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts"))
from audit_gate import gate  # noqa: E402

LEVELS = {"GHSA-aaaa-aaaa-aaaa": "HIGH", "GHSA-bbbb-bbbb-bbbb": "moderate", "GHSA-cccc-cccc-cccc": "critical"}


def fetch(ghsa):
    return {"severity": LEVELS[ghsa]} if ghsa in LEVELS else None


def report(*vulns):
    return {"dependencies": [{"name": "pkg", "version": "1.0", "vulns": list(vulns)}, {"name": "clean", "version": "2"}]}


def test_high_and_critical_fail():
    failing, _ = gate(report({"id": "PYSEC-1", "aliases": ["GHSA-aaaa-aaaa-aaaa"]}, {"id": "GHSA-cccc-cccc-cccc"}), fetch)
    assert len(failing) == 2


def test_moderate_passes():
    assert gate(report({"id": "GHSA-bbbb-bbbb-bbbb", "aliases": []}), fetch) == ([], [])


def test_unknown_severity_warns_without_failing():
    failing, warnings = gate(report({"id": "PYSEC-9", "aliases": []}), fetch)
    assert failing == [] and len(warnings) == 1


def test_no_findings():
    assert gate({"dependencies": [{"name": "x", "version": "1", "vulns": []}]}, fetch) == ([], [])
