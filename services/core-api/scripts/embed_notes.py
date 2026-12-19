"""Embed every note sentence with Cloudflare Workers AI (@cf/baai/bge-m3) into data/note_vectors.json.

Run from services/core-api, with CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN set in your own shell:

  python scripts/embed_notes.py --check   one short test sentence; prints OK, or only the HTTP status and
                                          Cloudflare's error code and message, or the network
                                          problem (exit 2: the model needs the Workers Paid plan;
                                          exit 3: account id or token refused; exit 4: network)
  python scripts/embed_notes.py           writes data/note_vectors.json (ids, sentence text, vectors, notes hash)

Prints no key, no token and no response body. The written file holds no secret.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from chat import config, load_notes  # noqa: E402
from chat.embed import CloudflareEmbedder, EmbedError, credentials, describe_error  # noqa: E402
from chat.vectors import build, load_labels, units  # noqa: E402

BATCH = 25
TIMEOUT_S = 60.0
CHECK_SENTENCE = "When is the zoo open?"
EXIT_PAID_PLAN = 2   # Cloudflare error 5035: the model needs the Workers Paid plan
EXIT_AUTH = 3        # HTTP 401 or 403 for another reason: wrong account id, or a token without Workers AI access
EXIT_NETWORK = 4     # timeout or no connection


def exit_code(err):
    if err.cf_code == 5035:
        return EXIT_PAID_PLAN
    if err.status in (401, 403):
        return EXIT_AUTH
    if err.code in ("timeout", "connection_error"):
        return EXIT_NETWORK
    return 1


def embedder_from_env():
    creds = credentials()
    if not creds:
        print("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in this shell first.")
        sys.exit(1)
    return CloudflareEmbedder(*creds)


def embed_all(embedder, texts, batch=BATCH, timeout=TIMEOUT_S):
    out = []
    for i in range(0, len(texts), batch):
        out.extend(embedder.embed(texts[i:i + batch], timeout=timeout))
    return out


def main(argv=None, embedder=None, out_path=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check", action="store_true", help="embed one test sentence and report OK or the error code")
    args = ap.parse_args(argv)
    embedder = embedder or embedder_from_env()
    try:
        if args.check:
            embedder.embed([CHECK_SENTENCE], timeout=TIMEOUT_S)
            print("OK")
            return 0
        notes = load_notes()
        labels = load_labels(notes)
        us = units(notes, labels)
        vectors = embed_all(embedder, [u[3] for u in us])
    except EmbedError as e:
        print(f"Embedding {'check ' if args.check else ''}failed: {describe_error(e)}")
        return exit_code(e)
    doc = build(notes, labels, vectors)
    path = Path(out_path or config.VECTORS_PATH)
    path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {path.name}: {len(us)} units from {len(notes)} notes, {doc['dim']} dimensions.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
