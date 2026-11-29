"""
decks_store.py — минимальное JSON-хранилище колод XI Studio.

Никакой БД: один файл backend/data/decks.json, атомарная запись через
os.replace, доступ защищён reentrant-локом (uvicorn может крутить запросы
в разных потоках). Путь можно переопределить через XI_STUDIO_DECKS_FILE —
это используется тестами, чтобы не трогать рабочие данные.
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
import uuid
from datetime import datetime, timezone
from typing import Any

DECKS_FILE_ENV = "XI_STUDIO_DECKS_FILE"
DEFAULT_DECKS_FILE = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "data", "decks.json")
)

# Значения по умолчанию совпадают с константами движка cool-preza (xi.py).
DEFAULT_SETTINGS: dict[str, str] = {
    "accent": "#8B9CFF",
    "accent_d": "#4B55D6",
    "ink": "#0A0A10",
    "paper": "#F4F5F1",
    "night": "#07080D",
    "deep": "#15183D",
    "fg_n": "#ECECF2",
}

_lock = threading.RLock()


def decks_path() -> str:
    """Путь к файлу колод_; читается на каждый вызов (удобно для тестов)."""
    return os.environ.get(DECKS_FILE_ENV) or DEFAULT_DECKS_FILE


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _with_defaults(settings: Any) -> dict[str, str]:
    result = dict(DEFAULT_SETTINGS)
    if isinstance(settings, dict):
        result.update({k: v for k, v in settings.items() if k in result})
    return result


def _normalize(deck: dict[str, Any]) -> dict[str, Any]:
    """Старые записи без settings читаются со значениями по умолчанию."""
    deck["settings"] = _with_defaults(deck.get("settings"))
    return deck


def _read() -> list[dict[str, Any]]:
    path = decks_path()
    if not os.path.isfile(path):
        return []
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    decks = data.get("decks") if isinstance(data, dict) else data
    if not isinstance(decks, list):
        return []
    return [_normalize(d) for d in decks if isinstance(d, dict) and d.get("id")]


def _write(decks: list[dict[str, Any]]) -> None:
    path = decks_path()
    directory = os.path.dirname(path) or "."
    os.makedirs(directory, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".decks-", suffix=".json", dir=directory)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump({"decks": decks}, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def list_decks() -> list[dict[str, Any]]:
    with _lock:
        return _read()


def get_deck(deck_id: str) -> dict[str, Any] | None:
    with _lock:
        return next((d for d in _read() if d.get("id") == deck_id), None)


def create_deck(
    title: str,
    slides: list[dict[str, Any]] | None = None,
    settings: dict[str, Any] | None = None,
) -> dict[str, Any]:
    deck = {
        "id": uuid.uuid4().hex,
        "title": title,
        "slides": slides or [],
        "settings": _with_defaults(settings),
        "updated_at": _now(),
    }
    with _lock:
        decks = _read()
        decks.append(deck)
        _write(decks)
    return deck


def update_deck(
    deck_id: str,
    title: str,
    slides: list[dict[str, Any]] | None,
    settings: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    with _lock:
        decks = _read()
        for deck in decks:
            if deck.get("id") == deck_id:
                deck["title"] = title
                deck["slides"] = slides or []
                # Если settings не прислали, сохраняем уже сохранённую палитру.
                deck["settings"] = (
                    _with_defaults(settings)
                    if settings is not None
                    else deck["settings"]
                )
                deck["updated_at"] = _now()
                _write(decks)
                return deck
    return None


def delete_deck(deck_id: str) -> bool:
    with _lock:
        decks = _read()
        kept = [d for d in decks if d.get("id") != deck_id]
        if len(kept) == len(decks):
            return False
        _write(kept)
        return True
