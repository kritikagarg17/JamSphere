"""Fail CI only for high or critical Python dependency advisories.

pip-audit reports every known vulnerability but carries no severity, so this reads its JSON output and
looks each finding up in the GitHub Advisory Database (by its GHSA id or alias). Exit 1 when any finding
is high or critical, 0 otherwise. Findings whose severity cannot be found are printed as warnings and do
not fail the build (see docs/security.md, remaining risks). Standard library only.

    pip-audit -r requirements.txt -f json -o audit.json
    python scripts/audit_gate.py audit.json
"""
import json
import os
import sys
import urllib.request

FAIL_ON = {"high", "critical"}
API = "https://api.github.com/advisories/"


def severity(ids, fetch=None):
    """The GitHub advisory severity for the first GHSA id among ids, or None."""
    fetch = fetch or _fetch
    for vid in ids:
        if vid.startswith("GHSA-"):
            data = fetch(vid)
            if data and isinstance(data.get("severity"), str):
                return data["severity"].lower()
    return None


def _fetch(ghsa):
    req = urllib.request.Request(API + ghsa, headers={"Accept": "application/vnd.github+json"})
    token = os.getenv("GITHUB_TOKEN")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.load(r)
    except (OSError, ValueError):
        return None


def gate(report, fetch=None):
    """Returns (failing, warnings): lines describing findings at or above high, and ones of unknown severity."""
    failing, warnings = [], []
    for dep in report.get("dependencies", []):
        for v in dep.get("vulns", []):
            ids = [v.get("id", "")] + list(v.get("aliases", []))
            level = severity(ids, fetch)
            line = f"{dep.get('name')} {dep.get('version')}: {v.get('id')} ({level or 'severity unknown'}), fixed in {', '.join(v.get('fix_versions', [])) or 'no release yet'}"
            if level in FAIL_ON:
                failing.append(line)
            elif level is None:
                warnings.append(line)
            else:
                print(f"note: {line}")
    return failing, warnings


def main(path):
    with open(path, encoding="utf-8") as f:
        failing, warnings = gate(json.load(f))
    for w in warnings:
        print(f"warning: {w}")
    for line in failing:
        print(f"FAIL: {line}")
    if not (failing or warnings):
        print("No high or critical advisories.")
    return 1 if failing else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
