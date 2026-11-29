"""
test_new_api.py — CRUD колод, варианты, генерация и безопасная загрузка URL.
Сеть не используется: загрузка мокируется, SSRF-отказы проверяются до сокета.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import re
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

_BACKEND = Path(__file__).parent.parent
sys.path.insert(0, str(_BACKEND))

from app import image_source, variant_engine  # noqa: E402
from app import main as main_module  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("XI_STUDIO_DECKS_FILE", str(tmp_path / "decks.json"))
    monkeypatch.setenv(
        "XI_STUDIO_VARIANTS_INDEX", str(tmp_path / "variants" / "index.json")
    )
    monkeypatch.setattr("app.main.GEN_DIR", str(tmp_path / "gen"))
    monkeypatch.setattr(
        "app.main.GEN_MANIFEST", str(tmp_path / "gen" / "manifest.json")
    )
    return tmp_path


# ── /api/decks ────────────────────────────────────────────────────────────────


def test_deck_crud(isolated):
    created = client.post(
        "/api/decks",
        json={
            "title": "First",
            "slides": [
                {"theme": "night", "topic": "S1", "body": "{P('x','pa',32,140,200)}"}
            ],
        },
    )
    assert created.status_code == 200
    deck = created.json()
    assert set(deck) == {"id", "title", "slides", "settings", "updated_at"}
    assert deck["settings"] == main_module.decks_store.DEFAULT_SETTINGS
    assert deck["id"] and deck["title"] == "First"

    listed = client.get("/api/decks").json()
    assert [d["id"] for d in listed["decks"]] == [deck["id"]]

    updated = client.put(
        f"/api/decks/{deck['id']}", json={"title": "Second", "slides": []}
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["ok"] is True and "updated_at" in body
    assert client.get("/api/decks").json()["decks"][0]["title"] == "Second"

    assert client.delete(f"/api/decks/{deck['id']}").json() == {"ok": True}
    assert client.get("/api/decks").json()["decks"] == []
    assert (
        client.put(
            f"/api/decks/{deck['id']}", json={"title": "x", "slides": []}
        ).status_code
        == 404
    )


def test_deck_settings_round_trip(isolated):
    settings = {
        "accent": "#112233",
        "accent_d": "#445566",
        "ink": "#010203",
        "paper": "#Fefefe",
        "night": "#0d0e0f",
        "deep": "#1a1b1c",
        "fg_n": "#ABCDEF",
    }
    bg = {
        "enabled": True,
        "kind": "stars",
        "intensity": 0.75,
        "seed": 7,
        "color": "accent",
        "opacity": 0.42,
        "cell": 12,
    }
    created = client.post(
        "/api/decks",
        json={
            "title": "Themed",
            "settings": settings,
            "slides": [{"topic": "A", "bg": bg}],
        },
    )
    assert created.status_code == 200, created.text
    deck = created.json()
    assert set(deck) == {"id", "title", "slides", "settings", "updated_at"}
    assert deck["settings"] == settings
    assert deck["slides"][0]["bg"] == bg
    listed = client.get("/api/decks").json()["decks"][0]
    assert listed["settings"] == settings and listed["slides"] == deck["slides"]

    updated_settings = {**settings, "accent": "#AABBCC"}
    updated = client.put(
        f"/api/decks/{deck['id']}",
        json={"title": "Themed 2", "settings": updated_settings, "slides": []},
    )
    assert updated.status_code == 200, updated.text
    listed = client.get("/api/decks").json()["decks"][0]
    assert set(listed) == {"id", "title", "slides", "settings", "updated_at"}
    assert listed["title"] == "Themed 2" and listed["settings"] == updated_settings

    # Палитра не теряется, если в обновлении settings не прислали.
    client.put(f"/api/decks/{deck['id']}", json={"title": "Themed 3", "slides": []})
    listed = client.get("/api/decks").json()["decks"][0]
    assert listed["settings"] == updated_settings


@pytest.mark.parametrize(
    "field", ["accent", "accent_d", "ink", "paper", "night", "deep", "fg_n"]
)
@pytest.mark.parametrize("bad", ["red", "#12345", "#GGGGGG", "#1234567"])
def test_invalid_hex_settings_returns_422(isolated, field, bad):
    settings = main_module.AppearanceSettings().model_dump()
    settings[field] = bad
    preview = client.post(
        "/api/render/preview", json={"title": "x", "slides": [], "settings": settings}
    )
    assert preview.status_code == 422, preview.text
    created = client.post("/api/decks", json={"title": "x", "settings": settings})
    assert created.status_code == 422, created.text
    raw_preview = client.post(
        "/api/render/preview",
        json={"title": "x", "raw_code": "d = Deck('x')", "settings": settings},
    )
    assert raw_preview.status_code == 422, raw_preview.text


def test_invalid_background_effect_returns_422(isolated):
    for bg in ({"kind": "unknown"}, {"intensity": 1.5}, {"color": "blue"}):
        r = client.post(
            "/api/render/preview",
            json={"title": "x", "slides": [{"topic": "A", "bg": bg}]},
        )
        assert r.status_code == 422, (bg, r.text)


def _bgfx_wrapper_opacity(html: str) -> float:
    """Прозрачность SVG-обёртки эффекта; без inline opacity она равна 1."""
    match = re.search(r'<svg[^>]*class="a bge bgfx"[^>]*style="([^"]*)"', html)
    assert match, "bgfx wrapper not found in preview markup"
    found = re.search(r"(?:^|;)opacity:([0-9.]+)", match.group(1))
    return float(found.group(1)) if found else 1.0


def test_preview_background_opacity_lowers_effect_opacity(isolated):
    base_bg = {
        "enabled": True,
        "kind": "stars",
        "intensity": 0.5,
        "seed": 7,
        "color": "accent",
    }

    def preview_html(**extra):
        response = client.post(
            "/api/render/preview",
            json={
                "title": "x",
                "slides": [
                    {"topic": "A", "body": "{P('x')}", "bg": {**base_bg, **extra}}
                ],
            },
        )
        assert response.status_code == 200, response.text
        return response.json()["html"]

    default_html = preview_html()
    dim_html = preview_html(opacity=0.3)
    assert _bgfx_wrapper_opacity(default_html) == 1.0
    assert _bgfx_wrapper_opacity(dim_html) == pytest.approx(0.3)
    assert _bgfx_wrapper_opacity(dim_html) < _bgfx_wrapper_opacity(default_html)


@pytest.mark.parametrize("bad", [-0.1, 1.1])
def test_invalid_background_opacity_returns_422(isolated, bad):
    response = client.post(
        "/api/render/preview",
        json={
            "title": "x",
            "slides": [
                {"topic": "A", "bg": {"enabled": True, "kind": "stars", "opacity": bad}}
            ],
        },
    )
    assert response.status_code == 422, response.text


def test_old_deck_without_settings_loads(isolated):
    path = isolated / "decks.json"
    path.write_text(
        json.dumps(
            {
                "decks": [
                    {
                        "id": "legacy",
                        "title": "Legacy",
                        "slides": [{"topic": "old"}],
                        "updated_at": "2020-01-01T00:00:00+00:00",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    decks = client.get("/api/decks").json()["decks"]
    assert len(decks) == 1
    assert set(decks[0]) == {"id", "title", "slides", "settings", "updated_at"}
    assert decks[0]["settings"] == main_module.decks_store.DEFAULT_SETTINGS

    updated = client.put("/api/decks/legacy", json={"title": "Legacy 2", "slides": []})
    assert updated.status_code == 200, updated.text
    stored = json.loads(path.read_text(encoding="utf-8"))["decks"][0]
    assert stored["settings"] == main_module.decks_store.DEFAULT_SETTINGS


# ── /api/variants ─────────────────────────────────────────────────────────────


def test_variants_missing_index_degrades(isolated):
    r = client.get("/api/variants")
    assert r.status_code == 200
    assert r.json() == {"total": 0, "items": []}
    assert "X-XI-Warning" in r.headers
    assert client.get("/api/variants/does-not-exist").status_code == 404


def test_variants_filter_and_detail(isolated):
    index = isolated / "variants" / "index.json"
    index.parent.mkdir(parents=True, exist_ok=True)
    entries = [
        {
            "id": "v1",
            "theme": "night",
            "archetype": "cover",
            "thumb": "/static/variants/v1.png",
            "title": "Обложка",
            "topic": "старт",
            "sub": "",
            "body": "{T(140,200,'x',84)}",
            "sec": "",
            "fan": False,
        },
        {
            "id": "v2",
            "theme": "paper",
            "archetype": "matrix",
            "thumb": "/static/variants/v2.png",
            "title": "Матрица",
            "topic": "итоги",
            "sub": "сравнение",
            "body": "{TABLE([],[])}",
            "sec": "green",
            "fan": True,
        },
    ]
    index.write_text(json.dumps(entries), encoding="utf-8")

    r = client.get("/api/variants", params={"limit": 1, "offset": 1}).json()
    assert r["total"] == 2 and [x["id"] for x in r["items"]] == ["v2"]
    assert set(r["items"][0]) == {"id", "theme", "archetype", "thumb", "title"}
    assert [
        x["id"]
        for x in client.get("/api/variants", params={"theme": "paper"}).json()["items"]
    ] == ["v2"]
    assert [
        x["id"]
        for x in client.get("/api/variants", params={"q": "обложка"}).json()["items"]
    ] == ["v1"]

    detail = client.get("/api/variants/v2").json()
    assert set(detail) == {"theme", "topic", "sub", "body", "sec", "fan"}
    assert detail == {
        "theme": "paper",
        "topic": "итоги",
        "sub": "сравнение",
        "body": "{TABLE([],[])}",
        "sec": "green",
        "fan": True,
    }


# ── /api/generate ─────────────────────────────────────────────────────────────


def test_generate_seeded_determinism_and_cap(isolated, monkeypatch):
    monkeypatch.setenv("COOL_PREZA_ENGINE", str(isolated / "no-engine"))
    first = client.post("/api/generate", json={"count": 8, "seed": 42}).json()
    second = client.post("/api/generate", json={"count": 8, "seed": 42}).json()
    assert first["count"] == 8 and len(first["items"]) == 8
    assert first == second
    assert "warning" in first  # честный откат на presets
    assert all(
        set(("theme", "topic", "sub", "body", "sec", "fan")) <= set(x)
        for x in first["items"]
    )

    other = client.post("/api/generate", json={"count": 8, "seed": 43}).json()
    assert [x["archetype"] for x in other["items"]] != [
        x["archetype"] for x in first["items"]
    ]

    capped = client.post("/api/generate", json={"count": 5000, "seed": 1}).json()
    assert capped["count"] == variant_engine.MAX_COUNT == 3000
    assert len(capped["items"]) == 3000


def test_variant_ctx_is_generic_and_deterministic():
    ctx = variant_engine._make_ctx({}, 3, 7)
    assert ctx == variant_engine._make_ctx({}, 3, 7)
    assert set(ctx) == {"title", "labels", "metrics", "photo", "seed"}
    assert ctx["title"] == "ВАРИАНТ 04"
    assert all("LineOps" not in str(value) for value in ctx.values())


def test_generate_real_engine_bodies_and_determinism(monkeypatch):
    monkeypatch.delenv("COOL_PREZA_ENGINE", raising=False)
    assert variant_engine.engine_available(), "real layouts.py must be present"
    payload = {"count": 6, "seed": 7}
    response = client.post("/api/generate", json=payload)
    assert response.status_code == 200, response.text
    data = response.json()
    assert "warning" not in data  # движок реально использован
    assert data["count"] == 6 and len(data["items"]) == 6
    # тело должно быть реальной композицией, а не коротким резервным слайдом
    assert all(len(x["body"]) > 400 for x in data["items"])
    assert all("ВАРИАНТ" in x["body"] for x in data["items"])
    assert any(
        "<svg" in x["body"] or '<span class="p' in x["body"] for x in data["items"]
    )
    assert all(x["archetype"] and x["topic"] for x in data["items"])
    assert all(not x["sec"].startswith("sec-") for x in data["items"])
    assert any(x["sec"] for x in data["items"])
    assert data["items"][0]["topic"] == "ВАРИАНТ 01"
    assert all(
        "LineOps" not in x["topic"] and "LineOps" not in x["body"]
        for x in data["items"]
    )
    assert client.post("/api/generate", json=payload).json() == data

    rendered = client.post(
        "/api/render/preview", json={"title": "Generated", "slides": data["items"]}
    )
    assert rendered.status_code == 200, rendered.text
    html = rendered.json()["html"]
    assert "ВАРИАНТ 01" in html and "DSL ERR:" not in html


def test_generate_eval_failure_leaves_clear_body(monkeypatch):
    monkeypatch.delenv("COOL_PREZA_ENGINE", raising=False)

    def boom(*args, **kwargs):
        raise RuntimeError("eval_body is down")

    monkeypatch.setattr(variant_engine, "eval_body", boom)
    items, warning = variant_engine.generate(3, seed=5)
    assert warning is None
    assert len(items) == 3
    assert all("ВАРИАНТ" in x["body"] for x in items)


# ── /api/art/from-url ─────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://example.com/a.png",
        "http://127.0.0.1/a.png",
        "http://localhost/a.png",
        "http://169.254.169.254/latest/meta-data/",
        "https://10.0.0.5/a.png",
        "http://[::1]/a.png",
        "http://192.168.1.1/a.png",
    ],
)
def test_art_from_url_rejects_ssrf(isolated, url):
    r = client.post("/api/art/from-url", json={"url": url, "filter": "stipple"})
    assert r.status_code == 400, (url, r.text)
    assert "SSRF" in r.json()["detail"] or "only http" in r.json()["detail"]


def test_image_source_rejects_non_public_ip_literal():
    with pytest.raises(image_source.ImageSourceError):
        image_source.fetch_image("http://127.0.0.1:8000/x.png")


def test_art_from_url_saved_with_manifest(isolated, monkeypatch):
    im = Image.new("RGB", (32, 32), (90, 120, 210))
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    raw = buf.getvalue()
    fetched = image_source.FetchedImage(
        data=raw,
        content_type="image/png",
        url="https://picsum.photos/id/1/32/32",
        host="picsum.photos",
        source="Picsum Photos",
        license="Images sourced from Unsplash under the Unsplash License.",
        width=32,
        height=32,
    )
    monkeypatch.setattr("app.main.image_source.fetch_image", lambda url: fetched)

    r = client.post(
        "/api/art/from-url",
        json={
            "url": "https://picsum.photos/id/1/32/32",
            "filter": "stipple",
            "params": {"sc": 1, "max_side": 32},
        },
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert set(("path", "snippet", "width", "height", "source", "license")) <= set(data)
    assert data["path"].startswith("assets/gen/")
    assert f"{{IMG('{data['path']}'" in data["snippet"]
    assert "Unsplash" in data["license"]
    assert os.path.isfile(Path(main_module.GEN_DIR) / Path(data["path"]).name)

    manifest = json.loads(Path(main_module.GEN_MANIFEST).read_text(encoding="utf-8"))
    assert manifest[-1]["sha256"] == hashlib.sha256(raw).hexdigest()
    assert manifest[-1]["url"] == fetched.url
    assert manifest[-1]["path"] == data["path"]


# ── единый payload preview / PDF ──────────────────────────────────────────────


def test_preview_and_pdf_share_slide_payload(monkeypatch, tmp_path):
    captured = []

    def fake_render(title, slides, font_base="/static/fonts"):
        captured.append(slides)
        return "<html>ok</html>"

    shoot = tmp_path / "shoot.mjs"
    shoot.write_text("// test stub", encoding="utf-8")
    monkeypatch.setenv("SHOOT_MJS", str(shoot))
    monkeypatch.setattr("app.main.render_slides_html", fake_render)

    def fake_run(args, **kwargs):
        Path(args[-1]).write_bytes(b"%PDF-1.4 test")
        return type("R", (), {"returncode": 0, "stderr": "", "stdout": ""})()

    monkeypatch.setattr("app.main.subprocess.run", fake_run)

    payload = {
        "title": "Deck",
        "slides": [
            {"theme": "night", "topic": "A", "body": ""},
            {"theme": "paper", "topic": "B", "body": ""},
        ],
    }
    assert client.post("/api/render/preview", json=payload).status_code == 200
    pdf = client.post("/api/export/pdf", json=payload)
    assert pdf.status_code == 200, pdf.text
    assert pdf.content.startswith(b"%PDF")
    assert len(captured) == 2 and captured[0] == captured[1]
    assert [s["no"] for s in captured[0]] == ["01", "02"]


def _stub_pdf_export(monkeypatch, tmp_path):
    shoot = tmp_path / "shoot.mjs"
    shoot.write_text("// test stub", encoding="utf-8")
    monkeypatch.setenv("SHOOT_MJS", str(shoot))

    def fake_run(args, **kwargs):
        Path(args[-1]).write_bytes(b"%PDF-1.4 test")
        return type("R", (), {"returncode": 0, "stderr": "", "stdout": ""})()

    monkeypatch.setattr("app.main.subprocess.run", fake_run)


def test_preview_pdf_forward_settings_parity(monkeypatch, tmp_path):
    calls: list[tuple[str, Any, Any]] = []

    def fake_slides(title, slides, font_base="/static/fonts", settings=None):
        calls.append(("slides", settings, [dict(s) for s in slides]))
        return "<html>ok</html>"

    def fake_raw(raw_code, font_base="/static/fonts", settings=None):
        calls.append(("raw", settings, raw_code))
        return "<html>ok</html>"

    monkeypatch.setattr("app.main.render_slides_html", fake_slides)
    monkeypatch.setattr("app.main.render_raw_code", fake_raw)
    _stub_pdf_export(monkeypatch, tmp_path)

    settings = {
        "accent": "#AABBCC",
        "accent_d": "#102030",
        "ink": "#010203",
        "paper": "#FEFEFE",
        "night": "#0A0B0C",
        "deep": "#1A1B1C",
        "fg_n": "#DDEEFF",
    }
    bg = {
        "enabled": True,
        "kind": "noise",
        "intensity": 0.3,
        "seed": 11,
        "color": "fg",
        "opacity": 0.6,
        "cell": 12,
    }
    payload = {
        "title": "Deck",
        "settings": settings,
        "slides": [{"topic": "A", "bg": bg}, {"topic": "B", "no": "99"}],
    }
    assert client.post("/api/render/preview", json=payload).status_code == 200
    pdf = client.post("/api/export/pdf", json=payload)
    assert pdf.status_code == 200, pdf.text
    assert pdf.content.startswith(b"%PDF")

    slide_calls = [c for c in calls if c[0] == "slides"]
    assert len(slide_calls) == 2
    assert slide_calls[0][1] == settings == slide_calls[1][1]
    assert slide_calls[0][2] == slide_calls[1][2]
    assert slide_calls[0][2][0]["bg"] == bg

    raw_payload = {"raw_code": "d = Deck('x')", "settings": settings}
    assert client.post("/api/render/preview", json=raw_payload).status_code == 200
    assert client.post("/api/export/pdf", json=raw_payload).status_code == 200
    raw_calls = [c for c in calls if c[0] == "raw"]
    assert len(raw_calls) == 2
    assert raw_calls[0][1] == settings == raw_calls[1][1]
    assert raw_calls[0][2] == raw_calls[1][2] == raw_payload["raw_code"]


def test_no_settings_kwarg_when_settings_absent(monkeypatch):
    """Старые мок-рендеры без параметра settings продолжают работать."""

    def fake_render(title, slides, font_base="/static/fonts"):
        return "<html>ok</html>"

    def fake_raw(raw_code, font_base="/static/fonts"):
        return "<html>ok</html>"

    monkeypatch.setattr("app.main.render_slides_html", fake_render)
    monkeypatch.setattr("app.main.render_raw_code", fake_raw)
    assert (
        client.post(
            "/api/render/preview", json={"title": "x", "slides": []}
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/render/preview", json={"raw_code": "d = Deck('x')"}
        ).status_code
        == 200
    )
