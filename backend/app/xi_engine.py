"""
xi_engine.py — загрузчик движка XI и обёртка рендера слайдов в HTML.

Приоритет источника: env COOL_PREZA_ENGINE → ~/.claude/skills/cool-preza/engine.
Если движок недоступен, используется старый ~/.claude/skills/xi-deck с warning.
Модули грузятся через importlib.spec_from_file_location — без sys.path-хаков.
"""

from __future__ import annotations

import importlib.util
import logging
import os
import re
import shutil
import sys
import types
from typing import Any

ENGINE_ENV = "COOL_PREZA_ENGINE"
DEFAULT_ENGINE = os.path.expanduser("~/.claude/skills/cool-preza/engine")
BUNDLED_ENGINE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "engine"))
FALLBACK_ENGINE = "/home/dmitrij/.claude/skills/xi-deck"
SEC_NAMES = ("blue", "green", "navy", "mint", "forest")

log = logging.getLogger("xi_studio.xi_engine")


def engine_dir() -> str:
    """Каталог движка, выбранный через env (проверяется на импорте)."""
    return os.environ.get(ENGINE_ENV) or (DEFAULT_ENGINE if os.path.isfile(os.path.join(DEFAULT_ENGINE, "xi.py")) else BUNDLED_ENGINE)


def load_engine_module(
    name: str, directory: str | None = None, modname: str | None = None
):
    """Загрузить engine/<name>.py по файлу, не меняя sys.path.

    Регистрация в sys.modules нужна датаклассам layouts.py: @dataclass ищет
    свой модуль по имени во время exec_module.
    """
    base = directory if directory is not None else engine_dir()
    path = os.path.join(base, name + ".py")
    if not os.path.isfile(path):
        return None
    spec = importlib.util.spec_from_file_location(modname or f"cool_preza_{name}", path)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    try:
        spec.loader.exec_module(mod)
    except Exception:
        sys.modules.pop(spec.name, None)
        raise
    return mod


def _load_xi():
    primary = load_engine_module("xi")
    if primary is not None:
        return primary, False
    log.warning(
        "cool-preza engine not found at %s; falling back to xi-deck at %s",
        engine_dir(),
        FALLBACK_ENGINE,
    )
    fallback = load_engine_module(
        "xi", directory=FALLBACK_ENGINE, modname="xi_deck_fallback"
    )
    if fallback is None:
        raise ImportError(f"XI engine not found at {engine_dir()} or {FALLBACK_ENGINE}")
    return fallback, True


XI, USING_FALLBACK = _load_xi()
ENGINE_MODULE = XI
ENGINE_DIR = os.path.dirname(os.path.abspath(getattr(XI, "__file__", __file__)))
LAYOUTS = load_engine_module("layouts")

CSS = getattr(XI, "CSS", "")
Deck = getattr(XI, "Deck")
FG_N = getattr(XI, "FG_N", "#ECECF2")
_ENGINE_NOISE = getattr(XI, "NOISE", None)

# Все SECTION_CLASSES из cool-preza/tokens.md: точные hex-значения, включая
# сочетания, которых нет в базовом CSS старого xi-deck.
EXTRA_CSS = """
.night.sec-blue{background:#0F1440;--g1:rgba(139,156,255,.08);--g2:rgba(139,156,255,.19)}
.paper.sec-blue,.tint.sec-blue{background:#F1F2F9;--g1:rgba(75,85,214,.08);--g2:rgba(75,85,214,.18)}
.deep.sec-blue{background:#171B4A}
.night.sec-green{background:#09211A;--g1:rgba(127,224,181,.07);--g2:rgba(127,224,181,.17)}
.paper.sec-green{background:#F0F5F1;--g1:rgba(20,120,80,.08);--g2:rgba(20,120,80,.17)}
.night.sec-navy{background:#0B1033;--g1:rgba(139,156,255,.07);--g2:rgba(139,156,255,.17)}
.paper.sec-navy,.tint.sec-navy{background:#F1F2F9;--g1:rgba(75,85,214,.08);--g2:rgba(75,85,214,.18)}
.deep.sec-navy{background:#171B4A}
.night.sec-mint{background:#09211A;--g1:rgba(127,224,181,.07);--g2:rgba(127,224,181,.17)}
.paper.sec-mint{background:#F2FAF5;--g1:rgba(30,142,90,.17);--g2:rgba(30,142,90,.42)}
.deep.sec-mint{background:#08201A;--g1:rgba(127,224,181,.06);--g2:rgba(127,224,181,.16)}
.night.sec-forest{background:#08201A;--g1:rgba(127,224,181,.06);--g2:rgba(127,224,181,.16)}
.paper.sec-forest{background:#F2FAF5;--g1:rgba(30,142,90,.17);--g2:rgba(30,142,90,.42)}
.deep.sec-forest{background:#08201A;--g1:rgba(127,224,181,.06);--g2:rgba(127,224,181,.16)}
.night.sec-blue .ttl>span:first-child,.night.sec-blue .ttl .box{background:#ECECF2;color:#0A0A10}
"""

# Исходные hex-токены XI. check.py требует их присутствия в HTML, поэтому
# настройки только ДОПИСЫВАют правила — исходный CSS и разметка не меняются.
TOKEN_DEFAULTS = {
    "accent": "#8B9CFF",
    "accent_d": "#4B55D6",
    "ink": "#0A0A10",
    "paper": "#F4F5F1",
    "night": "#07080D",
    "deep": "#15183D",
    "fg_n": "#ECECF2",
}
HEX_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _section_selectors() -> dict[str, str]:
    """Все селекторы секций из EXTRA_CSS, сгруппированные по теме."""
    groups: dict[str, list[str]] = {"night": [], "paper": [], "deep": []}
    for line in EXTRA_CSS.splitlines():
        if not line.strip().startswith(".") or "{" not in line:
            continue
        selector = line.split("{", 1)[0].strip()
        if " " in selector:  # потомки обрабатываются отдельно (шапка секции)
            continue
        for part in selector.split(","):
            part = part.strip()
            if ".sec-" not in part:
                continue
            group = (
                "night"
                if part.startswith(".night")
                else ("deep" if part.startswith(".deep") else "paper")
            )
            groups[group].append(part)
    return {key: ",".join(parts) for key, parts in groups.items()}


SECTION_SELECTORS = _section_selectors()
HEAD_SELECTORS = (
    ".night .ttl>span:first-child,.deep .ttl>span:first-child,"
    ".night .ttl .box,.deep .ttl .box,"
    ".night.sec-blue .ttl>span:first-child,.night.sec-blue .ttl .box"
)


def _validated_colors(settings: Any) -> dict[str, str]:
    """Только известные ключи со строгим hex; всё остальное игнорируется."""
    if settings is None:
        return {}
    if isinstance(settings, dict):
        data = settings
    elif hasattr(settings, "model_dump"):
        data = settings.model_dump()
    else:
        try:
            data = dict(settings)
        except (TypeError, ValueError):
            return {}
    out: dict[str, str] = {}
    for key, value in data.items():
        if key not in TOKEN_DEFAULTS:
            continue
        if not isinstance(value, str) or HEX_RE.fullmatch(value) is None:
            continue
        out[key] = value
    return out


def settings_css(settings: dict | None) -> str:
    """Append-only блок переопределений палитры; ``""`` если настроек нет.

    Правила идут после CSS движка и EXTRA_CSS, поэтому оригинальные hex-токены
    остаются в HTML (требование check.py). ``!important`` нужен лишь там, где
    цвет задан инлайновым ``style`` — остальные переопределения выигрывают
    порядком следования или обычной специфичностью CSS.
    """
    valid = _validated_colors(settings)
    if not valid:
        return ""
    p = dict(TOKEN_DEFAULTS)
    p.update(valid)
    rules = [
        f".night{{background:{p['night']}}}",
        f".paper,.tint{{background:{p['paper']}}}",
        f".deep{{background:{p['deep']}}}",
        # Do NOT override .night.sec-blue / .paper.sec-green etc. here:
        # EXTRA_CSS already carries the exact original section backgrounds.
        f".night,.deep{{color:{p['fg_n']};--fg:{p['fg_n']};--bg-acc:{p['accent']}}}",
        f".paper,.tint{{color:{p['ink']};--fg:{p['ink']};--bg-acc:{p['accent_d']}}}",
        f".pw{{background:{p['fg_n']};color:{p['ink']}}}",
        f".pk{{background:{p['ink']};color:{p['fg_n']}}}",
        f".pa{{background:{p['accent']};color:{p['ink']}}}",
        f".ac{{color:{p['accent']}}}",
        f".paper .ac,.tint .ac{{color:{p['accent_d']}}}",
        f".num{{background:{p['accent']};color:{p['ink']}}}",
        f"{HEAD_SELECTORS}{{background:{p['fg_n']};color:{p['ink']};border-color:{p['fg_n']}}}",
        '[fill="#8B9CFF"]' + "{fill:" + p["accent"] + "}",
        '[stroke="#8B9CFF"]' + "{stroke:" + p["accent"] + "}",
        '[fill="#ECECF2"]' + "{fill:" + p["fg_n"] + "}",
        '[stroke="#0A0A10"]' + "{stroke:" + p["ink"] + "}",
        # инлайновые стили хелперов перебиваются только через !important
        '[style*="text-decoration-color:#8B9CFF"]'
        + "{text-decoration-color:"
        + p["accent"]
        + "!important}",
        '[style*="fill:#ECECF2"]' + "{fill:" + p["fg_n"] + "!important}",
        '[style*="stroke:#0A0A10"]' + "{stroke:" + p["ink"] + "!important}",
        '[style*="border:2px solid #0A0A10"],[style*="border:2px dashed #0A0A10"]'
        + "{border-color:"
        + p["ink"]
        + "!important}",
    ]
    return "\n".join(rules)


def NOISE(*args: Any, **kwargs: Any) -> str:
    """Пыльца: совместимость старого NOISE(n, col) и нового NOISE(x,y,w,h,n,seed)."""
    new_style = len(args) >= 4 or any(k in kwargs for k in ("x0", "y0", "w", "h"))
    if new_style and callable(_ENGINE_NOISE):
        return _ENGINE_NOISE(*args, **kwargs)

    n = kwargs.pop("n", None)
    col = kwargs.pop("col", None)
    if len(args) >= 2:
        n = args[0] if n is None else n
        col = args[1] if col is None else col
    elif len(args) == 1 and n is None:
        n = args[0]
    count = int(n if n is not None else 2400)
    color = col or FG_N

    import numpy as np

    rng = np.random.default_rng(7)
    ops = (".14", ".22", ".35")
    rects = "".join(
        f'<rect x="{int(rng.integers(40, 1880))}" y="{int(rng.integers(40, 1040))}" width="2" height="2" fill="{color}" opacity="{ops[i % 3]}"/>'
        for i in range(count)
    )
    return getattr(XI, "SVG")(rects)


_BG_PARAM_KEYS = ("kind", "theme", "seed", "intensity", "color", "opacity", "cell")


def background(*args: Any, **kwargs: Any) -> str:
    """Фон слайда: реальная реализация в engine/xi.py (задача A).

    На старом движке или до появления ``XI.background`` возвращаем пустоту —
    рендер остаётся совместимым, а имя доступно в eval/exec DSL.
    """
    fn = getattr(XI, "background", None)
    if callable(fn):
        return fn(*args, **kwargs)
    return ""


def _effect_html(bg: Any, theme: str) -> str:
    """HTML одного фонового эффекта по словарю слайда ``bg``."""
    if not isinstance(bg, dict) or not bg:
        return ""
    enabled = bg.get("enabled")
    kind = bg.get("kind") or "none"
    if enabled is False or kind == "none":
        return ""
    kwargs = {key: bg[key] for key in _BG_PARAM_KEYS if key in bg}
    kwargs["theme"] = theme
    try:
        return background(**kwargs) or ""
    except Exception as exc:
        log.warning("background effect failed: %s", exc)
        return ""


def _wrap_effect(html: str) -> str:
    """Слой фона идёт сразу после <section>, до линеек и bodies."""
    if not html:
        return ""
    if 'class="bge"' in html:
        return html
    return (
        '<div class="bge" style="position:absolute;left:0;top:0;'
        'width:1920px;height:1080px;overflow:hidden;pointer-events:none;z-index:0">'
        + html
        + "</div>"
    )


def _deck_effects(deck: Any) -> list[str] | None:
    """Эффекты из Deck.BG (raw_code); без BG возвращаем None."""
    store = getattr(deck, "BG", None)
    if not store:
        return None
    effects: list[str] = []
    for idx, slide in enumerate(getattr(deck, "S", [])):
        theme = slide[0]
        bg = None
        if isinstance(store, dict):
            bg = store.get(idx)
            if bg is None:
                bg = store.get(idx + 1)
        elif isinstance(store, (list, tuple)) and idx < len(store):
            bg = store[idx]
        effects.append(_wrap_effect(_effect_html(bg, theme)))
    return effects


def N(x: Any, y: Any, n: Any, col: str | None = None) -> str:
    """Номер-кружок с опциональным цветом фона и авто-контрастным текстом."""
    if not col:
        return XI.N(x, y, n)
    h = col.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    fg = "#0A0A10"
    if len(h) == 6:
        try:
            r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
            if (0.299 * r + 0.587 * g + 0.114 * b) < 140:
                fg = "#ECECF2"
        except ValueError:
            pass
    return f'<div class="num" style="left:{x}px;top:{y}px;background:{col};color:{fg}">{n}</div>'


def ARROWS(paths: Any, col: str | None = None, dash: str = "7 7") -> str:
    """Стрелки-шины с опциональным паттерном пунктира (dash='' — сплошная)."""
    html = XI.ARROWS(paths) if col is None else XI.ARROWS(paths, col)
    d = (dash or "").strip()
    if d == "7 7":
        return html
    if not d or d in ("none", "solid"):
        return html.replace(' stroke-dasharray="7 7"', "", 1)
    return html.replace('stroke-dasharray="7 7"', f'stroke-dasharray="{d}"', 1)


def eval_namespace() -> dict[str, Any]:
    """Все публичные имена загруженного движка для eval DSL и exec(raw_code)."""
    ns: dict[str, Any] = {}
    for name, value in vars(XI).items():
        if name.startswith("_") or isinstance(value, types.ModuleType):
            continue
        ns[name] = value
    ns["Deck"] = Deck
    ns["NOISE"] = NOISE  # dual-signature обёртка поверх движка
    ns["N"] = N
    ns["ARROWS"] = ARROWS
    ns.setdefault("background", background)  # есть и на fallback-движке
    return ns


# Реэкспорт на уровне модуля: from app.xi_engine import BRACKETS, ...
for _name, _value in eval_namespace().items():
    # NOISE, background и ARROWS остаются динамическими обёртками: они обращаются к
    # XI в момент вызова, поэтому подмены движка/тестов видны без переимпорта.
    if _name not in ("NOISE", "background", "ARROWS"):
        globals()[_name] = _value


def shoot_path() -> str:
    """env SHOOT_MJS → cool-preza/engine/shoot.mjs → старый xi-deck/shoot.mjs."""
    from_env = os.environ.get("SHOOT_MJS")
    if from_env:
        return from_env
    primary = os.path.join(engine_dir(), "shoot.mjs")
    if os.path.isfile(primary):
        return primary
    return os.path.join(FALLBACK_ENGINE, "shoot.mjs")


def check_playwright_available() -> bool:
    return shutil.which("node") is not None and os.path.isfile(shoot_path())


def _deck_to_html(
    d: Deck,
    secs: list[str] | None = None,
    font_base: str = "/static/fonts",
    settings: dict | None = None,
    effects: list[str] | None = None,
) -> str:
    css = (
        CSS.replace("fonts/martian/", f"{font_base}/martian/")
        + EXTRA_CSS
        + settings_css(settings)
    )
    sections: list[str] = []
    num = 0
    for idx, (theme, title, box, body, fan, no) in enumerate(d.S):
        if no is None and title:
            num += 1
            no = f"{num:02d}"
        t = ""
        if title:
            t = (
                f'<div class="ttl"><span><span class="no">{no or ""}</span> {title}</span>'
                + (f'<span class="box">{box}</span>' if box else "")
                + "</div>"
            )
        sec = secs[idx] if secs and idx < len(secs) else ""
        sec_cls = f" sec-{sec}" if sec in SEC_NAMES else ""
        fan_html = getattr(XI, "FAN")(getattr(XI, "fg_of")(theme)) if fan else ""
        effect = effects[idx] if effects and idx < len(effects) else ""
        sections.append(
            f'<section class="s {theme}{sec_cls}">{effect}{getattr(XI, "rulers")()}{fan_html}{body}{t}</section>'
        )

    return (
        f'<!doctype html><html lang="ru"><head><meta charset="utf-8">'
        f"<title>{d.title}</title><style>{css}</style></head><body>\n"
        + "\n".join(sections)
        + "\n</body></html>"
    )


def _eval_lines(raw: str, env: dict[str, Any]) -> list[str]:
    """Построчная оценка DSL: общий путь для fallback и annotate=True."""
    out_lines: list[str] = []
    for line in raw.splitlines():
        try:
            out_lines.append(
                eval(
                    "f'''" + line.replace("'''", "\\'\\'\\'") + "'''",
                    {"__builtins__": {}},
                    env,
                )
            )
        except Exception as exc:
            out_lines.append(
                f'<div class="a" style="left:60px;top:60px;color:#ff6b6b;font-size:18px">DSL ERR: {exc}</div>'
            )
    return out_lines


def eval_body(raw: str, annotate: bool = False) -> str:
    raw = (raw or "").strip()
    if not raw:
        return ""
    env = eval_namespace()
    if annotate:
        # Каждая строка DSL (включая битые) получает обёртку с 0-based индексом:
        # фронтенд использует его как индекс строки в исходном DSL.
        return "\n".join(
            f'<div class="xi-el" data-dsl-line="{i}" style="display:contents">'
            + html
            + "</div>"
            for i, html in enumerate(_eval_lines(raw, env))
        )
    try:
        return eval(
            "f'''" + raw.replace("'''", "\\'\\'\\'") + "'''", {"__builtins__": {}}, env
        )
    except Exception:
        # Fallback: evaluate line-by-line so one broken expression does not break the whole slide
        return "\n".join(_eval_lines(raw, env))


def render_slides_html(
    title: str,
    slides: list[dict],
    font_base: str = "/static/fonts",
    settings: dict | None = None,
    annotate: bool = False,
) -> str:
    d = Deck(title)
    secs: list[str] = []
    effects: list[str] = []
    for sl in slides:
        theme = sl.get("theme", "night")
        if theme.startswith("sec-") and theme[4:] in SEC_NAMES:
            sec = theme[4:]
            theme = "night" if sec in ("blue", "navy", "forest", "mint") else "paper"
        else:
            sec = sl.get("sec", "")
        topic = sl.get("topic", "")
        sub = sl.get("sub")
        body = eval_body(sl.get("body", ""), annotate=annotate)
        if font_base.startswith("/static"):
            body = body.replace('src="assets/', 'src="/static/assets/')
        else:
            body = body.replace('src="/static/assets/', 'src="assets/')
        fan = bool(sl.get("fan", False))
        no = sl.get("no")
        effects.append(_wrap_effect(_effect_html(sl.get("bg"), theme)))
        d.slide(theme, topic, sub, body, fan=fan, no=no)
        secs.append(sec)
    return _deck_to_html(
        d, secs=secs, font_base=font_base, settings=settings, effects=effects
    )


def render_raw_code(
    raw_code: str,
    font_base: str = "/static/fonts",
    settings: dict | None = None,
) -> str:
    ns: dict[str, Any] = {"__builtins__": {}}
    ns.update(eval_namespace())
    ns.setdefault("background", background)
    exec(compile(raw_code, "<raw_code>", "exec"), ns)
    deck = next((v for v in ns.values() if isinstance(v, Deck)), None)
    if deck is None:
        raise ValueError("No Deck instance created in raw_code")
    return _deck_to_html(
        deck,
        font_base=font_base,
        settings=settings,
        effects=_deck_effects(deck),
    )
