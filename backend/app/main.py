from __future__ import annotations

import base64
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask

try:
    from .art_engine import (
        STATIC_DIR,
        batch_process_image,
        process_image,
        save_generated_png,
        to_data_uri,
    )

    _ART_OK = True
except Exception:
    _ART_OK = False
    STATIC_DIR = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "static")
    )

from . import decks_store, image_source, variant_engine
from .presets import ARCHETYPES, SNIPPETS
from .xi_engine import (
    check_playwright_available,
    render_raw_code,
    render_slides_html,
    shoot_path,
)

app = FastAPI(title="XI-Studio API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

if os.path.isdir(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# env SHOOT_MJS → cool-preza/engine/shoot.mjs → старый xi-deck/shoot.mjs
SHOOT_MJS = shoot_path()

GEN_DIR = os.path.join(STATIC_DIR, "assets", "gen")
GEN_MANIFEST = os.path.join(GEN_DIR, "manifest.json")
_manifest_lock = threading.Lock()
LICENSE_HINT = (
    "Picsum/Unsplash images are free to use under the Unsplash License; "
    "attribution is appreciated."
)


def _compiled_slides(req: DeckRequest) -> list[dict[str, Any]]:
    """Единая сборка слайдов для preview и PDF — чтобы нумерация не расходилась."""
    compiled: list[dict[str, Any]] = []
    num = 0
    for sl in req.slides or []:
        item = sl.model_dump()
        if req.theme and item.get("theme") == "night":
            item["theme"] = req.theme
        if item.get("no") is None and item.get("topic"):
            num += 1
            item["no"] = f"{num:02d}"
        compiled.append(item)
    return compiled


def _slug(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")[:48]
    return slug or "image"


def _manifest_read() -> list[dict[str, Any]]:
    if not os.path.isfile(GEN_MANIFEST):
        return []
    try:
        with open(GEN_MANIFEST, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def _manifest_add(entry: dict[str, Any]) -> None:
    with _manifest_lock:
        os.makedirs(GEN_DIR, exist_ok=True)
        entries = _manifest_read()
        entries.append(entry)
        fd, tmp = tempfile.mkstemp(prefix=".manifest-", suffix=".json", dir=GEN_DIR)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(entries, f, ensure_ascii=False, indent=2)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, GEN_MANIFEST)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)


_HEX = r"^#[0-9A-Fa-f]{6}$"
_DEFAULT_SETTINGS = decks_store.DEFAULT_SETTINGS


class AppearanceSettings(BaseModel):
    accent: str = Field(_DEFAULT_SETTINGS["accent"], pattern=_HEX)
    accent_d: str = Field(_DEFAULT_SETTINGS["accent_d"], pattern=_HEX)
    ink: str = Field(_DEFAULT_SETTINGS["ink"], pattern=_HEX)
    paper: str = Field(_DEFAULT_SETTINGS["paper"], pattern=_HEX)
    night: str = Field(_DEFAULT_SETTINGS["night"], pattern=_HEX)
    deep: str = Field(_DEFAULT_SETTINGS["deep"], pattern=_HEX)
    fg_n: str = Field(_DEFAULT_SETTINGS["fg_n"], pattern=_HEX)


class BackgroundEffect(BaseModel):
    enabled: bool = False
    kind: Literal[
        "none",
        "noise",
        "particles",
        "stars",
        "twinkle",
        "halftone",
        "waves",
        "orbit",
        "wash",
        "pixels",
    ] = "none"
    intensity: float = Field(0.5, ge=0, le=1)
    seed: int = 0
    color: Literal["accent", "fg"] | None = None
    opacity: float = Field(1.0, ge=0, le=1)
    cell: int = Field(12, ge=4, le=64)


class SlideItem(BaseModel):
    theme: str = "night"
    topic: str = ""
    sub: str | None = None
    body: str = ""
    sec: str = ""
    fan: bool = False
    no: str | None = None
    bg: BackgroundEffect | None = None


class DeckRequest(BaseModel):
    title: str = "XI Presentation"
    theme: str | None = None
    slides: list[SlideItem] | None = None
    raw_code: str | None = None
    settings: AppearanceSettings | None = None


class DeckCreateRequest(BaseModel):
    title: str = "XI Presentation"
    slides: list[SlideItem] | None = None
    settings: AppearanceSettings | None = None


class DeckUpdateRequest(BaseModel):
    title: str
    slides: list[SlideItem] | None = None
    settings: AppearanceSettings | None = None


def _render_kwargs(req: DeckRequest) -> dict[str, Any]:
    """Settings go to the engine only when explicitly supplied.

    Keeping the kwarg absent otherwise preserves monkeypatched render stubs
    that only accept (title, slides, font_base).
    """
    if req.settings is None:
        return {}
    return {"settings": req.settings.model_dump()}


class GenerateRequest(BaseModel):
    count: int = 8
    seed: int | None = None
    themes: list[str] | None = None


class ArtFromUrlRequest(BaseModel):
    url: str
    filter: str = "stipple"
    params: dict[str, Any] | None = None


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


@app.get("/api/assets")
def list_assets():
    assets_root = os.path.join(STATIC_DIR, "assets")
    exts = (".png", ".jpg", ".jpeg", ".webp", ".svg")
    items: list[dict[str, str]] = []
    if os.path.isdir(assets_root):
        xi_dir = os.path.join(assets_root, "xi")
        if os.path.isdir(xi_dir):
            for fn in sorted(os.listdir(xi_dir)):
                full = os.path.join(xi_dir, fn)
                if os.path.isfile(full) and fn.lower().endswith(exts):
                    items.append({"name": fn, "path": f"assets/xi/{fn}", "url": f"/static/assets/xi/{fn}", "group": "xi"})
        for fn in sorted(os.listdir(assets_root)):
            full = os.path.join(assets_root, fn)
            if os.path.isfile(full) and fn.lower().endswith(exts):
                items.append({"name": fn, "path": f"assets/{fn}", "url": f"/static/assets/{fn}", "group": "studio"})
        if os.path.isdir(GEN_DIR):
            for fn in sorted(os.listdir(GEN_DIR), reverse=True)[:30]:
                full = os.path.join(GEN_DIR, fn)
                if os.path.isfile(full) and fn.lower().endswith(exts):
                    items.append({"name": fn, "path": f"assets/gen/{fn}", "url": f"/static/assets/gen/{fn}", "group": "gen"})
    return {"items": items}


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
    rel_path = save_generated_png(png_bytes, data, flt, params)
    snippet = f"{{IMG('{rel_path}', 140, 200, {w}, {h}, 'opacity:.85')}}"
    return {
        "data_uri": uri,
        "image_b64": b64,
        "png_base64": b64,
        "mime": "image/png",
        "width": w,
        "height": h,
        "path": rel_path,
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
def render_preview(req: DeckRequest, annotate: int = 0):
    extra = _render_kwargs(req)
    if req.raw_code is not None:
        try:
            html_str = render_raw_code(req.raw_code, font_base="/static/fonts", **extra)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        return {"html": html_str}

    if req.slides is None:
        raise HTTPException(
            status_code=422, detail="Either slides or raw_code must be provided"
        )

    compiled = _compiled_slides(req)
    if annotate:
        # Только по запросу и только для структурированных слайдов: старые
        # мок-рендеры в тестах принимают (title, slides, font_base) без annotate.
        extra["annotate"] = True
    html_str = render_slides_html(
        req.title, compiled, font_base="/static/fonts", **extra
    )
    return {"html": html_str}


def _find_playwright_mjs() -> str | None:
    """PLAYWRIGHT_MJS из env или поиск установленного playwright без хардкода проекта."""
    from_env = os.environ.get("PLAYWRIGHT_MJS")
    if from_env:
        return from_env
    home = os.path.expanduser("~")
    patterns = (
        os.path.join(home, "Projects", "*", "node_modules", "playwright", "index.mjs"),
        os.path.join(
            home, "Projects", "*", "node_modules", "playwright-core", "index.mjs"
        ),
        os.path.join(home, "*", "node_modules", "playwright", "index.mjs"),
        os.path.join(home, "*", "node_modules", "playwright-core", "index.mjs"),
    )
    for pattern in patterns:
        matches = sorted(glob.glob(pattern))
        if matches:
            return matches[0]
    return None


def _pdf_env() -> dict[str, str]:
    """Окружение для shoot.mjs: путь к Playwright и (если задан) CHROMIUM."""
    env = os.environ.copy()
    playwright = _find_playwright_mjs()
    if playwright:
        env["PLAYWRIGHT_MJS"] = playwright
    chromium = os.environ.get("CHROMIUM")
    if chromium:
        env["CHROMIUM"] = chromium
    return env


@app.post("/api/export/pdf")
def export_pdf(req: DeckRequest):
    # env читаем на каждый запрос: путь можно поправить без рестарта сервера
    shoot = os.environ.get("SHOOT_MJS") or SHOOT_MJS
    if not os.path.isfile(shoot):
        raise HTTPException(
            status_code=500,
            detail=f"PDF exporter not found: {shoot}. Set SHOOT_MJS to a valid shoot.mjs path.",
        )
    tmpdir = tempfile.mkdtemp(prefix="xi_studio_")
    try:
        extra = _render_kwargs(req)
        if req.raw_code is not None:
            try:
                html_str = render_raw_code(req.raw_code, font_base="fonts", **extra)
            except Exception as exc:
                raise HTTPException(status_code=422, detail=str(exc))
        elif req.slides is not None:
            # тот же payload, что и в /api/render/preview (без расхождения номеров)
            html_str = render_slides_html(
                req.title, _compiled_slides(req), font_base="fonts", **extra
            )
        else:
            raise HTTPException(
                status_code=422, detail="Either slides or raw_code must be provided"
            )

        for sub in ("fonts", "assets"):
            src = os.path.join(STATIC_DIR, sub)
            dst = os.path.join(tmpdir, sub)
            if os.path.isdir(src) and not os.path.exists(dst):
                os.symlink(src, dst)
        with open(os.path.join(tmpdir, "index.html"), "w", encoding="utf-8") as f:
            f.write(html_str)
        pdf_path = os.path.join(tmpdir, "deck.pdf")
        pdf_env = _pdf_env()
        try:
            res = subprocess.run(
                ["node", shoot, tmpdir, pdf_path],
                capture_output=True,
                text=True,
                timeout=90,
                env=pdf_env,
            )
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(
                status_code=500, detail="PDF export timed out after 90s"
            ) from exc
        if res.returncode != 0 or not os.path.isfile(pdf_path):
            detail = (res.stderr or "").strip() or "PDF export failed"
            raise HTTPException(status_code=500, detail=detail)
        # удаляем tmpdir только после того, как ответ дочитан клиентом
        return FileResponse(
            pdf_path,
            media_type="application/pdf",
            filename="xi_deck.pdf",
            background=BackgroundTask(shutil.rmtree, tmpdir, ignore_errors=True),
        )
    except HTTPException:
        shutil.rmtree(tmpdir, ignore_errors=True)
        raise
    except Exception as exc:
        shutil.rmtree(tmpdir, ignore_errors=True)
        raise HTTPException(
            status_code=500, detail=f"PDF export failed: {exc}"
        ) from exc


# ─── /api/decks: JSON-персистентность колод ───────────────────────────────────


@app.get("/api/decks")
def decks_list():
    return {"decks": decks_store.list_decks()}


@app.post("/api/decks")
def decks_create(req: DeckCreateRequest):
    settings = req.settings.model_dump() if req.settings is not None else None
    return decks_store.create_deck(
        req.title, [sl.model_dump() for sl in req.slides or []], settings=settings
    )


@app.put("/api/decks/{deck_id}")
def decks_update(deck_id: str, req: DeckUpdateRequest):
    settings = req.settings.model_dump() if req.settings is not None else None
    deck = decks_store.update_deck(
        deck_id,
        req.title,
        [sl.model_dump() for sl in req.slides or []],
        settings=settings,
    )
    if deck is None:
        raise HTTPException(status_code=404, detail="deck not found")
    return {"ok": True, "updated_at": deck["updated_at"]}


@app.delete("/api/decks/{deck_id}")
def decks_delete(deck_id: str):
    if not decks_store.delete_deck(deck_id):
        raise HTTPException(status_code=404, detail="deck not found")
    return {"ok": True}


# ─── /api/variants: каталог PNG-вариантов ─────────────────────────────────────

VARIANTS_INDEX_ENV = "XI_STUDIO_VARIANTS_INDEX"
_VARIANT_LIST_KEYS = ("id", "theme", "archetype", "thumb", "title")
_VARIANT_DETAIL_KEYS = ("theme", "topic", "sub", "body", "sec", "fan")


def _variants_index_path() -> str:
    return os.environ.get(VARIANTS_INDEX_ENV) or os.path.join(
        STATIC_DIR, "variants", "index.json"
    )


def _read_variants() -> list[dict[str, Any]]:
    path = _variants_index_path()
    if not os.path.isfile(path):
        return []
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    entries = data.get("variants") if isinstance(data, dict) else data
    if not isinstance(entries, list):
        return []
    return [e for e in entries if isinstance(e, dict)]


@app.get("/api/variants")
def variants_list(
    response: Response,
    limit: int = 50,
    offset: int = 0,
    theme: str | None = None,
    q: str | None = None,
):
    entries = _read_variants()
    if not entries:
        response.headers["X-XI-Warning"] = (
            f"variants index not found at {_variants_index_path()}; empty collection"
        )
    filtered: list[dict[str, Any]] = []
    for entry in entries:
        if theme and str(entry.get("theme", "")) != theme:
            continue
        if q:
            haystack = " ".join(
                str(entry.get(k, ""))
                for k in ("id", "title", "topic", "sub", "archetype", "body", "theme")
            ).lower()
            if q.lower() not in haystack:
                continue
        filtered.append({k: entry.get(k, "") for k in _VARIANT_LIST_KEYS})
    lim = max(0, min(int(limit), 500))
    off = max(0, int(offset))
    return {"total": len(filtered), "items": filtered[off : off + lim]}


@app.get("/api/variants/{variant_id}")
def variant_detail(variant_id: str):
    entry = next(
        (e for e in _read_variants() if str(e.get("id", "")) == variant_id), None
    )
    if entry is None:
        raise HTTPException(status_code=404, detail="variant not found")
    result: dict[str, Any] = {}
    for key in _VARIANT_DETAIL_KEYS:
        result[key] = (
            bool(entry.get("fan", False))
            if key == "fan"
            else (entry.get(key, "") or "")
        )
    return result


# ─── /api/generate: случайная колода ─────────────────────────────────────────


@app.post("/api/generate")
def generate(req: GenerateRequest, response: Response):
    if req.count > variant_engine.MAX_COUNT:
        response.headers["X-XI-Warning"] = "count capped at 3000"
    items, warning = variant_engine.generate(
        max(0, req.count), seed=req.seed, themes=req.themes
    )
    if warning:
        response.headers["X-XI-Warning"] = warning
        # warning — дополнительное поле; count/items всегда присутствуют
        return {"count": len(items), "items": items, "warning": warning}
    return {"count": len(items), "items": items}


# ─── /api/art/from-url: безопасная загрузка + фильтр + сохранение ──────────────


@app.post("/api/art/from-url")
def art_from_url(req: ArtFromUrlRequest):
    if not _ART_OK:
        raise HTTPException(status_code=503, detail="art_engine is unavailable")
    try:
        fetched = image_source.fetch_image(req.url)
    except image_source.ImageSourceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    flt = req.filter or "stipple"
    params: dict[str, Any] = {
        "filter": flt,
        "max_side": 520,
        "cutoff": 2,
        "invert": False,
        "feather_soft": 0.3,
        "gamma": 1.15,
        "sc": 2,
        "cols": 80,
        "ramp": " .:-=+*#%@",
        "contrast": 1.25,
        "noise": 0.09,
        "black": 0.08,
        "tint_accent": False,
        "cell_size": 10,
        "matrix_size": 4,
        "threshold": 0.18,
        "color": "#ECECF2",
        "accent_color": "#8B9CFF",
        "bg_color": "#0A0A10",
    }
    if req.params:
        params.update(req.params)
    params["filter"] = flt
    try:
        png_bytes, width, height = process_image(fetched.data, params)
    except Exception as exc:
        raise HTTPException(
            status_code=400, detail=f"image processing failed: {exc}"
        ) from exc

    digest = hashlib.sha256(fetched.data).hexdigest()
    filename = f"{_slug(fetched.host)}-{digest[:8]}-{_slug(flt)}.png"
    os.makedirs(GEN_DIR, exist_ok=True)
    with open(os.path.join(GEN_DIR, filename), "wb") as f:
        f.write(png_bytes)
    rel_path = f"assets/gen/{filename}"
    license_note = fetched.license
    if "unsplash" in license_note.lower() or "picsum" in fetched.source.lower():
        license_note += " " + LICENSE_HINT
    _manifest_add(
        {
            "url": fetched.url,
            "source": fetched.source,
            "license": license_note,
            "sha256": digest,
            "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "path": rel_path,
            "filter": flt,
            "width": width,
            "height": height,
        }
    )
    return {
        "path": rel_path,
        "snippet": f"{{IMG('{rel_path}', 140, 200, {width}, {height}, 'opacity:.85')}}",
        "width": width,
        "height": height,
        "source": fetched.source,
        "license": license_note,
    }


# Serve the built editor through the same local origin as the API.
FRONTEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))
if os.path.isdir(FRONTEND_DIR):
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
