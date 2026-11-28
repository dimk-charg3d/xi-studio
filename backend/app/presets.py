"""
presets.py — примитивы XI DSL и архетипы слайдов в стиле LineOps / XI.

Если доступен движок cool-preza (engine/xi.py + engine/layouts.py), сниппеты
строятся по ВСЕМ его публичным хелперам, а архетипы — по CATALOG из layouts.py
с настоящими телами DSL из layouts.body(key, ctx). Иначе остаются локальные
списки из 15 сниппетов и 8 архетипов.
"""

from __future__ import annotations

import inspect
from typing import Any

from . import xi_engine

# ── резервные списки (старый xi-deck) ────────────────────────────────────────

_FALLBACK_SNIPPETS = [
    {
        "id": "P_accent",
        "label": "Плашка (акцент)",
        "kind": "primitive",
        "code": "{P('ключевое', 'pa', 32, 140, 200)}",
    },
    {
        "id": "P_dark",
        "label": "Плашка (чёрная)",
        "kind": "primitive",
        "code": "{P('метка', 'pk', 32, 140, 260)}",
    },
    {
        "id": "P_outline",
        "label": "Плашка (обводка)",
        "kind": "primitive",
        "code": "{P('деталь', 'po', 28, 140, 320)}",
    },
    {
        "id": "T_head",
        "label": "Заголовок 84px",
        "kind": "primitive",
        "code": "{T(140, 200, 'Заголовок', 84, cls='w')}",
    },
    {
        "id": "C_center",
        "label": "Строка по центру",
        "kind": "primitive",
        "code": "{C(500, 'Центральный тезис', 52)}",
    },
    {
        "id": "ARROWS",
        "label": "Шина + Номер",
        "kind": "primitive",
        "code": "{ARROWS(['M300 300 H600 V500'], FG_N)}\n{N(577, 380, 1)}",
    },
    {
        "id": "VDIM",
        "label": "Размерная линия",
        "kind": "primitive",
        "code": "{VDIM(1200, 200, 600, '×10', INK, lx=1225, ly=380)}",
    },
    {"id": "RINGS", "label": "Кольца-орбиты", "kind": "primitive", "code": "{RINGS()}"},
    {
        "id": "BARS",
        "label": "Спектр / Бары",
        "kind": "primitive",
        "code": "{BARS([('A', [25]), ('B', [65]), ('C', [92])], y=320, h=420, theme='tint', hi=2)}",
    },
    {
        "id": "LINE_CHART",
        "label": "Линейный график",
        "kind": "primitive",
        "code": "{LINE_CHART([([10, 28, 62, 120], 'main'), ([8, 12, 16, 22], 'ref')], ['Q1', 'Q2', 'Q3', 'Q4'], x=140, y=220, w=1020, h=460, vmax=140, theme='paper')}",
    },
    {
        "id": "TIMELINE",
        "label": "Таймлайн вех",
        "kind": "primitive",
        "code": "{TIMELINE(['Поиск', 'Патч', 'Тест'], [[(4, True)], [(12, True)], [(22, False)]], 1, y0=300, theme='night', tag='фокус')}",
    },
    {
        "id": "TABLE",
        "label": "Таблица 3×3",
        "kind": "primitive",
        "code": "{TABLE(['Мы', 'База', 'Цель'], [('Скорость', ['да', 'нет', 'да']), ('Точность', ['да', 'нет', '96%'])], y0=260, theme='paper')}",
    },
    {
        "id": "GB",
        "label": "Вывод снизу (GB)",
        "kind": "primitive",
        "code": "{GB('Главный вывод слайда одной строкой.')}",
    },
    {
        "id": "SRC",
        "label": "Источник (SRC)",
        "kind": "primitive",
        "code": "{SRC('Источник: данные проекта, 2026', 965)}",
    },
    {
        "id": "NOISE",
        "label": "Пыльца (NOISE)",
        "kind": "primitive",
        "code": "{NOISE(2200)}",
    },
]

_COVER_BODY = """{NOISE(1800)}
{T(140, 140, 'ПРОЕКТ', 132, cls='w')}
{T(140, 315, 'описание одной фразой ' + A('с акцентом'), 48)}
{ARROWS(['M200 520 V680 H500', 'M500 680 V790 H820'], ACC)}
{N(177, 580, 1)}{N(477, 715, 2)}
{P('этап 1', 'pw', 28, 140, 465)}
{P('этап 2', 'pa', 28, 520, 655)}
{P('результат', 'pa', 28, 840, 765)}
{SRC('Источник данных, 2026', 965)}"""

_RINGS_BODY = """{RINGS()}
{T(960, 260, A('68%'), 96, cls='w')}
{T(960, 380, 'ключевая причина потерь в контуре', 34)}
{GB('Системный разрыв устраняется без замены базовой инфраструктуры.')}"""

_BARS_BODY = """{P('входной сигнал', 'pk', 30, 160, 160)}
{BARS([('этап 1', [20]), ('этап 2', [45]), ('пик', [92]), ('итог', [68])], y=320, h=440, theme='tint', hi=2)}
{VDIM(1620, 320, 760, '+460%', INK, lx=1440, ly=520)}
{GB('Ключевая аномалия видна на третьем шаге без ручного перебора.')}"""

_BUS_BODY = """{ARROWS(['M320 340 H900 V540 H1480', 'M320 680 H900'], ACC)}
{N(580, 317, 1)}{N(877, 430, 2)}{N(1180, 517, 3)}
{P('сбор', 'pw', 32, 140, 310)}
{P('ядро', 'pa', 32, 820, 510)}
{P('выход', 'pw', 32, 1480, 510)}
{GB('Единая шина данных связывает полевой сбор и диспетчерский контур.')}"""

_ECON_BODY = """{LINE_CHART([([10, 28, 62, 120], 'main'), ([8, 12, 16, 22], 'ref')], ['Q1', 'Q2', 'Q3', 'Q4'], x=140, y=220, w=1020, h=460, vmax=140, theme='paper', ticks=(0, 35, 70, 105, 140))}
{T(1260, 210, A('120 млн ₽'), 72, cls='w')}{T(1260, 300, 'прогноз год', 26, cls='mut')}
{T(1260, 400, '×5,4', 72, cls='w')}{T(1260, 490, 'рост к базе', 26, cls='mut')}
{SRC('Расчёт по данным проекта, 2026', 965)}"""

_TIMELINE_BODY = """{TIMELINE(['Поиск', 'Патч', 'Тест'], [[(4, True), (9, True)], [(14, True)], [(22, False)]], 1, y0=320, theme='deep', tag='пик')}
{GB('Выход на промышленную эксплуатацию за 4 квартала.')}"""

_MATRIX_BODY = """{TABLE(['Мы', 'База', 'Стандарт'], [('Поле', ['да', 'нет', '−64%']), ('Диспетчер', ['да', 'нет', '×3.2']), ('Аналитика', ['да', '96.4%', '78%'])], y0=260, theme='paper')}
{SRC('Внутренние замеры, 2026', 965)}"""

_FINAL_BODY = """{NOISE(1800)}
{T(140, 240, 'ГОТОВЫ К ПИЛОТУ', 108, cls='w')}
{T(140, 400, A('team@project.ru') + ' · @xi_studio', 44)}
{P('демо 24/7', 'pa', 32, 140, 540)}"""

_TELEMETRY_HUD_BODY = """{NOISE(2800)}
{T(90, 290, '717', 460, cls='w', extra='opacity:.055;letter-spacing:-0.05em')}
{RINGS()}
{SVG('<circle cx="960" cy="560" r="210" fill="none" stroke="#8B9CFF" stroke-width="1.2" stroke-dasharray="6 6" opacity=".45"/><circle cx="960" cy="560" r="395" fill="none" stroke="#8B9CFF" stroke-width="1" stroke-dasharray="2 8" opacity=".35"/><line x1="960" y1="80" x2="960" y2="1000" stroke="#ECECF2" stroke-width="1" opacity=".12"/><line x1="160" y1="560" x2="1760" y2="560" stroke="#ECECF2" stroke-width="1" opacity=".12"/><path d="M500 220 H540 M500 220 V260 M1420 220 H1380 M1420 220 V260 M500 900 H540 M500 900 V860 M1420 900 H1380 M1420 900 V860" fill="none" stroke="#8B9CFF" stroke-width="1.5" opacity=".5"/>')}
{IMG('assets/hellcat_dither.png', 530, 260, 860, 588, 'opacity:.92')}
{ARROWS(['M320 275 V430 H620', 'M1310 205 H1140 V385', 'M1440 760 H1180 V620'], ACC)}
{N(597, 407, 1)}{N(1117, 362, 2)}{N(1157, 597, 3)}
{P('SRT // 6.2L SUPERCHARGED', 'pa', 24, 120, 105)}
{P('HELLCAT', 'pw', 76, 120, 160)}
{P('14 600 rpm шнеков', 'po', 24, 120, 405)}
{HLINE(120, 515, 340, 0.2)}
{P('82 л/с', 'po', 42, 120, 535)}
{P('расход воздуха на пике', 'pg', 20, 120, 602)}
{HLINE(120, 660, 340, 0.2)}
{P('−40°C', 'pw', 42, 120, 680)}
{P('охлаждение заряда', 'pg', 20, 120, 747)}
{HLINE(120, 805, 340, 0.2)}
{P('КПД ТЕРМО · 96%', 'po', 22, 120, 828)}
{P('НАГНЕТАТЕЛЬ // IHI 2.4L', 'po', 22, 1340, 105)}
{P('11.6 PSI', 'pa', 54, 1340, 155)}
{P('давление наддува · 2 кулера', 'pg', 20, 1340, 240)}
{P('0–100 : 3.6 s', 'pw', 26, 1440, 735)}
{P('VMAX : 326 km/h', 'po', 26, 1440, 795)}
{VDIM(1790, 220, 860, '881 Н·м', ACC, lx=1630, ly=510)}
{SRC('CONCEPT SPEC // HEMI V8 SUPERCHARGER TELEMETRY · 1920×1080', 985)}"""

_TELEMETRY_HUD_ARCH = {
    "id": "telemetry_hud",
    "label": "Телеметрия · Концепт HUD (эталон)",
    "title": "Телеметрия · Концепт HUD",
    "theme": "night",
    "topic": "",
    "sub": "",
    "sec": "",
    "fan": True,
    "body": _TELEMETRY_HUD_BODY,
    "code": _TELEMETRY_HUD_BODY,
}

_FALLBACK_ARCHETYPES = [
    _TELEMETRY_HUD_ARCH,
    {
        "id": "cover_diag",
        "label": "Обложка · Каскад вех",
        "title": "Обложка · Каскад вех",
        "theme": "night",
        "topic": "",
        "sub": "",
        "sec": "",
        "fan": False,
        "body": _COVER_BODY,
        "code": _COVER_BODY,
    },
    {
        "id": "rings_split",
        "label": "Кольца-орбиты + Вывод",
        "title": "Кольца-орбиты + Вывод",
        "theme": "night",
        "topic": "масштаб",
        "sub": "структура",
        "sec": "",
        "fan": False,
        "body": _RINGS_BODY,
        "code": _RINGS_BODY,
    },
    {
        "id": "spectrum_bars",
        "label": "Спектрограф / Бары",
        "title": "Спектрограф / Бары",
        "theme": "tint",
        "topic": "метрики",
        "sub": "спектр",
        "sec": "",
        "fan": False,
        "body": _BARS_BODY,
        "code": _BARS_BODY,
    },
    {
        "id": "bus_arch",
        "label": "Архитектура · Шина",
        "title": "Архитектура · Шина",
        "theme": "deep",
        "topic": "архитектура",
        "sub": "поток",
        "sec": "",
        "fan": True,
        "body": _BUS_BODY,
        "code": _BUS_BODY,
    },
    {
        "id": "econ_green",
        "label": "Экономика (sec-green)",
        "title": "Экономика (sec-green)",
        "theme": "paper",
        "topic": "экономика",
        "sub": "эффект",
        "sec": "green",
        "fan": True,
        "body": _ECON_BODY,
        "code": _ECON_BODY,
    },
    {
        "id": "timeline_deep",
        "label": "Таймлайн вех",
        "title": "Таймлайн вех",
        "theme": "deep",
        "topic": "дорожная карта",
        "sub": "план",
        "sec": "",
        "fan": False,
        "body": _TIMELINE_BODY,
        "code": _TIMELINE_BODY,
    },
    {
        "id": "matrix_table",
        "label": "Матрица эффектов",
        "title": "Матрица эффектов",
        "theme": "paper",
        "topic": "результаты",
        "sub": "сравнение",
        "sec": "",
        "fan": False,
        "body": _MATRIX_BODY,
        "code": _MATRIX_BODY,
    },
    {
        "id": "final_cta",
        "label": "Финал · Контакт",
        "title": "Финал · Контакт",
        "theme": "night",
        "topic": "",
        "sub": "",
        "sec": "blue",
        "fan": True,
        "body": _FINAL_BODY,
        "code": _FINAL_BODY,
    },
]

# ── примеры DSL для каждого хелпера движка ───────────────────────────────────

_EXAMPLES: dict[str, str] = {
    "fg_of": "{P('цвет темы', 'pa', 28, 140, 200, extra='color:' + fg_of('night'))}",
    "P": "{P('ключевое', 'pa', 32, 140, 200)}",
    "T": "{T(140, 200, 'Заголовок', 84, cls='w')}",
    "C": "{C(500, 'Центральный тезис', 52)}",
    "A": "{T(140, 240, 'значение ' + A('акцент'), 52)}",
    "N": "{ARROWS(['M300 300 H600 V500'], FG_N)}\n{N(577, 380, 1)}",
    "GB": "{GB('Главный вывод слайда одной строкой.')}",
    "SRC": "{SRC('Источник: данные проекта, 2026', 965)}",
    "IMG": "{IMG('assets/gen/example.png', 140, 200, 520, 320, 'opacity:.85')}",
    "HLINE": "{HLINE(140, 600, 1640)}",
    "SVG": "{SVG('<circle cx=960 cy=540 r=320 fill=none stroke=currentColor/>')}",
    "ARROWS": "{ARROWS(['M300 300 H600 V500'], FG_N)}",
    "GLYPH": "{GLYPH('M10 10 L90 90 L10 90 Z', 140, 200, 320, mode='dash')}",
    "LETTER": "{LETTER('ξ', 140, 200, 320, mode='dash')}",
    "FAN": "{FAN(FG_N)}",
    "VDIM": "{VDIM(1200, 200, 600, '×10', INK, lx=1225, ly=380)}",
    "RINGS": "{RINGS()}",
    "BARS": "{BARS([('A', [25]), ('B', [65]), ('C', [92])], y=320, h=420, theme='tint', hi=2)}",
    "LINE_CHART": "{LINE_CHART([([10, 28, 62, 120], 'main'), ([8, 12, 16, 22], 'ref')], ['Q1', 'Q2', 'Q3', 'Q4'], x=140, y=220, w=1020, h=460, vmax=140, theme='paper')}",
    "TIMELINE": "{TIMELINE(['Поиск', 'Патч', 'Тест'], [[(4, True)], [(12, True)], [(22, False)]], 1, y0=300, theme='night', tag='фокус')}",
    "TABLE": "{TABLE(['Мы', 'База', 'Цель'], [('Скорость', ['да', 'нет', 'да']), ('Точность', ['да', 'нет', '96%'])], y0=260, theme='paper')}",
    "QR": "{QR('https://example.com', 1400, 720, 260)}",
    "BRACKETS": "{BRACKETS(140, 200, 1640, 700)}",
    "NOISE": "{NOISE(40, 40, 1840, 1000, 1800)}",
    "RADIO": "{RADIO()[0]}",
    "STRUCK": "{STRUCK('старый подход', 140, 300, 42)}",
    "RADAR": "{RADAR(960, 560)}",
    "matrix": "{matrix()}",
    "journal": "{journal()}",
    "growth_chart": "{growth_chart()}",
    "BOX": "{BOX(140, 220, 620, 360, 'Блок', ['строка 1', 'строка 2'], kind='pa')}",
    "HEATMAP": "{HEATMAP(140, 180)[0]}",
    "feather": "{T(140, 200, feather((4, 4), .5, .5, .5, .5), 20)}",
    "rulers": "{rulers()}",
    "Deck": "{P('Deck доступен в raw_code', 'pa', 28, 140, 200)}",
}

_LABELS: dict[str, str] = {
    "fg_of": "Цвет текста темы (fg_of)",
    "P": "Плашка (P)",
    "T": "Текст в точке (T)",
    "C": "Строка по центру (C)",
    "A": "Акцент (A)",
    "N": "Номер (N)",
    "GB": "Вывод снизу (GB)",
    "SRC": "Источник (SRC)",
    "IMG": "Изображение (IMG)",
    "HLINE": "Линия (HLINE)",
    "SVG": "SVG-слой",
    "ARROWS": "Шина + Номер",
    "GLYPH": "Маскот-контур (GLYPH)",
    "LETTER": "Маскот-буква (LETTER)",
    "FAN": "Веер линий (FAN)",
    "VDIM": "Размерная линия (VDIM)",
    "RINGS": "Кольца-орбиты (RINGS)",
    "BARS": "Спектр / Бары",
    "LINE_CHART": "Линейный график",
    "TIMELINE": "Таймлайн вех",
    "TABLE": "Таблица",
    "QR": "QR-код",
    "BRACKETS": "Угловые скобки (BRACKETS)",
    "NOISE": "Пыльца (NOISE)",
    "RADIO": "Радиосигнал (RADIO)",
    "STRUCK": "Зачёркнутый текст (STRUCK)",
    "RADAR": "Радар (RADAR)",
    "matrix": "Матрица стоимостей",
    "journal": "Журнал проверок",
    "growth_chart": "График роста",
    "BOX": "Рамка с текстом (BOX)",
    "HEATMAP": "Тепловая карта",
    "feather": "Эллиптическая маска (feather)",
    "rulers": "Линейки (rulers)",
    "Deck": "Колода (Deck)",
}


def build_snippets(xi: Any | None = None) -> list[dict[str, Any]]:
    """Сниппеты по всем публичным хелперам загруженного движка."""
    xi = xi_engine.XI if xi is None else xi
    if xi is None or xi_engine.USING_FALLBACK:
        return [dict(item) for item in _FALLBACK_SNIPPETS]

    public = {
        name: value
        for name, value in vars(xi).items()
        if not name.startswith("_")
        and callable(value)
        and not isinstance(value, type)
        or name == "Deck"
    }
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for name in sorted(public):
        code = _EXAMPLES.get(name)
        if code is None:
            # Хелпер, появившийся в движке после составления каталога:
            # даём минимально безопасный вызов без аргументов.
            try:
                required = [
                    p
                    for p in inspect.signature(public[name]).parameters.values()
                    if p.default is inspect.Parameter.empty
                    and p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)
                ]
                code = "{" + name + "(" + ", ".join("''" for _ in required) + ")}"
            except (TypeError, ValueError):
                code = "{" + name + "()}"
        out.append(
            {
                "id": name,
                "label": _LABELS.get(name, name),
                "kind": "primitive",
                "code": code,
            }
        )
        seen.add(name)
    # Сохраняем исторические ID (P_accent, T_head, ...) для старых колод/UI.
    for item in _FALLBACK_SNIPPETS:
        if item["id"] not in seen:
            out.append(dict(item))
            seen.add(item["id"])
    return out


_NEUTRAL_CTX: dict[str, Any] = {
    "title": "ВАРИАНТ",
    "labels": ["элемент", "связь", "результат", "контекст"],
    "metrics": ["12", "24", "36", "48"],
    "photo": "",
    "seed": 7,
}


def build_archetypes(layouts: Any | None = None) -> list[dict[str, Any]]:
    """Все 34 композиции CATALOG с настоящим DSL из layouts.body()."""
    layouts = xi_engine.LAYOUTS if layouts is None else layouts
    catalog = getattr(layouts, "CATALOG", None)
    body_fn = getattr(layouts, "body", None)
    if not catalog or not callable(body_fn):
        return [dict(item) for item in _FALLBACK_ARCHETYPES]

    out: list[dict[str, Any]] = []
    for arch in catalog:
        key = str(getattr(arch, "key", ""))
        name = str(getattr(arch, "name", key))
        signature = getattr(arch, "signature", {}) or {}
        if not isinstance(signature, dict):
            signature = {}
        try:
            source = body_fn(key, dict(_NEUTRAL_CTX))
        except Exception:
            source = ""
        if not isinstance(source, str):
            source = ""
        theme = str(signature.get("bg", "night") or "night")
        if theme not in ("night", "paper", "tint", "deep"):
            theme = theme.split()[0]
        sub = " · ".join(
            str(signature[k]) for k in ("axis", "hero") if signature.get(k)
        )
        out.append(
            {
                "id": key,
                "label": name,
                "title": name,
                "theme": theme,
                "topic": _NEUTRAL_CTX["title"],
                "sub": sub,
                "sec": "",
                "fan": signature.get("hero") in ("ring", "arrow"),
                "body": source,
                "code": source,
            }
        )
    return out


SNIPPETS = build_snippets()
ARCHETYPES = [_TELEMETRY_HUD_ARCH] + build_archetypes()
