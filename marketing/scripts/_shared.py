#!/usr/bin/env python3
"""Shared utilities for UnScroll marketing scripts.

Set TELEGRAM_BOT env var to override the bot URL after token rotation.
Set TELEGRAM_CHAT env var to redirect notifications.
"""

import json
import os
import sys
from pathlib import Path

import requests

# ── Config ──────────────────────────────────────────────────────────────────

STATE_FILE = Path(__file__).parent.parent / "campaign-state.json"

_BOT_URL = os.environ.get(
    "TELEGRAM_BOT",
    "https://api.telegram.org/bot8297377243:AAFCVuNnSyZTYHStv0Qmqoq95qLQabOrHXk",
)
_CHAT_ID = os.environ.get("TELEGRAM_CHAT", "591320642")

# ── State ────────────────────────────────────────────────────────────────────


def load_state() -> dict:
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text())
    return {"seen_reddit_ids": [], "posted": [], "metrics": {}}


def save_state(state: dict) -> None:
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2))
    tmp.rename(STATE_FILE)


# ── Telegram ─────────────────────────────────────────────────────────────────


def send_telegram(
    text: str,
    reply_markup: dict | None = None,
    disable_web_page_preview: bool = False,
) -> bool:
    payload: dict = {
        "chat_id": _CHAT_ID,
        "text": text,
        "parse_mode": "HTML",
    }
    if reply_markup:
        payload["reply_markup"] = json.dumps(reply_markup)
    if disable_web_page_preview:
        payload["disable_web_page_preview"] = True
    try:
        r = requests.post(f"{_BOT_URL}/sendMessage", json=payload, timeout=10)
        return bool(r.json().get("ok", False))
    except Exception as exc:
        print(f"Telegram error: {exc}", file=sys.stderr)
        return False
