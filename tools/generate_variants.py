#!/usr/bin/env python3
"""Shard worker for the 3000-variant XI/blueprint slide catalogue.

One invocation renders K slides for one shard: deterministic ``random_plan``,
f-string DSL evaluation with the xi primitives, ONE HTML deck, ONE shoot.mjs
run, thumbnails, and ``<out>/shard_N.json``.  Full PNGs and thumbnails are also
copied into the shared static directory so the aggregator can reference them.

Usage (shard numbers are 1-based, 1..M):

    python3 tools/generate_variants.py \
        --shard 1 --total 12 --count-per-shard 250 \
        --seeds-dir backend/static/assets/_sources \
        --art-dir backend/static/assets/gen \
        --out /tmp/opencode/variant_shards/shard_01

Global slide id = (shard - 1) * K + i, zero padded to five digits.  With
12 shards x 250 slides the ids are 00001..03000 with no collisions.
"""

from __future__ import annotations

import argparse
import glob
import importlib.util
import json
import os
import random
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
ENGINE_DIR = Path("/home/dmitrij/.claude/skills/cool-preza/engine")
STATIC_DIR = REPO_ROOT / "backend" / "static"
DEFAULT_STATIC_OUT = STATIC_DIR / "variants"
BASE_SEED = 20261129  # shard seed = BASE_SEED + shard number

IMG_W, IMG_H = 1920, 1080
THUMB_W, THUMB_H = 480, 270
FILTERS = (
    "stipple",
    "two_tone_stipple",
    "ascii_art",
    "grain",
    "bayer_dither",
    "halftone",
    "edge_blueprint",
)
FILTER_LABELS = {
    "stipple": "STIPPLE",
    "two_tone_stipple": "TWO-TONE",
    "ascii_art": "ASCII ART",
    "grain": "GRAIN",
    "bayer_dither": "BAYER DITHER",
    "halftone": "HALFTONE",
    "edge_blueprint": "EDGE BLUEPRINT",
}
LABEL_POOL = (
    "сигнал",
    "контур",
    "поток",
    "результат",
    "данные",
    "архитектура",
    "ритм",
    "канал",
    "слой",
    "цикл",
    "петля",
    "проверка",
    "гипотеза",
    "вывод",
    "масштаб",
    "инструмент",
)
METRIC_POOL = (
    "12",
    "24",
    "36",
    "48",
    "60",
    "72",
    "84",
    "96",
    "108",
    "120",
    "1.5",
    "2.4",
    "3.6",
    "4.8",
    "7.2",
    "9.6",
)
PLAYWRIGHT_CANDIDATES = (
    "/home/dmitrij/Projects/SmartKIM/node_modules/playwright/index.mjs",
    "/home/dmitrij/Projects/NTO/node_modules/playwright/index.mjs",
    "/home/dmitrij/.hermes/hermes-agent/node_modules/playwright/index.mjs",
)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Log:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def __call__(self, msg: str) -> None:
        line = f"[{utc_now()}] {msg}"
        print(line, flush=True)
        with self.path.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")


def load_module(name: str, path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"cannot load {path}")
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod  # dataclasses in layouts.py needs a live module
    spec.loader.exec_module(mod)
    return mod


def fix_dsl(raw: str) -> str:
    """Repair two defects in layouts.py's DSL output without editing the engine.

    ``_lit`` replaces every apostrophe with U+2019, which breaks SVG attributes
    and turns nested ``A(...)`` / ``P(...)`` calls into inert literal text inside
    quoted f-string arguments.  Restore quotes and expand those nested calls
    into inline HTML (single-quoted attributes keep the enclosing string valid).
    """
    raw = raw.replace("\u2019", "'")

    def accent(m: re.Match[str]) -> str:
        return f"<span class='ac'>{m.group(1)}</span>"

    def plate(m: re.Match[str]) -> str:
        text, kind = m.group(1), m.group(2)
        classes = " ".join(k if k.startswith("p") else "p" + k for k in kind.split())
        return f"<span class='{classes}'>{text}</span>"

    # _lit() uses json.dumps, so nested calls inside text appear as escaped
    # double quotes: A(\"2.4\") / P(\"text\", \"pa\", 26, 160, 360, \"\").
    raw = re.sub(r'A\(\\"([^"\\]*)\\"\)', accent, raw)
    raw = re.sub(r'P\(\\"([^"\\]*)\\",\s*\\"([^"\\]*)\\"(?:,[^)]*)?\)', plate, raw)
    # Legacy single-quoted form kept for older shards / fallback catalogues.
    raw = re.sub(r"A\('([^']*)'\)", accent, raw)
    raw = re.sub(r"P\('([^']*)',\s*'([^']*)'(?:,[^)]*)?\)", plate, raw)
    return raw


def manifest_records(directory: Path) -> list[dict[str, Any]]:
    path = directory / "manifest.json"
    if not path.is_file():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    for key in ("sources", "outputs", "variants", "entries"):
        if isinstance(data, dict) and isinstance(data.get(key), list):
            return [r for r in data[key] if isinstance(r, dict)]
    if isinstance(data, list):
        return [r for r in data if isinstance(r, dict)]
    return []


def source_slugs(seeds_dir: Path) -> list[str]:
    slugs = [str(r["slug"]) for r in manifest_records(seeds_dir) if r.get("slug")]
    if not slugs:
        slugs = [p.stem for p in sorted(seeds_dir.glob("*.jpg"))]
    return sorted(set(slugs))


def art_lookup(art_dir: Path) -> dict[tuple[str, str], str]:
    lookup: dict[tuple[str, str], str] = {}
    for r in manifest_records(art_dir):
        slug, flt, name = r.get("source_slug"), r.get("filter"), r.get("file")
        if slug and flt and name:
            lookup[(str(slug), str(flt))] = str(name)
    if not lookup:
        for p in sorted(art_dir.glob("*.png")):
            parts = p.stem.split("-")
            if len(parts) >= 3:
                lookup[(parts[0], parts[-1])] = p.name
    return lookup


class Worker:
    def __init__(self, args: argparse.Namespace, log: Log) -> None:
        self.args = args
        self.log = log
        self.out = args.out.resolve()
        self.static_out = args.static_dir.resolve()
        # Base catalog owns the canonical adjacent_ok; concept modules may not export it.
        self.base_layouts = load_module("cp_layouts", args.engine / "layouts.py")
        concept = getattr(args, "concept", None)
        if concept:
            # Concept modules import layouts by bare name; make the engine
            # directory resolvable before loading them from an explicit path.
            engine_path = str(Path(args.engine).resolve())
            if engine_path not in sys.path:
                sys.path.insert(0, engine_path)
            self.layouts = load_module("cp_concept", Path(concept))
            self.log(f"concept family: {concept}")
        else:
            self.layouts = self.base_layouts
        self.xi = load_module("cp_xi", args.engine / "xi.py")
        self.env: dict[str, Any] = {
            name: getattr(self.xi, name)
            for name in dir(self.xi)
            if not name.startswith("__")
        }
        # Use the engine's canonical 6-arg NOISE(x0,y0,w,h,n,seed); concepts call it.

    def _noise(self, n: int = 2400, col: str | None = None) -> str:
        import numpy as np

        rng = np.random.default_rng(7)
        col = col or self.xi.FG_N
        ops = (".14", ".22", ".35")
        rects = "".join(
            f'<rect x="{int(rng.integers(40, 1880))}" y="{int(rng.integers(40, 1040))}" '
            f'width="2" height="2" fill="{col}" opacity="{ops[i % 3]}"/>'
            for i in range(n)
        )
        return self.xi.SVG(rects)

    def _archetype(self, key: str) -> Any:
        """Concept families expose get()/ARCHETYPES inconsistently; be tolerant."""
        getter = getattr(self.layouts, "get", None)
        if callable(getter):
            try:
                item = getter(key)
                if item is not None:
                    return item
            except Exception:
                pass
        for attr in ("ARCHETYPES", "CATALOG"):
            items = getattr(self.layouts, attr, None)
            if isinstance(items, (list, tuple)):
                for item in items:
                    ik = (
                        item.get("key")
                        if isinstance(item, dict)
                        else getattr(item, "key", "")
                    )
                    if str(ik) == key:
                        return item
        return {"key": key, "name": key, "signature": {}}

    def _archetype_name(self, key: str) -> str:
        item = self._archetype(key)
        if isinstance(item, dict):
            return str(item.get("name", key))
        return str(getattr(item, "name", key))

    def eval_body(self, raw: str) -> str:
        """xi_engine-style f-string DSL evaluation with limited primitives."""
        raw = (raw or "").strip()
        if not raw:
            return ""
        expr = "f'''" + raw.replace("'''", "\\'\\'\\'") + "'''"
        try:
            return eval(expr, {"__builtins__": {}}, self.env)  # noqa: S307
        except Exception:
            out = []
            for line in raw.splitlines():
                try:
                    out.append(
                        eval(  # noqa: S307
                            "f'''" + line.replace("'''", "\\'\\'\\'") + "'''",
                            {"__builtins__": {}},
                            self.env,
                        )
                    )
                except Exception as exc:  # noqa: BLE001
                    out.append(
                        f'<div class="a" style="left:60px;top:60px;color:#ff6b6b;'
                        f'font-size:18px">DSL ERR: {exc}</div>'
                    )
            return "\n".join(out)

    def run(self) -> None:
        t0 = time.perf_counter()
        a = self.args
        seed = BASE_SEED + a.shard
        k = a.count_per_shard
        self.log(
            f"shard {a.shard}/{a.total}: K={k} seed={seed} "
            f"ids={(a.shard - 1) * k + 1:05d}..{(a.shard * k):05d}"
        )
        self.out.mkdir(parents=True, exist_ok=True)
        self.static_out.mkdir(parents=True, exist_ok=True)

        slugs = source_slugs(a.seeds_dir)
        art = art_lookup(a.art_dir)
        art_files = sorted({v for v in art.values()})
        if not slugs:
            raise RuntimeError(f"no source photos in {a.seeds_dir}")
        if not art_files:
            raise RuntimeError(f"no art PNGs in {a.art_dir}")
        self.log(
            f"assets: {len(slugs)} sources, {len(art)} art mappings, {len(art_files)} art files"
        )

        plan = self.layouts.random_plan(
            k, seed, themes=list(self.layouts.DEFAULT_THEMES)
        )
        if len(plan) != k:
            raise RuntimeError(f"random_plan returned {len(plan)}, expected {k}")

        rng_global = random.Random(seed * 1_000_003)
        deck = self.xi.Deck(f"XI variants shard {a.shard:02d}")
        self.xi.SEC_CLASS.clear()
        meta: list[dict[str, Any]] = []
        dsl_errors = 0
        short_bodies = 0

        for i, item in enumerate(plan, 1):
            g = (a.shard - 1) * k + i
            vid = f"{g:05d}"
            key = str(item["key"])
            theme = str(item["theme"])
            base, _, sec_token = theme.partition(" ")
            sec = sec_token.removeprefix("sec-") if sec_token else ""
            if sec:
                self.xi.SEC_CLASS[i] = f"sec-{sec}"

            src = slugs[(g - 1) % len(slugs)]
            flt = FILTERS[g % len(FILTERS)]
            art_file = art.get((src, flt))
            if art_file is None:
                art_file = next(
                    (f for (s, _), f in art.items() if s == src),
                    art_files[(g - 1) % len(art_files)],
                )
            photo = f"assets/gen/{art_file}"

            rng = random.Random(seed * 7_000_001 + g)
            labels = [rng.choice(LABEL_POOL) for _ in range(6)]
            metrics = [rng.choice(METRIC_POOL) for _ in range(4)]
            title = f"ВАРИАНТ {vid}"
            raw = fix_dsl(
                self.layouts.body(
                    key,
                    {
                        "title": title,
                        "labels": labels,
                        "metrics": metrics,
                        "photo": photo,
                        "seed": g,
                    },
                )
            )
            body = self.eval_body(raw)
            if "DSL ERR" in body:
                dsl_errors += 1
            if len(body) < 100:
                short_bodies += 1

            entry = {
                "id": vid,
                "theme": theme,
                "archetype": key,
                "thumb": f"/static/variants/thumb_{vid}.png",
                "title": title,
                "topic": self._archetype_name(key),
                "sub": f"{FILTER_LABELS.get(flt, flt)} · {src}",
                "body": raw,
                "sec": sec,
                "fan": bool(g % 5 == 0),
                "image": f"/static/variants/v_{vid}.png",
            }
            meta.append(entry)
            deck.slide(base, title, key, body, fan=entry["fan"], no="")
            if i % 50 == 0:
                self.log(f"shard {a.shard}: {i}/{k} bodies built")

        if dsl_errors or short_bodies:
            raise RuntimeError(
                f"shard {a.shard}: {dsl_errors} DSL ERR, {short_bodies} empty bodies"
            )
        bad_adj = sum(
            1
            for x, y in zip(plan, plan[1:])
            if not self.base_layouts.adjacent_ok(
                self._archetype(x["key"]), self._archetype(y["key"])
            )
        )
        if bad_adj:
            raise RuntimeError(f"shard {a.shard}: {bad_adj} adjacent_ok violations")

        t_prepare = time.perf_counter() - t0
        deck.build(str(self.out))  # copies fonts/assets + writes index.html
        gen_link = self.out / "assets" / "gen"
        if not (gen_link.exists() or gen_link.is_symlink()):
            gen_link.symlink_to(a.art_dir.resolve(), target_is_directory=True)
        self.log(f"shard {a.shard}: deck built in {t_prepare:.1f}s")

        self.shoot()
        self.finalize(meta)
        self.log(
            f"shard {a.shard} DONE: {k} variants, total {time.perf_counter() - t0:.1f}s"
        )

    def shoot(self) -> None:
        shoot = self.args.engine / "shoot.mjs"
        pw = os.environ.get("PLAYWRIGHT_MJS") or next(
            (p for p in PLAYWRIGHT_CANDIDATES if Path(p).is_file()), ""
        )
        if not pw or not Path(pw).is_file():
            raise RuntimeError("Playwright module not found; set PLAYWRIGHT_MJS")
        env = os.environ.copy()
        env.update(
            {
                "PLAYWRIGHT_MJS": pw,
                "CHROMIUM": env.get("CHROMIUM") or "/usr/bin/chromium",
                "PYTHON": env.get("PYTHON") or sys.executable,
            }
        )
        self.log(f"shard {self.args.shard}: shoot.mjs start ({pw})")
        t0 = time.perf_counter()
        with (self.out / "build.log").open("a", encoding="utf-8") as fh:
            proc = subprocess.run(
                ["node", str(shoot), str(self.out)],
                cwd=str(REPO_ROOT),
                env=env,
                stdout=fh,
                stderr=subprocess.STDOUT,
                check=False,
            )
        if proc.returncode:
            raise RuntimeError(f"shoot.mjs exited {proc.returncode}")
        pngs = [
            p
            for p in (self.out / "png").glob("s*.png")
            if re.fullmatch(r"s\d+\.png", p.name)
        ]
        if len(pngs) != self.args.count_per_shard:
            raise RuntimeError(
                f"shard {self.args.shard}: {len(pngs)} screenshots, "
                f"expected {self.args.count_per_shard}"
            )
        self.log(
            f"shard {self.args.shard}: shoot done {len(pngs)} PNGs "
            f"in {time.perf_counter() - t0:.1f}s"
        )

    def finalize(self, meta: list[dict[str, Any]]) -> None:
        from PIL import Image, ImageStat

        t0 = time.perf_counter()
        shots = sorted(
            (
                p
                for p in (self.out / "png").glob("s*.png")
                if re.fullmatch(r"s\d+\.png", p.name)
            ),
            key=lambda p: int(p.stem[1:]),
        )
        if len(shots) != len(meta):
            raise RuntimeError(
                f"shard {self.args.shard}: {len(shots)} shots for {len(meta)} entries"
            )
        for entry, src in zip(meta, shots):
            vid = entry["id"]
            full = self.out / f"v_{vid}.png"
            thumb = self.out / f"thumb_{vid}.png"
            shutil.copyfile(src, full)
            shutil.copyfile(full, self.static_out / f"v_{vid}.png")
            with Image.open(full) as im:
                if im.size != (IMG_W, IMG_H):
                    raise RuntimeError(f"{full.name}: {im.size}")
                small = im.convert("RGB")
                small.thumbnail((THUMB_W, THUMB_H), Image.Resampling.LANCZOS)
                small.save(thumb, optimize=True)
            shutil.copyfile(thumb, self.static_out / f"thumb_{vid}.png")

        shard_file = self.out / f"shard_{self.args.shard}.json"
        shard_file.write_text(
            json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8"
        )

        # Lightweight sanity check on the first, middle and last screenshot.
        stats = []
        for idx in {0, len(meta) // 2, len(meta) - 1}:
            vid = meta[idx]["id"]
            with Image.open(self.static_out / f"v_{vid}.png") as im:
                g = im.convert("L")
                g.thumbnail((96, 54))
                stats.append(f"{vid}:{ImageStat.Stat(g).stddev[0]:.1f}")
        self.log(
            f"shard {self.args.shard}: {len(meta)} full PNGs + thumbs, "
            f"{shard_file.name}, stddev {', '.join(stats)}, "
            f"finalize {time.perf_counter() - t0:.1f}s"
        )


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--shard", type=int, required=True, help="1-based shard number")
    p.add_argument("--total", type=int, required=True, help="total number of shards")
    p.add_argument("--count-per-shard", type=int, required=True, help="K slides")
    p.add_argument("--seeds-dir", type=Path, required=True, help="source photo dir")
    p.add_argument("--art-dir", type=Path, required=True, help="generated art PNG dir")
    p.add_argument("--out", type=Path, required=True, help="shard work dir")
    p.add_argument(
        "--static-dir",
        type=Path,
        default=DEFAULT_STATIC_OUT,
        help="shared static/variants dir for final PNGs",
    )
    p.add_argument(
        "--engine", type=Path, default=ENGINE_DIR, help="cool-preza engine dir"
    )
    p.add_argument(
        "--concept",
        type=Path,
        default=None,
        help="optional concept-family module with random_plan/body/DEFAULT_THEMES",
    )
    a = p.parse_args()
    if not (1 <= a.shard <= a.total):
        p.error("--shard must be in 1..--total (shard numbers are 1-based)")
    if a.count_per_shard < 1 or a.total < 1:
        p.error("--count-per-shard and --total must be positive")
    for d in (a.seeds_dir, a.art_dir):
        if not d.is_dir():
            p.error(f"directory not found: {d}")
    return a


def main() -> int:
    args = parse_args()
    log = Log(args.out / "build.log")
    log(f"=== shard worker start: {vars(args)} ===")
    try:
        Worker(args, log).run()
    except Exception as exc:  # noqa: BLE001
        log(f"FAILED: {type(exc).__name__}: {exc}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
