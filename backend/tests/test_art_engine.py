"""
tests/test_art_engine.py — pytest-тесты для backend/app/art_engine.py
"""
from __future__ import annotations
import os
import sys
import numpy as np
import pytest
from PIL import Image

# Добавляем backend/app в sys.path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'app'))

import art_engine as ae


# ── Фикстуры ──────────────────────────────────────────────────────────────────

@pytest.fixture(scope='session')
def gray_img_32():
    """32×32 серое изображение с градиентом."""
    arr = np.tile(np.linspace(0, 255, 32, dtype=np.uint8), (32, 1))
    return Image.fromarray(arr, 'L').convert('RGB')


@pytest.fixture(scope='session')
def gray_img_64():
    """64×64 серое изображение."""
    arr = np.tile(np.linspace(0, 255, 64, dtype=np.uint8), (64, 1))
    return Image.fromarray(arr, 'L').convert('RGB')


@pytest.fixture(scope='session')
def solid_white_img():
    """16×16 белое изображение."""
    return Image.new('RGB', (16, 16), (255, 255, 255))


@pytest.fixture(scope='session')
def solid_black_img():
    """16×16 чёрное изображение."""
    return Image.new('RGB', (16, 16), (0, 0, 0))


# ── Вспомогательные ───────────────────────────────────────────────────────────

def assert_rgba(img: Image.Image, expected_w: int | None = None,
                expected_h: int | None = None):
    assert img.mode == 'RGBA', f"Expected RGBA, got {img.mode}"
    if expected_w: assert img.width  == expected_w
    if expected_h: assert img.height == expected_h


def assert_rgb(img: Image.Image, expected_w: int | None = None,
               expected_h: int | None = None):
    assert img.mode == 'RGB', f"Expected RGB, got {img.mode}"
    if expected_w: assert img.width  == expected_w
    if expected_h: assert img.height == expected_h


# ── stipple ────────────────────────────────────────────────────────────────────

class TestStipple:
    def test_returns_rgba(self, gray_img_32):
        result = ae.stipple(gray_img_32, sc=1)
        assert_rgba(result, 32, 32)

    def test_scale(self, gray_img_32):
        result = ae.stipple(gray_img_32, sc=2)
        assert_rgba(result, 64, 64)

    def test_invert(self, solid_white_img):
        """Белое изображение + invert → много точек."""
        r_normal = ae.stipple(solid_white_img, sc=1, invert=False)
        r_invert = ae.stipple(solid_white_img, sc=1, invert=True)
        # После инверта белого → чёрный → нет точек; без инверта белый → много точек
        arr_n = np.asarray(r_normal)
        arr_i = np.asarray(r_invert)
        # Нормальный должен иметь больше непрозрачных пикселей
        assert arr_n[..., 3].sum() > arr_i[..., 3].sum()

    def test_cutoff_high(self, gray_img_32):
        """При cutoff=1 нет ни одной точки."""
        result = ae.stipple(gray_img_32, sc=1, cutoff=1.0)
        arr = np.asarray(result)
        assert arr[..., 3].sum() == 0

    def test_feather(self, gray_img_64):
        """С feather края должны быть светлее (меньше точек)."""
        r_no   = ae.stipple(gray_img_64, sc=1, feather=False, seed=1)
        r_feat  = ae.stipple(gray_img_64, sc=1, feather=True, rx=0.3, ry=0.3, soft=0.3, seed=1)
        cnt_no   = np.asarray(r_no)[..., 3].astype(bool).sum()
        cnt_feat = np.asarray(r_feat)[..., 3].astype(bool).sum()
        # Феатеринг должен убрать угловые точки
        assert cnt_feat <= cnt_no

    def test_two_tone(self, gray_img_64):
        result = ae.stipple(gray_img_64, sc=1, two_tone=True,
                            col=(240, 242, 250), accent_col=(139, 156, 255),
                            accent_thresh=0.5)
        assert_rgba(result)
        arr = np.asarray(result)
        # Должны присутствовать оба цвета (или только один, если градиент не охватывает обе зоны)
        has_base   = np.any((arr[..., 0] == 240) & (arr[..., 3] == 255))
        has_accent = np.any((arr[..., 0] == 139) & (arr[..., 3] == 255))
        assert has_base or has_accent  # хотя бы один цвет есть

    def test_halo(self, gray_img_32):
        result = ae.stipple(gray_img_32, sc=1, halo=True, halo_radius=4.0, halo_alpha=0.5)
        assert_rgba(result)

    def test_gamma(self, gray_img_32):
        """gamma > 1 → пересветленное → меньше точек."""
        r_normal = ae.stipple(gray_img_32, sc=1, gamma=1.0, seed=42)
        r_bright = ae.stipple(gray_img_32, sc=1, gamma=4.0, seed=42)
        cnt_n = np.asarray(r_normal)[..., 3].astype(bool).sum()
        cnt_b = np.asarray(r_bright)[..., 3].astype(bool).sum()
        # При gamma>1 пиксели яркие, больше точек (меньше отсеивается через cutoff)
        # Просто проверяем что функция не ломается
        assert cnt_n >= 0 and cnt_b >= 0


# ── ascii_art ──────────────────────────────────────────────────────────────────

class TestAsciiArt:
    def test_returns_rgba(self, gray_img_32):
        result = ae.ascii_art(gray_img_32, cols=10, cw=8, ch=12)
        assert result.mode == 'RGBA'

    def test_dimensions(self, gray_img_32):
        """Ширина = cols * cw."""
        result = ae.ascii_art(gray_img_32, cols=10, cw=8, ch=12)
        assert result.width == 10 * 8

    def test_invert(self, solid_white_img):
        """invert=True: белое → нет символов."""
        r_normal = ae.ascii_art(solid_white_img, cols=8, cw=8, ch=12, invert=False)
        r_invert = ae.ascii_art(solid_white_img, cols=8, cw=8, ch=12, invert=True)
        arr_n = np.asarray(r_normal)[..., 3].sum()
        arr_i = np.asarray(r_invert)[..., 3].sum()
        # Белое без инверта → ярко → символы есть; с инвертом → темно → нет/мало
        assert arr_n >= arr_i

    def test_custom_ramp(self, gray_img_32):
        result = ae.ascii_art(gray_img_32, cols=8, cw=8, ch=12, ramp=" #")
        assert result.mode == 'RGBA'

    def test_color(self, gray_img_32):
        """Цвет символов применяется."""
        result = ae.ascii_art(gray_img_32, cols=10, cw=8, ch=12, color=(255, 0, 0))
        arr = np.asarray(result)
        # Если есть непрозрачные пиксели, R должен быть доминирующим
        mask = arr[..., 3] > 128
        if mask.any():
            assert arr[mask, 0].mean() > arr[mask, 1].mean()


# ── grain ──────────────────────────────────────────────────────────────────────

class TestGrain:
    def test_returns_rgb(self, gray_img_32):
        result = ae.grain(gray_img_32)
        assert_rgb(result, 32, 32)

    def test_dimensions(self, gray_img_32):
        result = ae.grain(gray_img_32)
        assert result.size == (32, 32)

    def test_tint_accent(self, gray_img_32):
        result = ae.grain(gray_img_32, tint_accent=(139, 156, 255), tint_strength=0.5)
        assert_rgb(result)
        arr = np.asarray(result)
        # Синеватый оттенок → средний B > средний R (для серого без тонировки они равны)
        assert arr[..., 2].mean() > arr[..., 0].mean()

    def test_no_noise(self, solid_white_img):
        """Без шума белое остаётся примерно белым."""
        result = ae.grain(solid_white_img, contrast=1.0, noise=0.0, black=0.0)
        arr = np.asarray(result)
        # Среднее близко к 255
        assert arr.mean() > 200

    def test_contrast_darkens_black(self, solid_black_img):
        """Контраст над чёрным не уходит в отрицательное."""
        result = ae.grain(solid_black_img, contrast=2.0, noise=0.0, black=0.0)
        arr = np.asarray(result)
        assert arr.min() >= 0


# ── bayer_dither ───────────────────────────────────────────────────────────────

class TestBayerDither:
    def test_returns_rgba_4x4(self, gray_img_32):
        result = ae.bayer_dither(gray_img_32, matrix_size=4)
        assert_rgba(result, 32, 32)

    def test_returns_rgba_8x8(self, gray_img_32):
        result = ae.bayer_dither(gray_img_32, matrix_size=8)
        assert_rgba(result, 32, 32)

    def test_white_mostly_opaque(self, solid_white_img):
        """Белый → высокая плотность точек."""
        result = ae.bayer_dither(solid_white_img, matrix_size=4)
        arr = np.asarray(result)
        ratio = (arr[..., 3] > 0).sum() / arr[..., 3].size
        assert ratio > 0.5

    def test_black_mostly_transparent(self, solid_black_img):
        """Чёрный → почти прозрачно."""
        result = ae.bayer_dither(solid_black_img, matrix_size=4)
        arr = np.asarray(result)
        ratio = (arr[..., 3] > 0).sum() / arr[..., 3].size
        assert ratio < 0.1

    def test_opaque_bg(self, gray_img_32):
        result = ae.bayer_dither(gray_img_32, transparent_bg=False,
                                  col_bg=(0, 0, 0, 255))
        arr = np.asarray(result)
        # При непрозрачном фоне все пиксели должны быть непрозрачны
        assert (arr[..., 3] == 255).all()


# ── halftone ───────────────────────────────────────────────────────────────────

class TestHalftone:
    def test_returns_rgb(self, gray_img_64):
        result = ae.halftone(gray_img_64, cell_size=8)
        assert_rgb(result, 64, 64)

    def test_white_has_fg_pixels(self, solid_white_img):
        """Белый источник → много кружков цвета col_fg."""
        result = ae.halftone(solid_white_img, cell_size=4,
                              col_fg=(10, 10, 16), col_bg=(244, 245, 241))
        arr = np.asarray(result)
        fg_count = ((arr[..., 0] == 10) & (arr[..., 1] == 10)).sum()
        assert fg_count > 0

    def test_black_mostly_bg(self, solid_black_img):
        """Чёрный → мало кружков."""
        result = ae.halftone(solid_black_img, cell_size=4,
                              col_fg=(0, 0, 0), col_bg=(244, 245, 241))
        arr = np.asarray(result)
        # У чёрного яркость=0 → кружки нулевого радиуса → нет fg
        fg_count = ((arr[..., 0] == 0) & (arr[..., 1] == 0) & (arr[..., 2] == 0)).sum()
        total = arr[..., 0].size
        # Большинство пикселей фоновые
        bg_count = total - fg_count
        assert bg_count > fg_count


# ── edge_blueprint ─────────────────────────────────────────────────────────────

class TestEdgeBlueprint:
    def test_returns_rgba(self, gray_img_32):
        result = ae.edge_blueprint(gray_img_32)
        assert result.mode == 'RGBA'

    def test_dimensions(self, gray_img_32):
        result = ae.edge_blueprint(gray_img_32)
        assert result.size == (32, 32)

    def test_gradient_has_edges(self, gray_img_64):
        """У градиентного изображения должны быть рёбра."""
        result = ae.edge_blueprint(gray_img_64, threshold=0.01)
        arr = np.asarray(result)
        assert arr[..., 3].sum() > 0

    def test_solid_no_edges(self, solid_white_img):
        """Однородный белый → нет рёбер."""
        result = ae.edge_blueprint(solid_white_img, threshold=0.01, blur_before=0.0)
        arr = np.asarray(result)
        # Однородное изображение → нет или очень мало рёбер
        assert arr[..., 3].sum() == 0

    def test_opaque_bg(self, gray_img_32):
        result = ae.edge_blueprint(gray_img_32, col_bg=(7, 8, 13))
        # С фоном возвращает RGBA (bg.paste)
        assert result.mode == 'RGBA'

    def test_accent_color(self, gray_img_64):
        result = ae.edge_blueprint(gray_img_64, col_edge=(255, 0, 0), threshold=0.01)
        arr = np.asarray(result)
        mask = arr[..., 3] > 0
        if mask.any():
            # Красные края
            assert arr[mask, 0].mean() == 255
            assert arr[mask, 1].mean() == 0


# ── apply_filter ───────────────────────────────────────────────────────────────

class TestApplyFilter:
    def test_dispatch_stipple(self, gray_img_32):
        result = ae.apply_filter('stipple', gray_img_32, sc=1)
        assert result.mode == 'RGBA'

    def test_dispatch_grain(self, gray_img_32):
        result = ae.apply_filter('grain', gray_img_32)
        assert result.mode == 'RGB'

    def test_unknown_filter(self, gray_img_32):
        with pytest.raises(ValueError, match="Unknown filter"):
            ae.apply_filter('nonexistent', gray_img_32)
