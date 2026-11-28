"""
xi_engine.py — обёртка над скиллом xi-deck для рендера слайдов в HTML.
"""
from __future__ import annotations

import os
import shutil
import sys

SKILL_DIR = "/home/dmitrij/.claude/skills/xi-deck"
if SKILL_DIR not in sys.path:
    sys.path.insert(0, SKILL_DIR)

from xi import *  # noqa: F401,F403,E402

EXTRA_CSS = """
.paper.sec-green,.tint.sec-green{background:#F0F5F1}
.night.sec-blue{background:#0F1440}
.night.sec-blue .ttl>span:first-child,.night.sec-blue .ttl .box{background:#ECECF2;color:#0A0A10}
"""


def NOISE(n: int = 2400, col: str = FG_N) -> str:
    import numpy as np

    rng = np.random.default_rng(7)
    ops = (".14", ".22", ".35")
    rects = "".join(
        f'<rect x="{int(rng.integers(40, 1880))}" y="{int(rng.integers(40, 1040))}" width="2" height="2" fill="{col}" opacity="{ops[i % 3]}"/>'
        for i in range(n)
    )
    return SVG(rects)


def _deck_to_html(
    d: Deck,
    secs: list[str] | None = None,
    font_base: str = "/static/fonts",
) -> str:
    css = CSS.replace("fonts/martian/", f"{font_base}/martian/") + EXTRA_CSS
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
        sec_cls = f" sec-{sec}" if sec in ("blue", "green") else ""
        fan_html = FAN(fg_of(theme)) if fan else ""
        sections.append(f'<section class="s {theme}{sec_cls}">{rulers()}{fan_html}{body}{t}</section>')

    return (
        f'<!doctype html><html lang="ru"><head><meta charset="utf-8">'
        f'<title>{d.title}</title><style>{css}</style></head><body>\n'
        + "\n".join(sections)
        + "\n</body></html>"
    )


def eval_body(raw: str) -> str:
    raw = (raw or "").strip()
    if not raw:
        return ""
    env = {
        "P": P, "T": T, "C": C, "A": A, "N": N, "GB": GB, "SRC": SRC,
        "IMG": IMG, "HLINE": HLINE, "SVG": SVG, "ARROWS": ARROWS,
        "GLYPH": GLYPH, "LETTER": LETTER, "VDIM": VDIM, "RINGS": RINGS,
        "BARS": BARS, "LINE_CHART": LINE_CHART, "TIMELINE": TIMELINE,
        "TABLE": TABLE, "NOISE": NOISE,
        "ACC": ACC, "ACC_D": ACC_D, "INK": INK, "PAPER": PAPER,
        "NIGHT": NIGHT, "DEEP": DEEP, "FG_N": FG_N, "GRAY": GRAY,
    }
    try:
        return eval("f'''" + raw.replace("'''", "\\'\\'\\'") + "'''", {"__builtins__": {}}, env)
    except Exception:
        # Fallback: evaluate line-by-line so one broken expression does not break the whole slide
        out_lines = []
        for line in raw.splitlines():
            try:
                out_lines.append(eval("f'''" + line.replace("'''", "\\'\\'\\'") + "'''", {"__builtins__": {}}, env))
            except Exception as exc:
                out_lines.append(f'<div class="a" style="left:60px;top:60px;color:#ff6b6b;font-size:18px">DSL ERR: {exc}</div>')
        return "\n".join(out_lines)


def render_slides_html(title: str, slides: list[dict], font_base: str = "/static/fonts") -> str:
    d = Deck(title)
    secs: list[str] = []
    for sl in slides:
        theme = sl.get("theme", "night")
        if theme in ("sec-blue", "sec-green"):
            sec = "blue" if theme == "sec-blue" else "green"
            theme = "night" if sec == "blue" else "paper"
        else:
            sec = sl.get("sec", "")
        topic = sl.get("topic", "")
        sub = sl.get("sub")
        body = eval_body(sl.get("body", ""))
        if font_base.startswith("/static"):
            body = body.replace('src="assets/', 'src="/static/assets/')
        fan = bool(sl.get("fan", False))
        no = sl.get("no")
        d.slide(theme, topic, sub, body, fan=fan, no=no)
        secs.append(sec)
    return _deck_to_html(d, secs=secs, font_base=font_base)


def render_raw_code(raw_code: str, font_base: str = "/static/fonts") -> str:
    ns: dict = {
        "Deck": Deck,
        "P": P, "T": T, "C": C, "A": A, "N": N, "GB": GB, "SRC": SRC,
        "IMG": IMG, "HLINE": HLINE, "SVG": SVG, "ARROWS": ARROWS,
        "GLYPH": GLYPH, "LETTER": LETTER, "VDIM": VDIM, "RINGS": RINGS,
        "BARS": BARS, "LINE_CHART": LINE_CHART, "TIMELINE": TIMELINE,
        "TABLE": TABLE, "NOISE": NOISE,
        "ACC": ACC, "ACC_D": ACC_D, "INK": INK, "PAPER": PAPER,
        "NIGHT": NIGHT, "DEEP": DEEP, "FG_N": FG_N, "GRAY": GRAY,
    }
    exec(compile(raw_code, "<raw_code>", "exec"), {"__builtins__": {}}, ns)
    deck = next((v for v in ns.values() if isinstance(v, Deck)), None)
    if deck is None:
        raise ValueError("No Deck instance created in raw_code")
    return _deck_to_html(deck, font_base=font_base)


def check_playwright_available() -> bool:
    return shutil.which("node") is not None and os.path.isfile(os.path.join(SKILL_DIR, "shoot.mjs"))
