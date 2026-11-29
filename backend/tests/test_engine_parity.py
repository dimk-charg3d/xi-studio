"""
test_engine_parity.py — проверки полного паритета редактора с cool-preza.

Покрывает: все хелперы в eval-пространствах, 34 архетипа CATALOG, пять
секционных классов в EXTRA_CSS и честный откат на старый xi-deck.
"""

from __future__ import annotations

import base64
import io
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

_BACKEND = Path(__file__).parent.parent
sys.path.insert(0, str(_BACKEND))

from app import art_engine, main, presets, xi_engine  # noqa: E402

client = TestClient(main.app, raise_server_exceptions=False)

REQUIRED_HELPERS = (
    "Deck",
    "P",
    "T",
    "C",
    "A",
    "N",
    "GB",
    "SRC",
    "IMG",
    "HLINE",
    "SVG",
    "ARROWS",
    "GLYPH",
    "LETTER",
    "FAN",
    "VDIM",
    "RINGS",
    "BARS",
    "LINE_CHART",
    "TIMELINE",
    "TABLE",
    "NOISE",
    "BRACKETS",
    "STRUCK",
    "BOX",
    "HEATMAP",
    "QR",
    "growth_chart",
    "feather",
    "RADIO",
    "RADAR",
    "matrix",
    "journal",
    "rulers",
    "fg_of",
    "background",
)

SECTION_COLORS = {
    "sec-blue": ("#0F1440", "#F1F2F9"),
    "sec-green": ("#09211A", "#F0F5F1"),
    "sec-navy": ("#0B1033", "#F1F2F9"),
    "sec-mint": ("#09211A", "#F2FAF5"),
    "sec-forest": ("#08201A", "#F2FAF5"),
}


def test_eval_namespace_has_all_engine_helpers():
    ns = xi_engine.eval_namespace()
    missing = [name for name in REQUIRED_HELPERS if name not in ns]
    assert not missing, f"missing helpers in eval namespace: {missing}"
    assert ns["NOISE"] is xi_engine.NOISE
    # exec(raw_code) использует то же пространство имён
    for name in REQUIRED_HELPERS:
        assert hasattr(xi_engine, name), name
    assert callable(ns["Deck"])


def test_all_snippets_render_without_dsl_errors():
    ids = {sn["id"] for sn in presets.SNIPPETS}
    assert {
        "P_accent",
        "T_head",
        "C_center",
        "BRACKETS",
        "STRUCK",
        "BOX",
        "HEATMAP",
        "QR",
        "growth_chart",
        "feather",
        "VDIM",
        "RINGS",
        "FAN",
        "TIMELINE",
    } <= ids
    for sn in presets.SNIPPETS:
        if sn["id"] == "QR" and not shutil.which("qrencode"):
            continue
        html = xi_engine.eval_body(sn["code"])
        assert "DSL ERR:" not in html, (sn["id"], html[:300])


def test_archetypes_from_catalog_when_engine_available():
    layouts = xi_engine.LAYOUTS
    if layouts is None:
        pytest.skip("cool-preza layouts.py unavailable")
    assert len(layouts.CATALOG) >= 34
    # concept-архетипы могут быть сверх каталога, но ни один каталожный
    # архетип не должен отсутствовать в пресетах
    catalog_ids = {a.key for a in layouts.CATALOG}
    preset_ids = {a["id"] for a in presets.ARCHETYPES}
    assert catalog_ids <= preset_ids, catalog_ids - preset_ids
    required = {
        "id",
        "label",
        "title",
        "theme",
        "topic",
        "sub",
        "sec",
        "fan",
        "body",
        "code",
    }
    for arch in presets.ARCHETYPES:
        assert required <= set(arch), arch["id"]
        assert arch["code"] == arch["body"] and "{" in arch["body"]
        html = xi_engine.eval_body(arch["body"])
        assert "DSL ERR:" not in html, (arch["id"], html[:300])


def test_extra_css_has_all_five_section_classes():
    css = xi_engine.EXTRA_CSS
    for cls, colors in SECTION_COLORS.items():
        assert cls in css, cls
        for color in colors:
            assert color in css, (cls, color)
    # все пять классов должны реально попадать в разметку
    slides = [
        {"theme": "night", "sec": "blue", "topic": "a"},
        {"theme": "paper", "sec": "green", "topic": "b"},
        {"theme": "night", "sec": "navy", "topic": "c"},
        {"theme": "paper", "sec": "mint", "topic": "d"},
        {"theme": "deep", "sec": "forest", "topic": "e"},
    ]
    html = xi_engine.render_slides_html("sections", slides)
    for cls in SECTION_COLORS:
        assert cls in html, cls


def test_old_engine_fallback_still_works():
    """Отдельный процесс: env меняет выбор движка на импорте."""
    env = dict(os.environ)
    env["COOL_PREZA_ENGINE"] = str(_BACKEND / "no-such-engine")
    script = (
        "import json\n"
        "from app import xi_engine, presets\n"
        "h = xi_engine.eval_body(presets.SNIPPETS[-1]['code'])\n"
        "print(json.dumps({\n"
        "  'fallback': xi_engine.USING_FALLBACK,\n"
        "  'snippets': len(presets.SNIPPETS),\n"
        "  'archetypes': len(presets.ARCHETYPES),\n"
        "  'engine_dir': xi_engine.ENGINE_DIR,\n"
        "  'noise_ok': h.startswith('<svg') and 'DSL ERR:' not in h,\n"
        "}))\n"
    )
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(_BACKEND),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr
    assert "falling back to xi-deck" in result.stderr, result.stderr
    data = json.loads(result.stdout)
    assert data["fallback"] is True
    # прессеты на старом движке строятся из reduced-набора (доп. концепты
    # могут добавляться поверх базовых восьми)
    assert data["snippets"] == 15 and data["archetypes"] >= 8
    assert data["noise_ok"] is True
    assert data["engine_dir"].endswith("xi-deck")


def test_variants_q_haystack_includes_theme(tmp_path, monkeypatch):
    index = tmp_path / "variants.json"
    index.write_text(
        json.dumps(
            [
                {
                    "id": "v1",
                    "theme": "paper",
                    "archetype": "cover",
                    "thumb": "t.png",
                    "title": "Обложка",
                    "topic": "старт",
                    "sub": "",
                    "body": "",
                    "sec": "",
                    "fan": False,
                }
            ]
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("XI_STUDIO_VARIANTS_INDEX", str(index))
    r = client.get("/api/variants", params={"q": "paper"})
    assert r.status_code == 200
    assert [x["id"] for x in r.json()["items"]] == ["v1"]
    # 'paper' есть только в theme: title/topic/id не должны давать попадание
    assert (
        client.get("/api/variants", params={"q": "missing-theme"}).json()["total"] == 0
    )


def test_font_and_shoot_defaults_and_env_override():
    assert os.path.isfile(art_engine.MONO_FONT)
    assert "cool-preza" in art_engine.MONO_FONT
    assert os.path.isfile(main.SHOOT_MJS)
    assert "cool-preza" in main.SHOOT_MJS

    env = dict(os.environ)
    env["COOL_PREZA_FONT"] = "/home/dmitrij/.claude/skills/xi-deck/fonts"
    env["SHOOT_MJS"] = str(_BACKEND / "custom-shoot.mjs")
    script = (
        "import json\n"
        "from app import art_engine, main\n"
        "print(json.dumps({'font': art_engine.MONO_FONT, 'shoot': main.SHOOT_MJS}))\n"
    )
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(_BACKEND),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr
    data = json.loads(result.stdout)
    assert data["font"].endswith("xi-deck/fonts/JetBrainsMono[wght].ttf")
    assert data["shoot"] == str(_BACKEND / "custom-shoot.mjs")


# ── PDF: окружение subprocess ──────────────────────────────────────────────────


def _pdf_stub(monkeypatch, tmp_path):
    shoot = tmp_path / "shoot.mjs"
    shoot.write_text("// test stub", encoding="utf-8")
    monkeypatch.setenv("SHOOT_MJS", str(shoot))
    return {"slides": [{"theme": "night", "topic": "T", "body": ""}]}


def _capture_pdf_env(monkeypatch):
    captured = {}

    def fake_run(args, **kwargs):
        captured["env"] = kwargs.get("env")
        Path(args[-1]).write_bytes(b"%PDF-1.4 test")
        return type("R", (), {"returncode": 0, "stderr": "", "stdout": ""})()

    monkeypatch.setattr("app.main.subprocess.run", fake_run)
    return captured


def test_pdf_env_includes_playwright_and_chromium(monkeypatch, tmp_path):
    payload = _pdf_stub(monkeypatch, tmp_path)
    monkeypatch.setenv("PLAYWRIGHT_MJS", "/opt/pw/index.mjs")
    monkeypatch.setenv("CHROMIUM", "/opt/chrome")
    captured = _capture_pdf_env(monkeypatch)

    r = client.post("/api/export/pdf", json=payload)
    assert r.status_code == 200, r.text
    env = captured["env"]
    assert env is not None
    assert env["PLAYWRIGHT_MJS"] == "/opt/pw/index.mjs"
    assert env["CHROMIUM"] == "/opt/chrome"


def test_pdf_env_discovers_playwright_without_env(monkeypatch, tmp_path):
    payload = _pdf_stub(monkeypatch, tmp_path)
    monkeypatch.delenv("PLAYWRIGHT_MJS", raising=False)
    monkeypatch.delenv("CHROMIUM", raising=False)
    home = tmp_path / "home"
    candidate = (
        home / "Projects" / "any-repo" / "node_modules" / "playwright" / "index.mjs"
    )
    candidate.parent.mkdir(parents=True)
    candidate.write_text("// stub", encoding="utf-8")
    monkeypatch.setenv("HOME", str(home))
    captured = _capture_pdf_env(monkeypatch)

    r = client.post("/api/export/pdf", json=payload)
    assert r.status_code == 200, r.text
    env = captured["env"]
    assert env["PLAYWRIGHT_MJS"] == str(candidate)
    assert "CHROMIUM" not in env


# ── art: реально сохранённые PNG и путь в сниппете ─────────────────────────────


def _sample_png():
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (12, 12), (90, 120, 200)).save(buf, format="PNG")
    return buf.getvalue()


def test_art_process_saves_png_and_snippet_points_to_it(tmp_path, monkeypatch):
    monkeypatch.setattr(art_engine, "GEN_DIR", str(tmp_path))
    raw = _sample_png()

    def post():
        return client.post(
            "/api/art/process",
            files={"file": ("t.png", raw, "image/png")},
            data={"filter": "stipple", "params_json": '{"sc": 1}'},
        )

    r = post()
    assert r.status_code == 200, r.text
    data = r.json()
    rel = data["path"]
    assert rel.startswith("assets/gen/")
    assert Path(rel).name.startswith("stipple-") and Path(rel).suffix == ".png"
    saved = tmp_path / Path(rel).name
    assert saved.is_file()
    assert saved.read_bytes() == base64.b64decode(data["png_base64"])
    assert f"{{IMG('{rel}'" in data["snippet"]
    assert data["data_uri"].startswith("data:image/png;base64,")
    # детерминированность: те же входные байты и параметры → то же имя
    assert post().json()["path"] == rel


def test_art_batch_saves_pngs_and_snippets(tmp_path, monkeypatch):
    monkeypatch.setattr(art_engine, "GEN_DIR", str(tmp_path))
    raw = _sample_png()
    r = client.post(
        "/api/art/batch",
        files={"file": ("t.png", raw, "image/png")},
        data={"max_side": "12"},
    )
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert len(items) == 7
    for item in items:
        rel = item["path"]
        assert rel.startswith("assets/gen/"), item
        assert f"{{IMG('{rel}'" in item["snippet"], item
        saved = tmp_path / Path(rel).name
        assert saved.is_file(), rel
        assert saved.read_bytes() == base64.b64decode(item["image_b64"])
        assert item["data_uri"].startswith("data:image/png;base64,")


# ── appearance: палитра и фоновые эффекты ─────────────────────────────────────


ORIGINAL_TOKENS = (
    "#8B9CFF",
    "#4B55D6",
    "#07080D",
    "#F4F5F1",
    "#15183D",
    "#0A0A10",
    "#ECECF2",
)


def test_settings_css_is_append_only_and_validates_colors():
    assert xi_engine.settings_css(None) == ""
    assert xi_engine.settings_css({}) == ""
    css = xi_engine.settings_css(
        {
            "accent": "#112233",
            "paper": "#aAbBcC",  # регистр допустим
            "ink": "not-a-hex",
            "night": "#12345",  # слишком короткий
            "deep": 123456,
            "unknown": "#445566",
        }
    )
    assert "#112233" in css and "#aAbBcC" in css
    assert "not-a-hex" not in css and "#12345}" not in css
    assert "#445566" not in css  # неизвестный ключ проигнорирован
    # селекторы SVG ссылаются на исходные токены — они не удаляются
    for token in ('[fill="#8B9CFF"]', '[stroke="#8B9CFF"]', '[fill="#ECECF2"]'):
        assert token in css, token
    # !important_only для инлайновых стилей
    for line in css.splitlines():
        if "!important" in line:
            assert "[style*=" in line, line


def test_settings_css_overrides_all_selectors_and_render_keeps_originals():
    settings = {
        "accent": "#112233",
        "accent_d": "#445566",
        "ink": "#778899",
        "paper": "#AABBCC",
        "night": "#DDEEFF",
        "deep": "#101010",
        "fg_n": "#202020",
    }
    css = xi_engine.settings_css(settings)
    for value in settings.values():
        assert value in css, value
    for selector in (
        ".night",
        ".paper",
        ".tint",
        ".deep",
        ".pa",
        ".ac",
        ".num",
        '[fill="#8B9CFF"]',
        '[stroke="#8B9CFF"]',
        '[fill="#ECECF2"]',
        '[stroke="#0A0A10"]',
    ):
        assert selector in css, selector
    # Фоны секций задаются эталонным EXTRA_CSS и НЕ должны перезаписываться
    # пользовательской палитрой: синий/зелёный остаются как в оригинале.
    # Запрещены только переопределения ФОНА секций; шапка (.ttl) может краситься.
    assert ".sec-blue{background" not in css and ".sec-green{background" not in css
    assert "#0F1440" in xi_engine.EXTRA_CSS
    assert "#09211A" in xi_engine.EXTRA_CSS

    html = xi_engine.render_slides_html(
        "appearance",
        [{"theme": "night", "sec": "blue", "topic": "T", "body": ""}],
        settings=settings,
    )
    assert "#0F1440" in html  # фон sec-blue пережил settings_css

    for value in settings.values():
        assert value in html, value
    for token in ORIGINAL_TOKENS:
        assert token in html, token  # check.py требует исходные hex


def test_default_html_unchanged_without_settings_or_background():
    slides = [
        {"theme": "night", "topic": "A", "body": "", "fan": True},
        {"theme": "paper", "topic": "B", "body": ""},
    ]
    plain = xi_engine.render_slides_html("default", slides)
    explicit = xi_engine.render_slides_html("default", slides, settings=None)
    assert plain == explicit
    assert "font-family:M" in plain
    assert 'class="rl"' in plain
    assert "15°" in plain or 'opacity=".16"' in plain  # FAN
    assert 'class="bge"' not in plain
    # тот же результат через _deck_to_html без новых kwarg
    d = xi_engine.Deck("default")
    for theme, topic in (("night", "A"), ("paper", "B")):
        d.slide(theme, topic, "", "", fan=(topic == "A"))
    assert xi_engine._deck_to_html(d) == plain


def test_background_effect_injected_before_rulers(monkeypatch):
    calls = []

    def fake_background(*args, **kwargs):
        calls.append(kwargs)
        return '<svg class="effect"><circle r="1"/></svg>'

    monkeypatch.setattr(xi_engine.XI, "background", fake_background, raising=False)
    base = {
        "theme": "night",
        "topic": "A",
        "body": "{P('x')}",
        "fan": True,
    }
    off = xi_engine.render_slides_html(
        "effects", [dict(base, bg={"enabled": False, "kind": "stars", "seed": 1})]
    )
    on = xi_engine.render_slides_html(
        "effects",
        [
            dict(
                base,
                bg={
                    "enabled": True,
                    "kind": "stars",
                    "seed": 1,
                    "intensity": 0.5,
                    "color": "accent",
                },
            )
        ],
    )
    assert off != on
    assert 'class="bge"' not in off
    assert 'class="bge"' in on
    assert on.index('class="bge"') < on.index('class="rl"') < on.index('class="a"')
    assert calls and calls[0]["kind"] == "stars"
    assert calls[0]["theme"] == "night"
    assert "enabled" not in calls[0]  # модельное поле не уходит в движок
    assert "DSL ERR:" not in on


def test_raw_code_has_background_helper_and_settings():
    code = (
        "D = Deck('Raw')\nD.slide('night', 'Raw', '', A('ok') + background('none'))\n"
    )
    html = xi_engine.render_raw_code(code, settings={"accent": "#334455"})
    assert "#334455" in html
    assert "DSL ERR:" not in html
    assert "ok" in html
