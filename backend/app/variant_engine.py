"""
variant_engine.py — генерация случайных колод/вариантов слайдов.

Если доступен движок cool-preza (engine/layouts.py с random_plan и body),
используем его. Иначе честно откатываемся на локальные ARCHETYPES из presets
и возвращаем предупреждение, которое API пробрасывает клиенту.

Путь к движку: env COOL_PREZA_ENGINE, по умолчанию
~/.claude/skills/cool-preza/engine. Проверяется на каждый вызов: layouts.py
может появиться позже (скилл ещё наполняется), кеш здесь не нужен.
"""

from __future__ import annotations

import importlib.util
import logging
import os
import random
import re
import sys
from typing import Any

from .presets import ARCHETYPES
from .xi_engine import eval_body

log = logging.getLogger("xi_studio.variant_engine")

ENGINE_ENV = "COOL_PREZA_ENGINE"
DEFAULT_ENGINE = os.path.expanduser("~/.claude/skills/cool-preza/engine")

MAX_COUNT = 3000
SLIDE_KEYS = ("theme", "topic", "sub", "body", "sec", "fan")

# Нейтральные, не привязанные к LineOps слова и числа для ctx движка layout'ов.
GENERIC_LABELS = ("элемент", "связь", "результат", "контекст")
GENERIC_METRICS = ("12", "24", "36", "48", "60", "72")


def engine_dir() -> str:
    return os.environ.get(ENGINE_ENV) or DEFAULT_ENGINE


def layouts_path() -> str:
    return os.path.join(engine_dir(), "layouts.py")


def engine_available() -> bool:
    return os.path.isfile(layouts_path())


def _load_layouts():
    path = layouts_path()
    if not os.path.isfile(path):
        return None
    try:
        spec = importlib.util.spec_from_file_location("cool_preza_layouts", path)
        if spec is None or spec.loader is None:
            return None
        mod = importlib.util.module_from_spec(spec)
        # @dataclass внутри layouts.py ищет свой модуль в sys.modules
        sys.modules[spec.name] = mod
        try:
            spec.loader.exec_module(mod)
        except Exception:
            sys.modules.pop(spec.name, None)
            raise
        return mod
    except Exception as exc:  # движок есть, но сломан — тоже fallback
        log.warning("cool-preza layouts.py failed to load (%s): %s", path, exc)
        return None


def _get(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _fallback(
    count: int, seed: int | None, themes: list[str] | None
) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    wanted = {str(t) for t in themes} if themes else set()
    pool = [a for a in ARCHETYPES if not wanted or a.get("theme") in wanted] or list(
        ARCHETYPES
    )
    items: list[dict[str, Any]] = []
    for _ in range(count):
        a = pool[rng.randrange(len(pool))]
        item = {key: a.get(key, "" if key != "fan" else False) for key in SLIDE_KEYS}
        item["archetype"] = a.get("id", "preset")
        items.append(item)
    return items


def _make_ctx(plan: Any, index: int, seed: int) -> dict[str, Any]:
    """Детерминированный ctx для layouts.body: seed + индекс, без LineOps-слов."""
    rng = random.Random(seed * 1000003 + index + 1)
    title = _get(plan, "topic", "") or _get(plan, "title", "")
    title = " ".join(str(title).split())[:90] or f"ВАРИАНТ {index + 1:02d}"
    labels = list(GENERIC_LABELS)
    rng.shuffle(labels)
    metrics = list(GENERIC_METRICS)
    rng.shuffle(metrics)
    return {
        "title": title,
        "labels": labels[:4],
        "metrics": metrics[:4],
        "photo": "",
        "seed": seed + index,
    }


def _eval_source(source: Any, index: int) -> str:
    """layouts.body отдаёт исходник f-строки — превращаем его в HTML через xi_engine."""
    if not isinstance(source, str) or not source.strip():
        return ""
    try:
        html = eval_body(source)
    except Exception as exc:
        log.warning("xi_engine.eval_body failed on variant %d: %s", index, exc)
        return ""
    if not html.strip() or "DSL ERR:" in html:
        log.warning("xi_engine.eval_body returned an error marker on variant %d", index)
        return ""
    # xi.ARROWS нумерует маркеры xaN глобальным счётчиком — без нормализации
    # одинаковый seed давал бы разные HTML между запросами.
    ids: dict[str, str] = {}

    def stable_id(match: re.Match[str]) -> str:
        token = match.group(0)
        if token not in ids:
            ids[token] = f"xa{index + 1}_{len(ids) + 1}"
        return ids[token]

    return re.sub(r"xa\d+", stable_id, html)


def _reserve_body(index: int) -> str:
    """Короткий понятный слайд, если композиция недоступна (не пусто!)."""
    source = (
        "{T(140, 260, 'ВАРИАНТ %02d', 84, cls='w')}\n" % (index + 1)
        + "{GB('Композиция недоступна — показан резервный слайд.')}"
    )
    return _eval_source(source, index) or (
        f"<div class='a' style='left:140px;top:260px;font-size:84px'>"
        f"ВАРИАНТ {index + 1:02d}</div>"
    )


def generate(
    count: int,
    seed: int | None = None,
    themes: list[str] | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    """Вернуть (items, warning). warning None, если использован движок cool-preza."""
    count = max(0, min(int(count), MAX_COUNT))
    if count == 0:
        return [], None

    layouts = _load_layouts()
    if (
        layouts is None
        or not callable(getattr(layouts, "random_plan", None))
        or not callable(getattr(layouts, "body", None))
    ):
        warning = (
            f"cool-preza layouts.py not found at {layouts_path()}; "
            "using local presets (set COOL_PREZA_ENGINE to enable the full engine)"
        )
        log.warning(warning)
        return _fallback(count, seed, themes), warning

    seed_i = 0 if seed is None else int(seed)
    try:
        plans = layouts.random_plan(count, seed_i, themes)
        if not isinstance(plans, (list, tuple)) or not plans:
            raise TypeError("random_plan must return a non-empty list of plans")
        plans = list(plans)[:count]

        items: list[dict[str, Any]] = []
        for index, plan in enumerate(plans):
            key = str(_get(plan, "key", "") or "")
            ctx = _make_ctx(plan, index, seed_i)
            source = ""
            try:
                # Реальный API: layouts.body(key: str, ctx: dict) -> f-строка.
                source = layouts.body(key, ctx)
            except Exception as exc:
                log.warning("layouts.body(%r) failed: %s", key, exc)
            body = _eval_source(source, index)
            if not body:
                body = _reserve_body(index)

            theme_raw = str(_get(plan, "theme", "night") or "night")
            bits = theme_raw.split()
            theme = bits[0] if bits else "night"
            # render_slides_html ожидает sec без префикса ("blue"/"green"),
            # тогда как random_plan отдаёт имена классов ("sec-blue").
            sec = bits[1].removeprefix("sec-") if len(bits) > 1 else ""
            signature = _get(plan, "signature", {})
            if not isinstance(signature, dict):
                signature = {}
            name = ""
            get_fn = getattr(layouts, "get", None)
            if callable(get_fn):
                try:
                    name = getattr(get_fn(key), "name", "") or ""
                except Exception:
                    name = ""
            items.append(
                {
                    "theme": theme,
                    "topic": ctx["title"],
                    "sub": name
                    or key.replace("_", " ")
                    or f"композиция {index + 1:02d}",
                    "body": body,
                    "sec": sec,
                    "fan": bool(signature.get("hero") in ("ring", "arrow")),
                    "archetype": key or "layout",
                }
            )
        return items, None
    except Exception as exc:
        warning = f"cool-preza layouts.py failed ({exc}); using local presets"
        log.warning(warning)
        return _fallback(count, seed, themes), warning
