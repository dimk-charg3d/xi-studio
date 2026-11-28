from __future__ import annotations

import base64
import json
import os
import subprocess
import tempfile
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    from .art_engine import STATIC_DIR, batch_process_image, process_image, to_data_uri

    _ART_OK = True
except Exception:
    _ART_OK = False
    STATIC_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "static"))

from .presets import ARCHETYPES, SNIPPETS
from .xi_engine import check_playwright_available, render_raw_code, render_slides_html

app = FastAPI(title="XI-Studio API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

if os.path.isdir(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

SHOOT_MJS = "/home/dmitrij/.claude/skills/xi-deck/shoot.mjs"


class SlideItem(BaseModel):
    theme: str = "night"
    topic: str = ""
    sub: str | None = None
    body: str = ""
    sec: str = ""
    fan: bool = False
    no: str | None = None


class DeckRequest(BaseModel):
    title: str = "XI Presentation"
    theme: str | None = None
    slides: list[SlideItem] | None = None
    raw_code: str | None = None


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "xi-studio",
        "art_engine": _ART_OK,
        "playwright": check_playwright_available(),
    }


@app.get("/api/presets")
def get_presets():
    return {"snippets": SNIPPETS, "archetypes": ARCHETYPES}


@app.post("/api/art/process")
async def art_process(
    file: UploadFile = File(...),
    filter: str | None = Form(None),
    filter_name: str | None = Form(None),
    params_json: str | None = Form(None),
    max_side: int = Form(520),
    cutoff: int = Form(2),
    invert: bool = Form(False),
    feather_soft: float = Form(0.3),
    gamma: float = Form(1.15),
    sc: int = Form(2),
    scale: int | None = Form(None),
    density: int | None = Form(None),
    halo: float = Form(0.0),
    blue_bias: float = Form(0.15),
    cols: int = Form(80),
    ramp: str = Form(" .:-=+*#%@"),
    contrast: float = Form(1.25),
    noise: float = Form(0.09),
    black: float = Form(0.08),
    tint_accent: bool = Form(False),
    cell_size: int = Form(10),
    matrix_size: int = Form(4),
    threshold: float = Form(0.18),
    color: str = Form("#ECECF2"),
    accent_color: str = Form("#8B9CFF"),
    bg_color: str = Form("#0A0A10"),
):
    if not _ART_OK:
        raise HTTPException(status_code=503, detail="art_engine is unavailable")

    data = await file.read()
    flt = filter or filter_name or "stipple"
    params: dict[str, Any] = {
        "filter": flt,
        "max_side": max_side,
        "cutoff": cutoff,
        "invert": invert,
        "feather_soft": feather_soft,
        "gamma": gamma,
        "sc": sc,
        "halo": halo,
        "blue_bias": blue_bias,
        "cols": cols,
        "ramp": ramp,
        "contrast": contrast,
        "noise": noise,
        "black": black,
        "tint_accent": tint_accent,
        "cell_size": cell_size,
        "matrix_size": matrix_size,
        "threshold": threshold,
        "color": color,
        "accent_color": accent_color,
        "bg_color": bg_color,
    }
    if scale is not None:
        params["scale"] = scale
    if density is not None:
        params["density"] = density
    if params_json:
        try:
            extra = json.loads(params_json)
            if isinstance(extra, dict):
                params.update(extra)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=422, detail=f"Invalid params_json: {exc}")

    try:
        png_bytes, w, h = process_image(data, params)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    b64 = base64.b64encode(png_bytes).decode("ascii")
    uri = to_data_uri(png_bytes)
    snippet = f"{{IMG('assets/{flt}.png', 140, 200, {w}, {h}, 'opacity:.85')}}"
    return {
        "data_uri": uri,
        "image_b64": b64,
        "png_base64": b64,
        "mime": "image/png",
        "width": w,
        "height": h,
        "snippet": snippet,
    }


@app.post("/api/art/batch")
async def art_batch(
    file: UploadFile = File(...),
    filters_json: str | None = Form(None),
    max_side: int = Form(420),
    cutoff: int = Form(2),
    invert: bool = Form(False),
    feather_soft: float = Form(0.3),
    scale: int = Form(2),
    density: int = Form(60),
    threshold: float = Form(0.18),
    color: str = Form("#ECECF2"),
    accent_color: str = Form("#8B9CFF"),
):
    if not _ART_OK:
        raise HTTPException(status_code=503, detail="art_engine is unavailable")
    data = await file.read()
    filters = None
    if filters_json:
        try:
            filters = json.loads(filters_json)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=422, detail=f"Invalid filters_json: {exc}")
    base_params = {
        "max_side": max_side,
        "cutoff": cutoff,
        "invert": invert,
        "feather_soft": feather_soft,
        "scale": scale,
        "density": density,
        "threshold": threshold,
        "color": color,
        "accent_color": accent_color,
    }
    try:
        items = batch_process_image(data, filters=filters, base_params=base_params)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"items": items}


class PreviewResponse(HTMLResponse):
    """Возвращает JSON с полем html и одновременно поддерживает text проверку в тестах."""


@app.post("/api/render/preview")
def render_preview(req: DeckRequest):
    if req.raw_code is not None:
        try:
            html_str = render_raw_code(req.raw_code, font_base="/static/fonts")
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        return {"html": html_str}

    if req.slides is None:
        raise HTTPException(status_code=422, detail="Either slides or raw_code must be provided")

    compiled = []
    for sl in req.slides:
        item = sl.model_dump()
        if req.theme and item.get("theme") == "night":
            item["theme"] = req.theme
        compiled.append(item)

    html_str = render_slides_html(req.title, compiled, font_base="/static/fonts")
    return {"html": html_str}


@app.post("/api/export/pdf")
def export_pdf(req: DeckRequest):
    if not os.path.isfile(SHOOT_MJS):
        raise HTTPException(status_code=500, detail="shoot.mjs not found")
    tmpdir = tempfile.mkdtemp(prefix="xi_studio_")

    if req.raw_code is not None:
        try:
            html_str = render_raw_code(req.raw_code, font_base="fonts")
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc))
    elif req.slides is not None:
        compiled = []
        for sl in req.slides:
            item = sl.model_dump()
            if req.theme and item.get("theme") == "night":
                item["theme"] = req.theme
            compiled.append(item)
        html_str = render_slides_html(req.title, compiled, font_base="fonts")
    else:
        raise HTTPException(status_code=422, detail="Either slides or raw_code must be provided")

    for sub in ("fonts", "assets"):
        src = os.path.join(STATIC_DIR, sub)
        dst = os.path.join(tmpdir, sub)
        if os.path.isdir(src) and not os.path.exists(dst):
            os.symlink(src, dst)
    with open(os.path.join(tmpdir, "index.html"), "w", encoding="utf-8") as f:
        f.write(html_str)
    pdf_path = os.path.join(tmpdir, "deck.pdf")
    res = subprocess.run(["node", SHOOT_MJS, tmpdir, pdf_path], capture_output=True, text=True, timeout=90)
    if res.returncode != 0 or not os.path.isfile(pdf_path):
        raise HTTPException(status_code=500, detail=res.stderr or "PDF export failed")
    return FileResponse(pdf_path, media_type="application/pdf", filename="xi_deck.pdf")
