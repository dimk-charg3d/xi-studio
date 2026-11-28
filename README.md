# XI Studio

Локальная студия для создания питч-презентаций в стиле **XI / blueprint** (LineOps / `xi-deck`).

## Инструменты

- **Photo Lab** — 7 фильтров (`stipple`, `two_tone_stipple`, `ascii_art`, `grain`, `bayer_dither`, `halftone`, `edge_blueprint`), пакетный прогон `ALL 7` для сравнения в сетке, настройка плотности/масштаба/порога/feather/цветов и экспорт PNG + сниппета `{IMG(...)}`.
- **Slide Studio** — редактор слайдов 1920×1080 на базе `xi-deck` Python DSL, 6 тем (`night`, `paper`, `tint`, `deep`, `sec-blue`, `sec-green`), библиотека архетипов и примитивов, интерактивный пикер координат `(x, y)` по клику на превью, экспорт в PDF через Playwright (`shoot.mjs`).
- **Glyph Editor** — векторный редактор иконок на сетке 100×100 с живым превью (`32px`, `64px`, `100px`) и генерацией `GLYPH("M ...")`.

## Запуск

```bash
./start.sh
```

Либо раздельно:

```bash
# Backend (http://127.0.0.1:8000)
cd backend && uvicorn app.main:app --reload --port 8000

# Frontend (http://127.0.0.1:5173)
cd frontend && npm run dev
```

## Тесты

```bash
pytest backend/tests/
cd frontend && npm run build
```
