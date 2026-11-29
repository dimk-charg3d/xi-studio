"""
test_api.py — тесты FastAPI-бэкенда XI Studio (TestClient, без запуска uvicorn).
"""

from __future__ import annotations

import base64
import io
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Добавляем backend/ в путь, чтобы импорт app.main работал из любого CWD
_BACKEND = Path(__file__).parent.parent
sys.path.insert(0, str(_BACKEND))

from app.main import app  # noqa: E402

client = TestClient(app, raise_server_exceptions=False)


# ─── /api/health ─────────────────────────────────────────────────────────────


def test_health_ok():
    r = client.get("/api/health")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert "art_engine" in data
    assert "playwright" in data


# ─── /api/presets ────────────────────────────────────────────────────────────


def test_presets_structure():
    r = client.get("/api/presets")
    assert r.status_code == 200
    data = r.json()
    assert "snippets" in data
    assert "archetypes" in data
    assert len(data["snippets"]) >= 10
    assert len(data["archetypes"]) >= 8


def test_presets_snippets_have_required_keys():
    r = client.get("/api/presets")
    for sn in r.json()["snippets"]:
        assert "id" in sn
        assert "label" in sn
        assert "code" in sn


def test_presets_archetypes_have_required_keys():
    r = client.get("/api/presets")
    for arch in r.json()["archetypes"]:
        assert "id" in arch
        assert "label" in arch
        assert "code" in arch


# ─── /api/render/preview ─────────────────────────────────────────────────────


def test_render_preview_structured():
    payload = {
        "title": "Test Deck",
        "slides": [
            {
                "theme": "night",
                "topic": "Слайд 1",
                "sub": "box",
                "body": "",
                "fan": False,
            },
            {"theme": "paper", "topic": "Слайд 2", "sub": "", "body": "", "fan": True},
        ],
    }
    r = client.post("/api/render/preview", json=payload)
    assert r.status_code == 200
    html = r.text
    assert "<!doctype html" in html.lower()
    assert "Слайд 1" in html
    assert "Слайд 2" in html
    assert "font-family:M" in html or "font-family: M" in html


def test_render_preview_raw_code():
    code = (
        "D = Deck('RawTest')\n"
        "D.slide('deep', 'Raw Slide', 'subtitle', 'body content', fan=True)\n"
    )
    r = client.post("/api/render/preview", json={"raw_code": code})
    assert r.status_code == 200
    html = r.text
    assert "Raw Slide" in html
    assert "body content" in html


def test_render_preview_empty_body():
    r = client.post("/api/render/preview", json={"slides": []})
    assert r.status_code == 200
    html = r.text
    assert "<!doctype html" in html.lower()


def test_render_preview_bad_code():
    r = client.post(
        "/api/render/preview", json={"raw_code": 'raise ValueError("boom")'}
    )
    # Должны вернуть 422 с описанием ошибки
    assert r.status_code == 422


def test_render_preview_no_input():
    r = client.post("/api/render/preview", json={"title": "empty"})
    assert r.status_code == 422


def test_render_preview_themes():
    for theme in ("night", "paper", "tint", "deep"):
        r = client.post(
            "/api/render/preview",
            json={
                "slides": [
                    {"theme": theme, "topic": f"T {theme}", "sub": "", "body": ""}
                ]
            },
        )
        assert r.status_code == 200, f"theme={theme} failed"
        assert theme in r.text


def test_render_preview_has_rulers():
    r = client.post(
        "/api/render/preview",
        json={"slides": [{"theme": "night", "topic": "X", "sub": "", "body": ""}]},
    )
    assert r.status_code == 200
    # Линейки присутствуют: класс rl
    assert 'class="rl"' in r.json()["html"]


def test_render_preview_fan():
    r = client.post(
        "/api/render/preview",
        json={
            "slides": [
                {"theme": "night", "topic": "Fan", "sub": "", "body": "", "fan": True}
            ]
        },
    )
    assert r.status_code == 200
    # FAN генерирует линии под углом 15/30/45/60
    assert "15°" in r.text or 'opacity=".16"' in r.text


# ─── /api/art/process ────────────────────────────────────────────────────────


def _make_png_bytes() -> bytes:
    """Минимальный 10×10 PNG для тестов."""
    try:
        from PIL import Image
    except ImportError:
        pytest.skip("Pillow не установлен")
    img = Image.new("RGB", (10, 10), color=(128, 64, 32))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_art_process_no_art_engine():
    """Если art_engine не загружен — должны получить 503."""
    from app import main as _m

    if _m._ART_OK:
        pytest.skip("art_engine загружен — 503 не ожидается")
    png = _make_png_bytes()
    r = client.post(
        "/api/art/process",
        files={"file": ("test.png", png, "image/png")},
        data={"filter_name": "stipple", "params_json": "{}"},
    )
    assert r.status_code == 503


def test_art_process_with_art_engine():
    """Если art_engine загружен — должны получить PNG base64 и сниппет."""
    from app import main as _m

    if not _m._ART_OK:
        pytest.skip("art_engine не загружен")
    png = _make_png_bytes()
    r = client.post(
        "/api/art/process",
        files={"file": ("photo.png", png, "image/png")},
        data={"filter_name": "stipple", "params_json": '{"sc": 2}'},
    )
    assert r.status_code == 200
    data = r.json()
    assert "png_base64" in data
    assert "snippet" in data
    assert data["mime"] == "image/png"
    # Проверяем, что base64 валиден
    decoded = base64.b64decode(data["png_base64"])
    assert decoded[:4] == b"\x89PNG"


# ─── /api/export/pdf — интеграционный (пропускаем без Node) ──────────────────


def test_export_pdf_no_node(monkeypatch):
    """Без Node/Playwright должны получить 500 / RuntimeError."""
    import subprocess as _sp

    orig_run = _sp.run

    def _fail(*a, **kw):
        result = type(
            "R", (), {"returncode": 1, "stderr": "node not found", "stdout": ""}
        )()
        return result

    monkeypatch.setattr(_sp, "run", _fail)

    r = client.post(
        "/api/export/pdf",
        json={"slides": [{"theme": "night", "topic": "Test", "sub": "", "body": ""}]},
    )
    # Ожидаем ошибку (500 или 422/503)
    assert r.status_code >= 400


# ─── appearance: настройки и фоновый слой через API ────────────────────────────


def test_render_preview_default_markers_unchanged():
    r = client.post(
        "/api/render/preview",
        json={
            "slides": [
                {"theme": "night", "topic": "X", "sub": "", "body": "", "fan": True}
            ]
        },
    )
    assert r.status_code == 200, r.text
    html = r.json()["html"]
    assert "font-family:M" in html
    assert 'class="rl"' in html
    assert 'class="bge"' not in html
    assert "#8B9CFF" in html and "#07080D" in html  # токены check.py на месте


def test_render_preview_applies_appearance_settings():
    r = client.post(
        "/api/render/preview",
        json={
            "slides": [{"theme": "night", "topic": "X", "sub": "", "body": ""}],
            "settings": {"accent": "#123456"},
        },
    )
    assert r.status_code == 200, r.text
    html = r.json()["html"]
    assert "#123456" in html
    assert '[fill="#8B9CFF"]{fill:#123456}' in html
    assert "#8B9CFF" in html  # append-only: исходный токен остался


def test_render_preview_raw_code_background_helper_available():
    code = (
        "D = Deck('Raw')\nD.slide('night', 'Raw', '', A('ok') + background('none'))\n"
    )
    r = client.post("/api/render/preview", json={"raw_code": code})
    assert r.status_code == 200, r.text
    html = r.json()["html"]
    assert "DSL ERR:" not in html
    assert "ok" in html
