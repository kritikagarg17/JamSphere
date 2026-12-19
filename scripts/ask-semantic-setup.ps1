<#
.SYNOPSIS
  One-time local setup for Ask's meaning-based retrieval (docs/ask.md).

.DESCRIPTION
  Asks for your Cloudflare account ID and API token (the token is typed hidden), then:
    1. checks that the bge-m3 embeddings model answers for your account (stops if it needs the Workers Paid plan)
    2. embeds the notes into services/core-api/data/note_vectors.json
    3. chooses SEM_THRESHOLD on the DEV half of data/chat_eval_large.csv and writes it into chat/config.py
    4. runs the final evaluation; the FROZEN half is the headline, written into docs/sprint-4-eval.md and
       docs/backlog.md, and printed as one table (word matching vs hybrid)
  The token lives only in this PowerShell process's environment while the Python steps run. It is never
  printed, never written to a file or a log, and is removed from the session at the end, even on failure.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\ask-semantic-setup.ps1
#>
param([string]$Python = "python")

$ErrorActionPreference = "Continue"  # native exit codes are checked by hand
$coreApi = Join-Path (Split-Path -Parent $PSScriptRoot) "services\core-api"
if (-not (Test-Path (Join-Path $coreApi "chat\embed.py"))) {
    Write-Host "Run this from the JamSphere repository (scripts\ask-semantic-setup.ps1 was not found next to services\core-api)."
    exit 1
}

function Invoke-Step([string]$Title, [string[]]$PyArgs) {
    Write-Host ""
    Write-Host "== $Title"
    & $Python @PyArgs
    return $LASTEXITCODE
}

$bstr = [IntPtr]::Zero
Push-Location $coreApi
try {
    & $Python -c "import flask, requests" 2>$null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Python cannot import the core-api packages. Activate your virtual environment, or run:"
        Write-Host "  $Python -m pip install -r services\core-api\requirements.txt"
        exit 1
    }

    $account = (Read-Host "Cloudflare account ID").Trim()
    $secure = Read-Host "Cloudflare API token (hidden)" -AsSecureString
    if (-not $account -or $secure.Length -eq 0) {
        Write-Host "Both the account ID and the token are needed. Nothing was changed."
        exit 1
    }
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $env:CLOUDFLARE_ACCOUNT_ID = $account
    $env:CLOUDFLARE_API_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)

    $code = Invoke-Step "1/4 Checking that the embeddings model answers" @("scripts\embed_notes.py", "--check")
    if ($code -eq 2) {
        Write-Host ""
        Write-Host "Cloudflare says the bge-m3 embeddings model needs the Workers Paid plan on this account."
        Write-Host "Nothing was changed. Ask keeps working with word matching; leave EMBEDDINGS_ENABLED as false."
        exit 2
    }
    if ($code -eq 3) {
        Write-Host ""
        Write-Host "Cloudflare refused the account ID or the token. Check the account ID, and that the token has"
        Write-Host "the Workers AI permission. Nothing was changed."
        exit 3
    }
    if ($code -ne 0) { Write-Host "The check failed (see the status above). Nothing was changed."; exit 1 }

    $code = Invoke-Step "2/4 Embedding the notes" @("scripts\embed_notes.py")
    if ($code -ne 0) { Write-Host "Embedding the notes failed. note_vectors.json was not written."; exit 1 }

    $code = Invoke-Step "3/4 Choosing the threshold on the dev half" @("scripts\eval_semantic.py", "--tune", "--write")
    if ($code -ne 0) { Write-Host "Tuning failed; chat\config.py was not changed."; exit 1 }

    $code = Invoke-Step "4/4 Final evaluation on the frozen half" @("scripts\eval_semantic.py", "--write-docs")
    if ($code -ne 0) { Write-Host "The final evaluation failed."; exit 1 }

    Write-Host ""
    Write-Host "Done. To turn it on in production:"
    Write-Host "  1. In render.yaml, under jamsphere-core-api, set EMBEDDINGS_ENABLED to `"true`"."
    Write-Host "  2. Commit services/core-api/data/note_vectors.json, services/core-api/chat/config.py,"
    Write-Host "     render.yaml, docs/sprint-4-eval.md and docs/backlog.md, and push."
}
finally {
    if ($bstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    Remove-Item Env:CLOUDFLARE_API_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:CLOUDFLARE_ACCOUNT_ID -ErrorAction SilentlyContinue
    Remove-Variable secure, account -ErrorAction SilentlyContinue
    Pop-Location
}
