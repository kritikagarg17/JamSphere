"""docker-compose.yml: local core-api and ai-service share one token default and stay off the network.

A plain line reader, no YAML dependency: it reads the two-space service keys under `services:` and the
lines inside each service.
"""
import re
from pathlib import Path

COMPOSE = Path(__file__).resolve().parents[3] / "docker-compose.yml"
TOKEN = re.compile(r"^\s+AI_SERVICE_TOKEN:\s*(\S+)\s*$")


def services():
    out, current = {}, None
    for line in COMPOSE.read_text(encoding="utf-8").splitlines():
        if re.match(r"^\S", line):
            current = None
            in_services = line.startswith("services:")
            continue
        m = re.match(r"^  ([a-z][\w-]*):\s*$", line)
        if m and in_services:
            current = m.group(1)
            out[current] = []
        elif current:
            out[current].append(line)
    return out


def token(lines):
    found = [m.group(1) for m in map(TOKEN.match, lines) if m]
    assert len(found) == 1, found
    return found[0]


def test_core_api_and_ai_service_get_the_same_overridable_token_default():
    s = services()
    core, ai = token(s["core-api"]), token(s["ai-service"])
    assert core == ai
    assert re.fullmatch(r"\$\{AI_SERVICE_TOKEN:-[\w-]+-not-a-secret\}", core), core


def test_service_ports_are_published_on_localhost_only():
    for name, lines in services().items():
        ports = [line.strip().strip("- \"'") for line in lines if re.match(r"^\s+- \"?[\d.:]+\"?$", line)]
        assert ports and all(p.startswith("127.0.0.1:") for p in ports), (name, ports)


def test_env_file_is_optional_for_the_two_services():
    s = services()
    for name in ("core-api", "ai-service"):
        text = "\n".join(s[name])
        assert "path: .env" in text and "required: false" in text, name
