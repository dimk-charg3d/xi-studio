#!/usr/bin/env python3
"""Deterministically download freely usable photos from Lorem Picsum.

Only stdlib is used. All network access is restricted to picsum.photos and its
redirect host fastly.picsum.photos. Generated files live under _sources/, never
next to the user's untracked images in backend/static/assets/.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
ALLOWED_HOSTS = {"picsum.photos", "www.picsum.photos", "fastly.picsum.photos"}
USER_AGENT = "xi-studio-photo-tools/1.0 (+https://picsum.photos)"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class PicsumOnlyRedirect(urllib.request.HTTPRedirectHandler):
    """Refuse redirects outside Picsum's own hosts."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
        _check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _check_url(url: str) -> None:
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or (parts.hostname or "").lower() not in ALLOWED_HOSTS:
        raise ValueError(f"URL outside allowed hosts: {url}")


def _opener() -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(PicsumOnlyRedirect())


def fetch_bytes(
    url: str,
    *,
    opener: urllib.request.OpenerDirector,
    timeout: float,
    max_bytes: int,
    retries: int,
    expect_jpeg: bool,
) -> tuple[bytes, str]:
    """GET with retries, hard byte cap and magic-byte validation."""
    _check_url(url)
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with opener.open(req, timeout=timeout) as resp:
                final_url = resp.geturl()
                _check_url(final_url)
                chunks: list[bytes] = []
                total = 0
                while True:
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > max_bytes:
                        raise ValueError(f"response exceeds {max_bytes} bytes: {url}")
                    chunks.append(chunk)
            data = b"".join(chunks)
            if not data:
                raise ValueError(f"empty response: {url}")
            if expect_jpeg and not data.startswith(b"\xff\xd8"):
                raise ValueError(f"response is not a JPEG: {url}")
            return data, final_url
        except (urllib.error.URLError, OSError, ValueError) as exc:
            last_error = exc
            if attempt < retries:
                time.sleep(min(2 ** (attempt - 1), 8))
    raise RuntimeError(f"failed after {retries} attempts: {url}: {last_error}")


def fetch_info(image_id: Any, **kw: Any) -> dict[str, Any]:
    """Best-effort provenance lookup; never fatal for the download itself."""
    url = f"https://picsum.photos/id/{urllib.parse.quote(str(image_id))}/info"
    try:
        raw, _ = fetch_bytes(url, expect_jpeg=False, **kw)
        info = json.loads(raw.decode("utf-8"))
        return info if isinstance(info, dict) else {}
    except Exception as exc:  # noqa: BLE001 - provenance is optional
        print(f"  warn: info lookup failed for id {image_id}: {exc}", file=sys.stderr)
        return {}


def image_id_from_url(url: str) -> str | None:
    match = re.search(r"/id/(\d+)/", urllib.parse.urlsplit(url).path)
    return match.group(1) if match else None


def load_manifest(path: Path) -> dict[str, dict[str, Any]]:
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        print(f"warn: ignoring unreadable manifest {path}: {exc}", file=sys.stderr)
        return {}
    records = data.get("sources", []) if isinstance(data, dict) else data
    if isinstance(records, dict):
        records = list(records.values())
    if not isinstance(records, list):
        return {}
    return {str(r["slug"]): r for r in records if isinstance(r, dict) and r.get("slug")}


def write_manifest(path: Path, records: dict[str, dict[str, Any]]) -> None:
    payload = {
        "tool": "download_photos.py",
        "license": "Unsplash License",
        "generated_at": utc_now(),
        "sources": [records[k] for k in sorted(records)],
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
        "--count", type=int, default=200, help="number of images (default: 200)"
    )
    p.add_argument(
        "--out",
        default="backend/static/assets/_sources",
        help="output dir, relative to repo root",
    )
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument(
        "--seed-prefix", default="xi", help="seed is '<prefix>-<n>' (default: xi)"
    )
    p.add_argument(
        "--throttle", type=float, default=0.5, help="seconds between requests"
    )
    p.add_argument("--timeout", type=float, default=30.0, help="per-request timeout")
    p.add_argument("--retries", type=int, default=3)
    p.add_argument(
        "--max-bytes", type=int, default=20 * 1024 * 1024, help="hard response cap"
    )
    args = p.parse_args()
    if args.count < 1 or args.width < 1 or args.height < 1:
        p.error("--count/--width/--height must be positive")
    if args.retries < 1 or args.throttle < 0 or args.max_bytes < 1024:
        p.error("invalid --retries/--throttle/--max-bytes")
    return args


def main() -> int:
    args = parse_args()
    out = Path(args.out)
    if not out.is_absolute():
        out = REPO_ROOT / out
    out.mkdir(parents=True, exist_ok=True)
    manifest_path = out / "manifest.json"
    records = load_manifest(manifest_path)
    opener = _opener()

    for n in range(1, args.count + 1):
        slug = f"{args.seed_prefix}-{n}"
        seed = slug
        dest = out / f"{slug}.jpg"
        url = f"https://picsum.photos/seed/{seed}/{args.width}/{args.height}.jpg"

        if dest.is_file() and dest.stat().st_size > 0:
            # Never re-download or overwrite an existing source image.
            record = records.get(slug, {})
            record.update(
                {
                    "slug": slug,
                    "file": dest.name,
                    "seed": seed,
                    "url": record.get("url") or url,
                    "license": record.get("license") or "Unsplash License",
                    "sha256": hashlib.sha256(dest.read_bytes()).hexdigest(),
                    "bytes": dest.stat().st_size,
                    "width": record.get("width", args.width),
                    "height": record.get("height", args.height),
                }
            )
            records[slug] = record
            status = "skip"
        else:
            time.sleep(args.throttle)
            data, final_url = fetch_bytes(
                url,
                opener=opener,
                timeout=args.timeout,
                max_bytes=args.max_bytes,
                retries=args.retries,
                expect_jpeg=True,
            )
            tmp = dest.with_suffix(".jpg.part")
            tmp.write_bytes(data)
            os.replace(tmp, dest)
            image_id = image_id_from_url(final_url)
            info: dict[str, Any] = {}
            if image_id:
                time.sleep(args.throttle)
                info = fetch_info(
                    image_id,
                    opener=opener,
                    timeout=args.timeout,
                    max_bytes=1024 * 1024,
                    retries=args.retries,
                )
            records[slug] = {
                "slug": slug,
                "file": dest.name,
                "seed": seed,
                "url": url,
                "resolved_url": final_url,
                "id": info.get("id", image_id),
                "author": info.get("author", ""),
                "unsplash_page": info.get("url", ""),
                "sha256": hashlib.sha256(data).hexdigest(),
                "license": "Unsplash License",
                "timestamp": utc_now(),
                "width": args.width,
                "height": args.height,
                "bytes": len(data),
            }
            status = f"ok {len(data)} B"

        write_manifest(manifest_path, records)
        if n % 20 == 0 or n == args.count:
            print(f"[{n}/{args.count}] {slug}: {status}")

    print(f"done: {len(records)} sources in manifest {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
