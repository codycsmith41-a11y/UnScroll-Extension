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
import sys
from datetime import datetime, timezone

import requests

from _shared import load_state, save_state, send_telegram

# ── Config ──────────────────────────────────────────────────────────────────

GITHUB_REPO = "codycsmith41-a11y/UnScroll-Extension"
GITHUB_API = f"https://api.github.com/repos/{GITHUB_REPO}"

# CWS listing page — selector may break as Google updates the page
CWS_URL = "https://chromewebstore.google.com/detail/unscroll-unscroll-the-internet/[CWS_ID_PENDING]"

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
    elif send_telegram(msg):
        state.setdefault("metrics", {})["github"] = {
            "stars": gh["stars"],
            "forks": gh["forks"],
            "open_issues": gh["open_issues"],
            "last_checked": datetime.now(timezone.utc).isoformat(),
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
