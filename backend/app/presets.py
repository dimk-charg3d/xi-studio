"""
presets.py — примитивы XI DSL и архетипы слайдов в стиле LineOps / XI.
Все вызовы строго соответствуют сигнатурам /home/dmitrij/.claude/skills/xi-deck/xi.py.
"""

SNIPPETS = [
    {"id": "P_accent", "label": "Плашка (акцент)", "kind": "primitive", "code": "{P('ключевое', 'pa', 32, 140, 200)}"},
    {"id": "P_dark", "label": "Плашка (чёрная)", "kind": "primitive", "code": "{P('метка', 'pk', 32, 140, 260)}"},
    {"id": "P_outline", "label": "Плашка (обводка)", "kind": "primitive", "code": "{P('деталь', 'po', 28, 140, 320)}"},
    {"id": "T_head", "label": "Заголовок 84px", "kind": "primitive", "code": "{T(140, 200, 'Заголовок', 84, cls='w')}"},
    {"id": "C_center", "label": "Строка по центру", "kind": "primitive", "code": "{C(500, 'Центральный тезис', 52)}"},
    {"id": "ARROWS", "label": "Шина + Номер", "kind": "primitive", "code": "{ARROWS(['M300 300 H600 V500'], FG_N)}\n{N(577, 380, 1)}"},
    {"id": "VDIM", "label": "Размерная линия", "kind": "primitive", "code": "{VDIM(1200, 200, 600, '×10', INK, lx=1225, ly=380)}"},
    {"id": "RINGS", "label": "Кольца-орбиты", "kind": "primitive", "code": "{RINGS()}"},
    {"id": "BARS", "label": "Спектр / Бары", "kind": "primitive", "code": "{BARS([('A', [25]), ('B', [65]), ('C', [92])], y=320, h=420, theme='tint', hi=2)}"},
    {"id": "LINE_CHART", "label": "Линейный график", "kind": "primitive", "code": "{LINE_CHART([([10, 28, 62, 120], 'main'), ([8, 12, 16, 22], 'ref')], ['Q1', 'Q2', 'Q3', 'Q4'], x=140, y=220, w=1020, h=460, vmax=140, theme='paper')}"},
    {"id": "TIMELINE", "label": "Таймлайн вех", "kind": "primitive", "code": "{TIMELINE(['Поиск', 'Патч', 'Тест'], [[(4, True)], [(12, True)], [(22, False)]], 1, y0=300, theme='night', tag='фокус')}"},
    {"id": "TABLE", "label": "Таблица 3×3", "kind": "primitive", "code": "{TABLE(['Мы', 'База', 'Цель'], [('Скорость', ['да', 'нет', 'да']), ('Точность', ['да', 'нет', '96%'])], y0=260, theme='paper')}"},
    {"id": "GB", "label": "Вывод снизу (GB)", "kind": "primitive", "code": "{GB('Главный вывод слайда одной строкой.')}"},
    {"id": "SRC", "label": "Источник (SRC)", "kind": "primitive", "code": "{SRC('Источник: данные проекта, 2026', 965)}"},
    {"id": "NOISE", "label": "Пыльца (NOISE)", "kind": "primitive", "code": "{NOISE(2200)}"},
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

ARCHETYPES = [
    {"id": "cover_diag", "label": "Обложка · Каскад вех", "title": "Обложка · Каскад вех", "theme": "night", "topic": "", "sub": "", "sec": "", "fan": False, "body": _COVER_BODY, "code": _COVER_BODY},
    {"id": "rings_split", "label": "Кольца-орбиты + Вывод", "title": "Кольца-орбиты + Вывод", "theme": "night", "topic": "масштаб", "sub": "структура", "sec": "", "fan": False, "body": _RINGS_BODY, "code": _RINGS_BODY},
    {"id": "spectrum_bars", "label": "Спектрограф / Бары", "title": "Спектрограф / Бары", "theme": "tint", "topic": "метрики", "sub": "спектр", "sec": "", "fan": False, "body": _BARS_BODY, "code": _BARS_BODY},
    {"id": "bus_arch", "label": "Архитектура · Шина", "title": "Архитектура · Шина", "theme": "deep", "topic": "архитектура", "sub": "поток", "sec": "", "fan": True, "body": _BUS_BODY, "code": _BUS_BODY},
    {"id": "econ_green", "label": "Экономика (sec-green)", "title": "Экономика (sec-green)", "theme": "paper", "topic": "экономика", "sub": "эффект", "sec": "green", "fan": True, "body": _ECON_BODY, "code": _ECON_BODY},
    {"id": "timeline_deep", "label": "Таймлайн вех", "title": "Таймлайн вех", "theme": "deep", "topic": "дорожная карта", "sub": "план", "sec": "", "fan": False, "body": _TIMELINE_BODY, "code": _TIMELINE_BODY},
    {"id": "matrix_table", "label": "Матрица эффектов", "title": "Матрица эффектов", "theme": "paper", "topic": "результаты", "sub": "сравнение", "sec": "", "fan": False, "body": _MATRIX_BODY, "code": _MATRIX_BODY},
    {"id": "final_cta", "label": "Финал · Контакт", "title": "Финал · Контакт", "theme": "night", "topic": "", "sub": "", "sec": "blue", "fan": True, "body": _FINAL_BODY, "code": _FINAL_BODY},
]
