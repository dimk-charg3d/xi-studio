"""
art_engine.py — генератор графики в стиле XI / blueprint.
7 фильтров: stipple, two_tone_stipple, ascii_art, grain, bayer_dither, halftone, edge_blueprint.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import math
import os
import re
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

STATIC_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "static"))
GEN_DIR = os.path.join(STATIC_DIR, "assets", "gen")
_FONT_NAME = "JetBrainsMono[wght].ttf"


def _resolve_mono_font() -> str:
    """COOL_PREZA_FONT (файл или каталог) → cool-preza/fonts → старые пути."""
    candidates: list[str] = []
    from_env = os.environ.get("COOL_PREZA_FONT")
    if from_env:
        from_env = os.path.expanduser(from_env)
        candidates.append(
            from_env
            if from_env.endswith(".ttf")
            else os.path.join(from_env, _FONT_NAME)
        )
    cool_dir = os.path.expanduser("~/.claude/skills/cool-preza/fonts")
    candidates.append(os.path.join(cool_dir, _FONT_NAME))
    candidates.append(os.path.join(STATIC_DIR, "fonts", _FONT_NAME))
    candidates.append(f"/home/dmitrij/.claude/skills/xi-deck/fonts/{_FONT_NAME}")
    for path in candidates:
        if os.path.isfile(path):
            return path
    return candidates[-1]


MONO_FONT = _resolve_mono_font()

FILTER_LABELS: dict[str, str] = {
    "stipple": "STIPPLE",
    "two_tone_stipple": "TWO-TONE STIPPLE",
    "ascii_art": "ASCII ART",
    "grain": "GRAIN",
    "bayer_dither": "BAYER DITHER",
    "halftone": "HALFTONE",
    "edge_blueprint": "EDGE BLUEPRINT",
}

_BAYER_4 = (
    np.array(
        [
            [0, 8, 2, 10],
            [12, 4, 14, 6],
            [3, 11, 1, 9],
            [15, 7, 13, 5],
        ],
        dtype=float,
    )
    / 16.0
)


def _bayer_matrix(n: int) -> np.ndarray:
    if n <= 4:
        return _BAYER_4
    m = _BAYER_4
    while m.shape[0] < n:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]]) / 4.0
    return m


def _hex_to_rgb(h: str | tuple[int, int, int]) -> tuple[int, int, int]:
    if isinstance(h, (tuple, list)):
        return int(h[0]), int(h[1]), int(h[2])
    h = str(h).lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _feather(
    a: np.ndarray, rx: float = 0.48, ry: float = 0.48, soft: float = 0.35
) -> np.ndarray:
    if soft <= 0:
        return a
    H, W = a.shape
    y, x = np.mgrid[0:H, 0:W]
    d = np.hypot(
        (x / max(W, 1) - 0.5) / max(rx, 0.05), (y / max(H, 1) - 0.5) / max(ry, 0.05)
    )
    return a * np.clip((1.0 - d) / soft, 0.0, 1.0)


def _img_to_gray(im: Image.Image, invert: bool = False) -> np.ndarray:
    g = ImageOps.grayscale(im)
    a = np.asarray(g, dtype=float) / 255.0
    if invert:
        a = 1.0 - a
    return a


def stipple(
    im: Image.Image,
    sc: int = 2,
    invert: bool = False,
    cutoff: float = 0.0,
    gamma: float = 1.15,
    feather: bool = False,
    rx: float = 0.48,
    ry: float = 0.48,
    soft: float = 0.35,
    two_tone: bool = False,
    col: tuple[int, int, int] = (236, 236, 242),
    accent_col: tuple[int, int, int] = (139, 156, 255),
    accent_thresh: float = 0.5,
    halo: bool = False,
    halo_radius: float = 10.0,
    halo_alpha: float = 0.35,
    seed: int = 7,
) -> Image.Image:
    rng = np.random.default_rng(seed)
    a = _img_to_gray(im, invert=invert)
    if feather:
        a = _feather(a, rx=rx, ry=ry, soft=soft)
    H, W = a.shape
    prob = np.clip(a, 0.0, 1.0) ** gamma
    if cutoff > 0.0:
        prob = np.where(a > cutoff, prob, 0.0)
    if halo:
        blur = (
            np.asarray(
                Image.fromarray((prob * 255).astype(np.uint8)).filter(
                    ImageFilter.GaussianBlur(halo_radius)
                ),
                dtype=float,
            )
            / 255.0
        )
        prob = np.maximum(prob, blur * halo_alpha)

    dot = prob > rng.random((H, W))
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    if two_tone:
        is_acc = a >= accent_thresh
        arr[dot & ~is_acc] = (*col, 255)
        arr[dot & is_acc] = (*accent_col, 255)
    else:
        arr[dot] = (*col, 255)

    out = Image.fromarray(arr, mode="RGBA")
    if sc > 1:
        out = out.resize((W * sc, H * sc), Image.NEAREST)
    return out


def two_tone_stipple(
    im: Image.Image,
    sc: int = 2,
    invert: bool = False,
    gamma: float = 1.1,
    blue_bias: float = 0.15,
    col: tuple[int, int, int] = (236, 236, 242),
    accent_col: tuple[int, int, int] = (139, 156, 255),
    feather: bool = True,
    soft: float = 0.3,
    seed: int = 7,
) -> Image.Image:
    rng = np.random.default_rng(seed)
    rgb_im = im.convert("RGB")
    rgb = np.asarray(rgb_im, dtype=float) / 255.0
    a = _img_to_gray(rgb_im, invert=invert)
    if feather:
        a = _feather(a, soft=soft)
    H, W = a.shape
    prob = np.clip(a, 0.0, 1.0) ** gamma
    dot = prob > rng.random((H, W))
    is_acc = (rgb[:, :, 2] - rgb[:, :, 0]) > blue_bias
    if not is_acc.any():
        is_acc = a > 0.55
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    arr[dot & ~is_acc] = (*col, 255)
    arr[dot & is_acc] = (*accent_col, 255)
    out = Image.fromarray(arr, mode="RGBA")
    if sc > 1:
        out = out.resize((W * sc, H * sc), Image.NEAREST)
    return out


def ascii_art(
    im: Image.Image,
    cols: int = 80,
    cw: int = 10,
    ch: int = 17,
    invert: bool = False,
    ramp: str = " .:-=+*#%@",
    color: tuple[int, int, int] = (236, 236, 242),
    feather: bool = False,
    soft: float = 0.3,
) -> Image.Image:
    a = _img_to_gray(im, invert=invert)
    if feather:
        a = _feather(a, soft=soft)
    H, W = a.shape
    rows = max(1, int(cols * H / max(W, 1) * cw / ch))
    sm = (
        np.asarray(
            Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize(
                (cols, rows), Image.LANCZOS
            ),
            dtype=float,
        )
        / 255.0
    )
    font_sz = max(8, int(ch * 0.88))
    font = (
        ImageFont.truetype(MONO_FONT, font_sz)
        if os.path.isfile(MONO_FONT)
        else ImageFont.load_default()
    )
    out = Image.new("RGBA", (cols * cw, rows * ch), (0, 0, 0, 0))
    draw = ImageDraw.Draw(out)
    for r in range(rows):
        for c in range(cols):
            v = float(sm[r, c])
            if v < 0.05:
                continue
            ch_sym = ramp[min(len(ramp) - 1, int(v * len(ramp)))]
            draw.text(
                (c * cw, r * ch),
                ch_sym,
                font=font,
                fill=(*color, int(110 + 145 * v)),
            )
    return out


def grain(
    im: Image.Image,
    contrast: float = 1.25,
    noise: float = 0.09,
    black: float = 0.08,
    tint_accent: tuple[int, int, int] | None = None,
    tint_strength: float = 0.5,
    seed: int = 7,
) -> Image.Image:
    rng = np.random.default_rng(seed)
    a = _img_to_gray(im, invert=False)
    H, W = a.shape
    g = np.clip((a - black) * contrast, 0.0, 1.0)
    if noise > 0:
        g = np.clip(g + rng.normal(0.0, noise, (H, W)), 0.0, 1.0)
    if tint_accent is not None:
        arr = np.zeros((H, W, 3), dtype=np.uint8)
        for k in range(3):
            base_v = g * 255.0
            acc_v = g * float(tint_accent[k])
            arr[:, :, k] = np.clip(
                base_v * (1.0 - tint_strength) + acc_v * tint_strength, 0, 255
            ).astype(np.uint8)
        return Image.fromarray(arr, mode="RGB")
    return Image.fromarray((g * 255).astype(np.uint8), mode="L").convert("RGB")


def bayer_dither(
    im: Image.Image,
    matrix_size: int = 4,
    sc: int = 1,
    invert: bool = False,
    transparent_bg: bool = True,
    col_fg: tuple[int, int, int] = (236, 236, 242),
    col_bg: tuple[int, int, int, int] = (0, 0, 0, 255),
) -> Image.Image:
    a = _img_to_gray(im, invert=invert)
    H, W = a.shape
    mat = _bayer_matrix(matrix_size)
    m = mat.shape[0]
    tiled = np.tile(mat, (H // m + 1, W // m + 1))[:H, :W]
    dot = a > tiled
    if transparent_bg:
        arr = np.zeros((H, W, 4), dtype=np.uint8)
    else:
        arr = np.empty((H, W, 4), dtype=np.uint8)
        bg = col_bg if len(col_bg) == 4 else (*col_bg, 255)
        arr[:, :] = bg
    arr[dot] = (*col_fg, 255)
    out = Image.fromarray(arr, mode="RGBA")
    if sc > 1:
        out = out.resize((W * sc, H * sc), Image.NEAREST)
    return out


def halftone(
    im: Image.Image,
    cell_size: int = 8,
    invert: bool = False,
    col_fg: tuple[int, int, int] = (10, 10, 16),
    col_bg: tuple[int, int, int] = (244, 245, 241),
) -> Image.Image:
    a = _img_to_gray(im, invert=invert)
    H, W = a.shape
    cell = max(4, int(cell_size))
    out = Image.new("RGB", (W, H), col_bg)
    draw = ImageDraw.Draw(out)
    for y in range(0, H, cell):
        for x in range(0, W, cell):
            v = float(a[y : y + cell, x : x + cell].mean())
            if v < 0.06:
                continue
            rad = (cell * 0.48) * math.sqrt(v)
            cx, cy = x + cell / 2.0, y + cell / 2.0
            draw.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), fill=col_fg)
    return out


def edge_blueprint(
    im: Image.Image,
    threshold: float = 0.18,
    blur_before: float = 0.8,
    col_edge: tuple[int, int, int] = (139, 156, 255),
    col_bg: tuple[int, int, int] | None = None,
) -> Image.Image:
    g = ImageOps.grayscale(im)
    if blur_before > 0:
        g = g.filter(ImageFilter.GaussianBlur(blur_before))
    a = np.asarray(g, dtype=float) / 255.0
    H, W = a.shape
    gx = np.abs(np.diff(a, axis=1, prepend=a[:, :1]))
    gy = np.abs(np.diff(a, axis=0, prepend=a[:1, :]))
    mag = np.hypot(gx, gy)
    max_mag = float(mag.max())
    if max_mag > 1e-6:
        mag = mag / max_mag
    mask = mag > threshold
    if col_bg is not None:
        arr = np.empty((H, W, 4), dtype=np.uint8)
        arr[:, :] = (*col_bg, 255)
    else:
        arr = np.zeros((H, W, 4), dtype=np.uint8)
    arr[mask] = (*col_edge, 255)
    return Image.fromarray(arr, mode="RGBA")


def apply_filter(name: str, im: Image.Image, **kwargs: Any) -> Image.Image:
    dispatch = {
        "stipple": stipple,
        "two_tone_stipple": two_tone_stipple,
        "ascii_art": ascii_art,
        "grain": grain,
        "bayer_dither": bayer_dither,
        "halftone": halftone,
        "edge_blueprint": edge_blueprint,
    }
    if name not in dispatch:
        raise ValueError(f"Unknown filter: {name}")
    return dispatch[name](im, **kwargs)


def _to_png_bytes(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


def _safe_filter_name(flt: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]+", "-", str(flt)).strip("-")[:48] or "filter"


def generated_asset_path(
    img_bytes: bytes, flt: str, params: dict[str, Any] | None = None
) -> str:
    """Детерминированный путь assets/gen/<filter>-<sha8>.png от входа и параметров."""
    payload = json.dumps(
        {"filter": flt, "params": params or {}},
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    ).encode("utf-8")
    digest = hashlib.sha256(img_bytes + payload).hexdigest()[:8]
    return f"assets/gen/{_safe_filter_name(flt)}-{digest}.png"


def save_generated_png(
    png_bytes: bytes,
    img_bytes: bytes,
    flt: str,
    params: dict[str, Any] | None = None,
) -> str:
    """Сохраняет PNG в static/ и возвращает путь относительно static/."""
    rel_path = generated_asset_path(img_bytes, flt, params)
    os.makedirs(GEN_DIR, exist_ok=True)
    dst = os.path.join(GEN_DIR, os.path.basename(rel_path))
    if not os.path.isfile(dst):
        with open(dst, "wb") as f:
            f.write(png_bytes)
    return rel_path


def process_image(img_bytes: bytes, params: dict[str, Any]) -> tuple[bytes, int, int]:
    flt = params.get("filter", "stipple")
    max_side = int(params.get("max_side", 520))
    cutoff_pct = int(params.get("cutoff", 2))
    invert = bool(params.get("invert", False))
    feather_soft = float(params.get("feather_soft", 0.3))
    fg_col = _hex_to_rgb(params.get("color", "#ECECF2"))
    acc_col = _hex_to_rgb(params.get("accent_color", "#8B9CFF"))

    # Поддержка упрощённых слайдеров из PhotoLab (density, scale, threshold)
    density = params.get("density")
    scale = params.get("scale")
    sc = int(scale if scale is not None else params.get("sc", 2))

    im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    im.thumbnail((max_side, max_side), Image.LANCZOS)
    if cutoff_pct > 0:
        im = ImageOps.autocontrast(im, cutoff=cutoff_pct)

    if flt == "stipple":
        gamma = float(params.get("gamma", 1.15))
        if density is not None:
            gamma = max(0.35, 2.2 - float(density) / 55.0)
        halo_val = float(params.get("halo", 0.0))
        out = stipple(
            im,
            sc=sc,
            invert=invert,
            gamma=gamma,
            feather=feather_soft > 0,
            soft=feather_soft,
            col=fg_col,
            accent_col=acc_col,
            halo=halo_val > 0,
            halo_alpha=halo_val if halo_val > 0 else 0.35,
        )
    elif flt == "two_tone_stipple":
        gamma = float(params.get("gamma", 1.1))
        if density is not None:
            gamma = max(0.35, 2.2 - float(density) / 55.0)
        out = two_tone_stipple(
            im,
            sc=sc,
            invert=invert,
            gamma=gamma,
            blue_bias=float(params.get("blue_bias", 0.15)),
            col=fg_col,
            accent_col=acc_col,
            feather=feather_soft > 0,
            soft=feather_soft,
        )
    elif flt == "ascii_art":
        cols = int(params.get("cols", 80))
        if density is not None:
            cols = max(24, min(140, int(density) + 20))
        out = ascii_art(
            im,
            cols=cols,
            invert=invert,
            ramp=params.get("ramp", " .:-=+*#%@"),
            color=fg_col,
            feather=feather_soft > 0,
            soft=feather_soft,
        )
    elif flt == "grain":
        tint_acc = bool(params.get("tint_accent", False))
        out = grain(
            im,
            contrast=float(params.get("contrast", 1.25)),
            noise=float(params.get("noise", 0.09)),
            black=float(params.get("black", 0.08)),
            tint_accent=acc_col if tint_acc else None,
        )
    elif flt == "bayer_dither":
        out = bayer_dither(
            im,
            matrix_size=int(params.get("matrix_size", 4)),
            sc=sc,
            invert=invert,
            transparent_bg=bool(params.get("transparent_bg", True)),
            col_fg=fg_col,
        )
    elif flt == "halftone":
        cell = int(params.get("cell_size", 10))
        if density is not None:
            cell = max(4, int(18 - float(density) / 8.0))
        out = halftone(
            im,
            cell_size=cell,
            invert=invert,
            col_fg=fg_col,
            col_bg=_hex_to_rgb(params.get("bg_color", "#0A0A10")),
        )
    elif flt == "edge_blueprint":
        thr = float(params.get("threshold", 0.18))
        if thr > 1.0:  # если передан 0..255 из слайдера
            thr = thr / 255.0 * 0.5
        out = edge_blueprint(
            im,
            threshold=thr,
            col_edge=acc_col,
        )
    else:
        raise ValueError(f"Unknown filter: {flt}")

    return _to_png_bytes(out), out.width, out.height


def batch_process_image(
    img_bytes: bytes,
    filters: list[str] | None = None,
    base_params: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Прогоняет одно изображение сразу через набор фильтров для быстрого сравнения."""
    targets = filters or list(FILTER_LABELS.keys())
    results: list[dict[str, Any]] = []
    for flt in targets:
        p = dict(base_params or {})
        p["filter"] = flt
        png_bytes, w, h = process_image(img_bytes, p)
        b64 = base64.b64encode(png_bytes).decode("ascii")
        rel_path = save_generated_png(png_bytes, img_bytes, flt, p)
        results.append(
            {
                "filter": flt,
                "label": FILTER_LABELS.get(flt, flt.upper()),
                "image_b64": b64,
                "data_uri": "data:image/png;base64," + b64,
                "width": w,
                "height": h,
                "path": rel_path,
                "snippet": f"{{IMG('{rel_path}', 140, 200, {w}, {h}, 'opacity:.85')}}",
            }
        )
    return results


def to_data_uri(png_bytes: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")
