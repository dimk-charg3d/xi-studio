import io
from PIL import Image
from fastapi.testclient import TestClient

from app.art_engine import process_image
from app.main import app

client = TestClient(app)


def _sample_png() -> bytes:
    im = Image.new("RGB", (64, 64), (30, 80, 220))
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


def test_all_filters():
    raw = _sample_png()
    for flt in ("stipple", "two_tone_stipple", "ascii_art", "grain", "bayer_dither", "halftone", "edge_blueprint"):
        out, w, h = process_image(raw, {"filter": flt, "max_side": 64, "cols": 16})
        assert out.startswith(b"\x89PNG"), flt
        assert w > 0 and h > 0


def test_api_health_and_presets():
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"
    p = client.get("/api/presets")
    assert p.status_code == 200
    assert len(p.json()["archetypes"]) >= 3


def test_render_preview_and_art_endpoint():
    r = client.post("/api/render/preview", json={
        "title": "Test",
        "slides": [{"theme": "night", "topic": "тест", "body": "{P('ok', 'pa', 32, 140, 200)}"}],
    })
    assert r.status_code == 200
    assert "ok" in r.json()["html"]

    raw = _sample_png()
    r2 = client.post("/api/art/process", files={"file": ("t.png", raw, "image/png")}, data={"filter": "bayer_dither", "max_side": "64"})
    assert r2.status_code == 200
    assert r2.json()["data_uri"].startswith("data:image/png;base64,")

    r3 = client.post("/api/art/batch", files={"file": ("t.png", raw, "image/png")}, data={"max_side": "64"})
    assert r3.status_code == 200
    items = r3.json()["items"]
    assert len(items) == 7
    assert all(it["data_uri"].startswith("data:image/png;base64,") for it in items)
