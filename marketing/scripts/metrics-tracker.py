#!/usr/bin/env python3
"""
Metrics tracker for UnScroll Extension.

Fetches GitHub stars, forks, open issues daily.
Optionally attempts to scrape CWS install count.
Sends Telegram summary with deltas since last run.

Usage:
    python3 metrics-tracker.py [--dry-run]
"""

import argparse
import json
import sys
from pathlib import Path

import requests

# ── Config ──────────────────────────────────────────────────────────────────

STATE_FILE = Path(__file__).parent.parent / "campaign-state.json"

GITHUB_REPO = "codycsmith41-a11y/UnScroll-Extension"
GITHUB_API = f"https://api.github.com/repos/{GITHUB_REPO}"

TELEGRAM_BOT = (
    "https://api.telegram.org/bot8297377243:AAFCVuNnSyZTYHStv0Qmqoq95qLQabOrHXk"
)
TELEGRAM_CHAT = "591320642"

# CWS listing page — selector may break as Google updates the page
CWS_URL = "https://chromewebstore.google.com/detail/unscroll-unscroll-the-internet/[CWS_ID_PENDING]"

# ── State ────────────────────────────────────────────────────────────────────


def load_state() -> dict:
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text())
    return {"seen_reddit_ids": [], "posted": [], "metrics": {}}


def save_state(state: dict) -> None:
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2))
    tmp.rename(STATE_FILE)


# ── Fetch ────────────────────────────────────────────────────────────────────


def fetch_github() -> dict:
    r = requests.get(
        GITHUB_API, timeout=10, headers={"User-Agent": "UnScroll-marketing/1.0"}
    )
    r.raise_for_status()
    data = r.json()
    return {
        "stars": data["stargazers_count"],
        "forks": data["forks_count"],
        "open_issues": data["open_issues_count"],
    }


def fetch_cws_installs() -> str | None:
    """Attempt to scrape install count from CWS page. Returns None if unavailable."""
    if "[CWS_ID_PENDING]" in CWS_URL:
        return None
    try:
        r = requests.get(CWS_URL, timeout=10, headers={"User-Agent": "Mozilla/5.0"})
        # CWS shows install count as text like "10,000+ users"
        import re

        match = re.search(r"([\d,]+\+?\s+users?)", r.text)
        return match.group(1) if match else None
    except Exception:
        return None


# ── Report ───────────────────────────────────────────────────────────────────


def delta_str(current: int, previous: int | None) -> str:
    if previous is None:
        return ""
    diff = current - previous
    if diff == 0:
        return " (no change)"
    sign = "+" if diff > 0 else ""
    return f" ({sign}{diff})"


def send_telegram(text: str) -> bool:
    try:
        r = requests.post(
            f"{TELEGRAM_BOT}/sendMessage",
            json={"chat_id": TELEGRAM_CHAT, "text": text, "parse_mode": "HTML"},
            timeout=10,
        )
        return r.json().get("ok", False)
    except Exception as exc:
        print(f"Telegram error: {exc}", file=sys.stderr)
        return False


# ── Main ─────────────────────────────────────────────────────────────────────


def run(dry_run: bool = False) -> None:
    state = load_state()
    prev = state.get("metrics", {}).get("github", {})

    gh = fetch_github()
    cws = fetch_cws_installs()

    stars_str = f"⭐ {gh['stars']} stars{delta_str(gh['stars'], prev.get('stars'))}"
    forks_str = f"🍴 {gh['forks']} forks{delta_str(gh['forks'], prev.get('forks'))}"
    issues_str = f"🐛 {gh['open_issues']} open issues{delta_str(gh['open_issues'], prev.get('open_issues'))}"
    cws_str = f"📦 CWS: {cws}" if cws else "📦 CWS: n/a (URL pending)"

    msg = f"📊 <b>UnScroll daily metrics</b>\n\n{stars_str}\n{forks_str}\n{issues_str}\n{cws_str}"

    if dry_run:
        print(msg)
    else:
        send_telegram(msg)
        state.setdefault("metrics", {})["github"] = {
            "stars": gh["stars"],
            "forks": gh["forks"],
            "open_issues": gh["open_issues"],
            "last_checked": __import__("datetime")
            .datetime.now(__import__("datetime").timezone.utc)
            .isoformat(),
        }
        save_state(state)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Daily metrics tracker for UnScroll")
    parser.add_argument(
        "--dry-run", action="store_true", help="Print metrics; do not send Telegram"
    )
    args = parser.parse_args()

    try:
        run(dry_run=args.dry_run)
        sys.exit(0)
    except Exception as exc:
        print(f"Fatal: {exc}", file=sys.stderr)
        sys.exit(1)
