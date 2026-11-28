#!/usr/bin/env python3
"""Batch-convert downloaded source photos into XI/blueprint slide art.

Reads only from --sources, writes only to --out. Never touches the user's
untracked images that live in backend/static/assets/ itself.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "backend" / "app"))

from art_engine import FILTER_LABELS, process_image  # noqa: E402

LICENSE = "Unsplash License"
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
COMMON: dict[str, Any] = {
    "cutoff": 2,
    "invert": False,
    "color": "#ECECF2",
    "accent_color": "#8B9CFF",
    "feather_soft": 0.3,
    "sc": 2,
}
FILTER_PARAMS: dict[str, dict[str, Any]] = {
    "stipple": {**COMMON, "gamma": 1.15, "halo": 0.0},
    "two_tone_stipple": {**COMMON, "gamma": 1.1, "blue_bias": 0.15},
    "ascii_art": {**COMMON, "cols": 80},
    "grain": {
        **COMMON,
        "contrast": 1.25,
        "noise": 0.09,
        "black": 0.08,
        "tint_accent": True,
    },
    "bayer_dither": {**COMMON, "matrix_size": 4, "transparent_bg": True},
    "halftone": {**COMMON, "cell_size": 10, "bg_color": "#0A0A10"},
    "edge_blueprint": {**COMMON, "threshold": 0.18},
}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def png_dims(path: Path) -> tuple[int | None, int | None]:
    with path.open("rb") as fh:
        head = fh.read(24)
    if len(head) >= 24 and head[:8] == b"\x89PNG\r\n\x1a\n" and head[12:16] == b"IHDR":
        return struct.unpack(">II", head[16:24])
    return None, None


def source_manifest(sources: Path) -> dict[str, dict[str, Any]]:
    path = sources / "manifest.json"
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    records = data.get("sources", []) if isinstance(data, dict) else data
    if isinstance(records, dict):
        records = list(records.values())
    out: dict[str, dict[str, Any]] = {}
    for rec in records if isinstance(records, list) else []:
        if not isinstance(rec, dict):
            continue
        for key in (rec.get("file"), rec.get("slug")):
            if key:
                out[str(key)] = rec
    return out


def load_out_manifest(path: Path) -> dict[str, dict[str, Any]]:
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    entries = data.get("outputs", []) if isinstance(data, dict) else data
    if isinstance(entries, dict):
        return {str(k): v for k, v in entries.items() if isinstance(v, dict)}
    if isinstance(entries, list):
        return {
            str(e["file"]): e for e in entries if isinstance(e, dict) and e.get("file")
        }
    return {}


def write_out_manifest(path: Path, entries: dict[str, dict[str, Any]]) -> None:
    payload = {
        "tool": "build_art_batch.py",
        "license": LICENSE,
        "generated_at": utc_now(),
        "outputs": [entries[k] for k in sorted(entries)],
    }
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    os.replace(tmp, path)


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--sources", required=True, help="directory of downloaded source images"
    )
    p.add_argument(
        "--out",
        default="backend/static/assets/gen",
        help="output dir, relative to repo root",
    )
    p.add_argument(
        "--filters",
        default=",".join(FILTER_LABELS),
        help="comma-separated filter names",
    )
    p.add_argument(
        "--limit", type=int, default=0, help="max source images to process (0 = all)"
    )
    p.add_argument("--max-side", type=int, default=520, help="art engine max_side")
    args = p.parse_args()
    if args.limit < 0 or args.max_side < 32:
        p.error("--limit must be >= 0 and --max-side >= 32")
    return args


def main() -> int:
    args = parse_args()
    sources = Path(args.sources)
    if not sources.is_absolute():
        sources = REPO_ROOT / sources
    if not sources.is_dir():
        print(f"error: sources directory not found: {sources}", file=sys.stderr)
        return 2
    out = Path(args.out)
    if not out.is_absolute():
        out = REPO_ROOT / out
    out.mkdir(parents=True, exist_ok=True)

    filters: list[str] = []
    for item in args.filters.split(","):
        name = item.strip()
        if not name:
            continue
        if name not in FILTER_LABELS:
            print(
                f"error: unknown filter {name!r}; valid: {', '.join(FILTER_LABELS)}",
                file=sys.stderr,
            )
            return 2
        if name not in filters:
            filters.append(name)
    if not filters:
        print("error: --filters is empty", file=sys.stderr)
        return 2

    files = sorted(
        p
        for p in sources.iterdir()
        if p.is_file() and p.suffix.lower() in IMAGE_EXTS and not p.name.startswith(".")
    )
    if args.limit:
        files = files[: args.limit]

    src_meta = source_manifest(sources)
    manifest_path = out / "manifest.json"
    entries = load_out_manifest(manifest_path)
    made = reused = 0

    try:
        for index, src in enumerate(files, 1):
            raw = src.read_bytes()
            digest = hashlib.sha256(raw).hexdigest()
            sha8 = digest[:8]
            meta = src_meta.get(src.name) or src_meta.get(src.stem) or {}
            if meta.get("sha256") and meta["sha256"] != digest:
                print(
                    f"  warn: source manifest hash mismatch for {src.name}",
                    file=sys.stderr,
                )
            slug = re.sub(r"[^A-Za-z0-9_-]+", "-", src.stem) or "image"
            print(f"[{index}/{len(files)}] {src.name} -> {len(filters)} filters")

            for flt in filters:
                name = f"{slug}-{sha8}-{flt}.png"
                dest = out / name
                params = {
                    **FILTER_PARAMS[flt],
                    "max_side": args.max_side,
                    "filter": flt,
                }
                if dest.is_file() and dest.stat().st_size > 0:
                    w, h = png_dims(dest)
                    entry = entries.get(name, {})
                    entry.update(
                        {
                            "file": name,
                            "source_slug": slug,
                            "source_file": src.name,
                            "source_sha256": digest,
                            "filter": flt,
                            "params": params,
                            "license": meta.get("license") or LICENSE,
                            "source_url": meta.get("url") or "",
                            "author": meta.get("author") or "",
                            "unsplash_page": meta.get("unsplash_page") or "",
                            "width": entry.get("width", w),
                            "height": entry.get("height", h),
                        }
                    )
                    entries[name] = entry
                    reused += 1
                    print(f"  = {name} (exists)")
                    continue

                png, w, h = process_image(raw, params)
                tmp = dest.with_suffix(".png.part")
                tmp.write_bytes(png)
                os.replace(tmp, dest)
                entries[name] = {
                    "file": name,
                    "source_slug": slug,
                    "source_file": src.name,
                    "source_sha256": digest,
                    "source_url": meta.get("url") or "",
                    "id": meta.get("id"),
                    "author": meta.get("author") or "",
                    "unsplash_page": meta.get("unsplash_page") or "",
                    "license": meta.get("license") or LICENSE,
                    "filter": flt,
                    "params": params,
                    "width": w,
                    "height": h,
                    "sha256": hashlib.sha256(png).hexdigest(),
                    "bytes": len(png),
                    "timestamp": utc_now(),
                }
                made += 1
                print(f"  + {name} ({w}x{h}, {len(png)} B)")
    finally:
        write_out_manifest(manifest_path, entries)

    print(
        f"done: {made} created, {reused} reused, {len(entries)} total in {manifest_path}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
