#!/usr/bin/env python3
"""Merge shard_N.json files into the final variants index and gallery.

Reads shard files produced by tools/generate_variants.py, merges their entries
sorted by id, and writes ``backend/static/variants/index.json`` in the exact
shape the API expects plus a standalone browsable ``gallery.html``.

    python3 tools/aggregate_variants.py \
        --root /tmp/opencode/variant_shards --expect 3000
"""

from __future__ import annotations

import argparse
import glob
import html
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
STATIC_OUT = REPO_ROOT / "backend" / "static" / "variants"
LIST_KEYS = ("id", "theme", "archetype", "thumb", "title")
DETAIL_KEYS = ("theme", "topic", "sub", "body", "sec", "fan")
ENTRY_KEYS = set(LIST_KEYS + DETAIL_KEYS + ("image",))
DEFAULT_GLOBS = (
    str(STATIC_OUT / "shard_*.json"),
    "/tmp/opencode/shard*/shard_*.json",
    "/tmp/opencode/variant_shards/shard_*/shard_*.json",
)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def collect(patterns: list[str]) -> tuple[list[dict[str, Any]], list[str]]:
    paths: set[str] = set()
    for pattern in patterns:
        paths.update(glob.glob(pattern, recursive=True))
    entries: list[dict[str, Any]] = []
    notes: list[str] = []
    for name in sorted(paths):
        try:
            data = json.loads(Path(name).read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            notes.append(f"SKIP {name}: {exc}")
            continue
        if isinstance(data, dict):
            data = data.get("entries") or data.get("variants") or []
        if not isinstance(data, list):
            notes.append(f"SKIP {name}: not a list")
            continue
        bad = [e for e in data if not isinstance(e, dict)]
        if bad:
            notes.append(f"WARN {name}: {len(bad)} non-dict entries dropped")
        entries.extend(e for e in data if isinstance(e, dict))
        notes.append(f"READ {name}: {len(data)} entries")
    return entries, notes


def build_gallery(entries: list[dict[str, Any]]) -> str:
    cards = []
    for e in entries:
        search = " ".join(
            str(e.get(k, "")) for k in ("theme", "archetype", "title", "topic", "sub")
        ).lower()
        esc = html.escape
        vid = str(e["id"])
        cards.append(
            f'<a class="card" href="/static/variants/v_{vid}.png" target="_blank" '
            f'data-search="{esc(search, quote=True)}">'
            f'<img src="/static/variants/thumb_{vid}.png" alt="{esc(str(e["title"]))}" '
            f'loading="lazy"><span class="tag">{vid} · {esc(str(e["theme"]))} · '
            f"{esc(str(e['archetype']))}</span></a>"
        )
    themes = sorted({str(e.get("theme", "")) for e in entries})
    arches = sorted({str(e.get("archetype", "")) for e in entries})
    theme_opts = "".join(
        f'<option value="{html.escape(t)}">{html.escape(t)}</option>' for t in themes
    )
    arch_opts = "".join(
        f'<option value="{html.escape(a)}">{html.escape(a)}</option>' for a in arches
    )
    return f"""<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>XI Variants — {len(entries)}</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#0a0a10;color:#ececf2;font:14px/1.4 monospace}}
header{{position:sticky;top:0;z-index:2;background:#10111c;border-bottom:1px solid #2b2e45;padding:14px 20px;display:flex;gap:12px;flex-wrap:wrap;align-items:center}}
h1{{font-size:17px;margin:0 12px 0 0;font-weight:600}}input,select{{background:#1a1c2b;color:#ececf2;border:1px solid #3b3f5c;padding:8px 10px;font:inherit;border-radius:4px}}
input{{min-width:280px}}#count{{margin-left:auto;color:#8b9cff}}
main{{padding:16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}}
.card{{position:relative;display:block;background:#15172a;border:1px solid #2b2e45;overflow:hidden;text-decoration:none;color:inherit}}
.card img{{display:block;width:100%;height:auto}}.card:hover{{border-color:#8b9cff}}
.tag{{display:block;padding:6px 8px;font-size:11px;color:#9a9aa6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}
</style></head><body>
<header><h1>XI Variants · {len(entries)}</h1>
<input id="q" type="search" placeholder="поиск: тема / архетип / заголовок" autofocus>
<select id="theme"><option value="">все темы</option>{theme_opts}</select>
<select id="arch"><option value="">все архетипы</option>{arch_opts}</select>
<span id="count"></span></header>
<main id="grid">
{chr(10).join(cards)}
</main>
<script>
const cards=[...document.querySelectorAll('.card')],q=document.getElementById('q'),
 theme=document.getElementById('theme'),arch=document.getElementById('arch'),out=document.getElementById('count');
function apply(){{
 const terms=q.value.toLowerCase().trim().split(/\\s+/).filter(Boolean),t=theme.value,a=arch.value;
 let n=0;
 for(const c of cards){{
  const s=c.dataset.search;
  const ok=(!t||s.startsWith(t+' '))&&(!a||s.split(' ').includes(a))&&terms.every(x=>s.includes(x));
  c.style.display=ok?'':'none'; if(ok)n++;
 }}
 out.textContent=n+' / {len(entries)}';
}}
q.addEventListener('input',apply);theme.addEventListener('change',apply);arch.addEventListener('change',apply);apply();
</script></body></html>"""


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, help="recursively glob <root>/**/shard_*.json")
    p.add_argument(
        "--glob",
        action="append",
        default=[],
        help="additional glob for shard_N.json (repeatable)",
    )
    p.add_argument(
        "--out",
        type=Path,
        default=STATIC_OUT,
        help="destination directory for index.json and gallery.html",
    )
    p.add_argument("--expect", type=int, default=3000, help="expected entry count")
    p.add_argument(
        "--allow-partial",
        action="store_true",
        help="write output even if fewer than --expect entries",
    )
    p.add_argument(
        "--strict-files",
        action="store_true",
        help="fail if a referenced PNG/thumbnail is missing",
    )
    args = p.parse_args()

    # An explicit --root or --glob is authoritative: never mix in the legacy
    # /tmp patterns, which otherwise re-import stale shards and duplicate ids.
    patterns = list(args.glob) if args.glob else []
    if args.root:
        patterns.append(str(args.root / "**" / "shard_*.json"))
    if not patterns:
        patterns = list(DEFAULT_GLOBS)
    t0 = time.perf_counter()
    entries, notes = collect(patterns)
    for note in notes:
        print(note)

    errors: list[str] = []
    ids = [str(e.get("id", "")) for e in entries]
    if len(set(ids)) != len(ids):
        errors.append("duplicate ids among shards")
    for e in entries:
        missing = ENTRY_KEYS - set(e)
        if missing:
            errors.append(f"{e.get('id')}: missing keys {sorted(missing)}")
            break
        if not isinstance(e.get("fan"), bool):
            errors.append(f"{e.get('id')}: fan is not bool")
            break
    entries.sort(key=lambda e: str(e.get("id", "")))
    expected_ids = {f"{i:05d}" for i in range(1, len(entries) + 1)}
    if set(ids) != expected_ids:
        errors.append(f"ids are not 00001..{len(entries):05d}")

    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    missing_files = 0
    for e in entries:
        vid = str(e["id"])
        for name in (f"v_{vid}.png", f"thumb_{vid}.png"):
            if not (out / name).is_file():
                missing_files += 1
    if missing_files:
        msg = f"{missing_files} referenced PNG/thumbnail file(s) missing in {out}"
        (errors if args.strict_files else notes).append(msg)

    if len(entries) != args.expect:
        msg = f"got {len(entries)} entries, expected {args.expect}"
        (errors if not args.allow_partial else notes).append(msg)
    if errors and not args.allow_partial:
        print("AGGREGATION FAILED: " + "; ".join(errors), file=sys.stderr)
        return 1

    (out / "index.json").write_text(
        json.dumps({"variants": entries}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    (out / "gallery.html").write_text(build_gallery(entries), encoding="utf-8")
    note = (
        f"[{utc_now()}] aggregated {len(entries)} variants from "
        f"{sum(1 for n in notes if n.startswith('READ'))} shard files into "
        f"{out / 'index.json'} and {out / 'gallery.html'} in "
        f"{time.perf_counter() - t0:.1f}s"
    )
    print(note)
    with (out / "aggregate.log").open("a", encoding="utf-8") as fh:
        fh.write(note + "\n")
    for w in notes:
        if not w.startswith("READ "):
            print("WARN " + w)
    for err in errors:
        print("WARN (allowed by --allow-partial) " + err)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
