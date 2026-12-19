"""scripts/ask-semantic-setup.ps1, run end to end with PowerShell (pwsh), when it is installed.

The real scripts/embed_notes.py runs behind a fake `python` wrapper whose sitecustomize replaces
urllib.request.urlopen with canned Cloudflare answers, so no network is used. Read-Host is shadowed by a
function, the way a person's typing would be.
"""
import os
import shutil
import subprocess
import sys
import textwrap
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[3]
SCRIPT = REPO / "scripts" / "ask-semantic-setup.ps1"
PWSH = os.getenv("PWSH") or shutil.which("pwsh")
TOKEN, ACCOUNT = "tok-SECRET-789", "acct-SECRET-012"

pytestmark = pytest.mark.skipif(not PWSH, reason="PowerShell (pwsh) is not installed")

SITECUSTOMIZE = '''
import io, json, os, urllib.error, urllib.request
_mode = os.environ.get("FAKE_HTTP", "ok")

def _fake(req, timeout=None):
    if _mode == "timeout":
        raise TimeoutError()
    if _mode == "offline":
        raise urllib.error.URLError("Name or service not known")
    if _mode == "ok":
        n = len(json.loads(req.data)["text"])
        return io.BytesIO(json.dumps({"success": True, "result": {"data": [[0.1, 0.2]] * n}}).encode())
    status, code, message = {"401": (401, 10000, "Authentication error"),
                             "5035": (403, 5035, "This model requires the Workers Paid plan"),
                             "429": (429, 3036, "Capacity temporarily exceeded")}[_mode]
    body = json.dumps({"success": False, "errors": [{"code": code, "message": message}]}).encode()
    raise urllib.error.HTTPError(req.full_url, status, "error", {}, io.BytesIO(body))

urllib.request.urlopen = _fake
'''

RUNNER = '''
param([string]$Python)
function Read-Host { param([string]$Prompt, [switch]$AsSecureString)
  if ($AsSecureString) { return (ConvertTo-SecureString "@TOKEN@" -AsPlainText -Force) } else { return "@ACCOUNT@" } }
& "@SCRIPT@" -Python $Python
"exit=$LASTEXITCODE"
"token-left=$([bool]$env:CLOUDFLARE_API_TOKEN) account-left=$([bool]$env:CLOUDFLARE_ACCOUNT_ID)"
'''.replace("@TOKEN@", TOKEN).replace("@ACCOUNT@", ACCOUNT).replace("@SCRIPT@", str(SCRIPT))


@pytest.fixture(scope="module")
def fake_python(tmp_path_factory):
    d = tmp_path_factory.mktemp("fakepy")
    (d / "site").mkdir()
    (d / "site" / "sitecustomize.py").write_text(SITECUSTOMIZE)
    wrapper = d / "python"
    # Windows paths in the script (scripts\\embed_notes.py) become / here. Only --check is run for real; the
    # later steps are acknowledged, so no repository file is written.
    wrapper.write_text(textwrap.dedent(f"""\
        #!/bin/bash
        args=()
        for a in "$@"; do args+=("${{a//\\\\//}}"); done
        case "${{args[*]}}" in
          *embed_notes.py\\ --check*|-c*|--version) ;;
          *) echo "fake step ${{args[*]}}"; exit 0;;
        esac
        PYTHONPATH="{d / 'site'}:$PYTHONPATH" exec "{sys.executable}" "${{args[@]}}"
        """))
    wrapper.chmod(0o755)
    (d / "runner.ps1").write_text(RUNNER)
    return d


def run(fake_python, mode="ok", python=None):
    env = {**os.environ, "FAKE_HTTP": mode}
    env.pop("CLOUDFLARE_API_TOKEN", None)
    env.pop("CLOUDFLARE_ACCOUNT_ID", None)
    out = subprocess.run([PWSH, "-NoProfile", "-NonInteractive", "-File", str(fake_python / "runner.ps1"),
                          "-Python", python or str(fake_python / "python")],
                         capture_output=True, text=True, env=env, timeout=120, check=False)
    text = out.stdout + out.stderr
    assert TOKEN not in text and ACCOUNT not in text
    assert "token-left=False account-left=False" in text  # removed from the session, even on failure
    return text


@pytest.mark.parametrize("mode, line, code, plain", [
    ("401", "Embedding check failed: HTTP 401, Cloudflare error 10000: Authentication error", 3,
     "Cloudflare refused the account ID or the token"),
    ("5035", "Embedding check failed: HTTP 403, Cloudflare error 5035: This model requires the Workers Paid plan", 2,
     "needs the Workers Paid plan"),
    ("429", "Embedding check failed: HTTP 429, Cloudflare error 3036: Capacity temporarily exceeded", 1,
     "The check failed with exit code 1"),
    ("timeout", "Embedding check failed: network error (no answer from Cloudflare in time)", 4, "Network error"),
    ("offline", "Embedding check failed: network error (could not connect to api.cloudflare.com)", 4,
     "Network error"),
])
def test_every_check_failure_prints_its_reason(fake_python, mode, line, code, plain):
    text = run(fake_python, mode)
    assert "Using Python: " in text and "(Python 3." in text
    assert line in text and plain in text and f"exit={code}" in text
    assert "== 2/4" not in text


def test_a_passing_check_goes_on_to_the_next_steps(fake_python):
    text = run(fake_python, "ok")
    assert "\nOK\n" in text and "== 2/4" in text and "== 4/4" in text and "exit=0" in text
    assert "The check failed" not in text


def test_python_not_found(fake_python):
    text = run(fake_python, python="python-does-not-exist-xyz")
    assert "Python not found: 'python-does-not-exist-xyz' is not on PATH" in text and "exit=1" in text


def test_a_program_that_is_not_python(fake_python, tmp_path):
    alias = tmp_path / "python"
    alias.write_text("#!/bin/bash\necho 'Python was not found; run without arguments to install from the Store'\n"
                     "exit 9009\n")
    alias.chmod(0o755)
    text = run(fake_python, python=str(alias))
    assert "Python not found:" in text and "did not run as Python 3" in text and "exit=1" in text
