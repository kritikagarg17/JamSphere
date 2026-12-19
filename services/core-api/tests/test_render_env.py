"""render.yaml: the LLM switches are declared safely. Parsed line by line (no YAML dependency)."""
import re
from pathlib import Path

RENDER = Path(__file__).resolve().parents[3] / "render.yaml"


def env_by_service():
    """{service name: {key: ("value", v) | ("sync", v)}} from the envVars lists."""
    out, service, key = {}, None, None
    for line in RENDER.read_text().splitlines():
        if m := re.match(r"\s+name:\s*(\S+)", line):
            service = m.group(1)
            out.setdefault(service, {})
        elif m := re.match(r"\s+- key:\s*(\S+)", line):
            key = m.group(1)
        elif key and (m := re.match(r"\s+(value|sync):\s*(.+)", line)):
            out[service][key] = (m.group(1), m.group(2).strip().strip('"'))
            key = None
    return out


ENV = env_by_service()
AI, CORE = ENV["jamsphere-ai-service"], ENV["jamsphere-core-api"]


def test_cloudflare_keys_only_in_the_dashboard():
    for key in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"):
        assert AI[key] == ("sync", "false")
        assert CORE[key] == ("sync", "false")  # core-api embeds Ask questions when EMBEDDINGS_ENABLED is true


def test_ask_embeddings_on_for_core_api_only_with_a_cap():
    assert CORE["EMBEDDINGS_ENABLED"] == ("value", "true")
    assert CORE["EMBED_DAILY_CAP"] == ("value", "500")
    assert "EMBEDDINGS_ENABLED" not in AI


def test_llm_off_by_default_on_both_services():
    assert AI["LLM_ENABLED"] == ("value", "false")
    assert CORE["LLM_ENABLED"] == ("value", "false")
    assert AI["LLM_PROVIDER"] == ("value", "cloudflare")
    assert AI["LLM_DAILY_CAP"] == ("value", "15")


def test_no_secret_values_in_render_yaml():
    for env in ENV.values():
        for key, (kind, _) in env.items():
            if re.search(r"TOKEN|SECRET|KEY|PASSWORD|ACCOUNT_ID", key):
                assert kind == "sync", key
