#!/usr/bin/env python3
"""
Reddit opportunity scanner for UnScroll Extension.

Monitors target subreddits for relevant posts, sends Telegram alerts
with inline keyboard for human approval. No posting — read-only.

Uses PRAW when REDDIT_CLIENT_ID/SECRET are set; falls back to the
Reddit public JSON API (no auth required for public subreddits).

Usage:
    python3 reddit-scanner.py [--dry-run]
"""

import argparse
import html
import json
import os
import sys
import time
from pathlib import Path

import requests

# ── Config ──────────────────────────────────────────────────────────────────

STATE_FILE = Path(__file__).parent.parent / "campaign-state.json"

REDDIT_CLIENT_ID = os.environ.get("REDDIT_CLIENT_ID", "")
REDDIT_CLIENT_SECRET = os.environ.get("REDDIT_CLIENT_SECRET", "")
REDDIT_USER_AGENT = "UnScroll:marketing-scanner:v1.0 (by /u/unscrolldev)"

TELEGRAM_BOT = os.environ.get(
    "TELEGRAM_BOT",
    "https://api.telegram.org/bot8297377243:AAFCVuNnSyZTYHStv0Qmqoq95qLQabOrHXk",
)
TELEGRAM_CHAT = os.environ.get("TELEGRAM_CHAT", "591320642")

KEYWORDS = [
    "infinite scroll",
    "endless scroll",
    "screen time",
    "digital wellbeing",
    "stop scrolling",
    "digital minimalism",
    "chrome extension pagination",
    "pagination extension",
    "unscroll",
    "doomscrolling",
]

TARGET_SUBS = [
    "nosurf",
    "digitalminimalism",
    "productivity",
    "chrome",
    "webdev",
    "accessibility",
]

MAX_AGE_HOURS = 48
MIN_SCORE = 3

REPLY_SNIPPETS = {
    "nosurf": (
        "I built UnScroll for exactly this — it replaces infinite scroll with numbered pages "
        "on any website. Reddit, YouTube, Twitter, everything gets ‹ 1 2 3 … › at the bottom. "
        "No auto-play, no endless feed. GitHub: https://github.com/codycsmith41-a11y/UnScroll-Extension"
    ),
    "digitalminimalism": (
        "UnScroll does this at the browser level — turns infinite scroll into numbered pages "
        "on every site. Also blocks autoplay and hides like counts. "
        "GitHub: https://github.com/codycsmith41-a11y/UnScroll-Extension"
    ),
    "default": (
        "There's a Chrome extension called UnScroll that replaces infinite scroll with "
        "numbered pagination on any website. Free and open source. "
        "GitHub: https://github.com/codycsmith41-a11y/UnScroll-Extension"
    ),
}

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


def send_telegram(text: str, reply_markup: dict | None = None) -> bool:
    payload: dict = {"chat_id": TELEGRAM_CHAT, "text": text, "parse_mode": "HTML"}
    if reply_markup:
        payload["reply_markup"] = json.dumps(reply_markup)
    try:
        r = requests.post(f"{TELEGRAM_BOT}/sendMessage", json=payload, timeout=10)
        return r.json().get("ok", False)
    except Exception as exc:
        print(f"Telegram error: {exc}", file=sys.stderr)
        return False


def build_keyboard(post_id: str) -> dict:
    return {
        "inline_keyboard": [
            [
                {"text": "💬 Reply to this", "callback_data": f"reply:{post_id}"},
                {"text": "⏭ Skip", "callback_data": f"skip:{post_id}"},
                {"text": "🔖 Save for later", "callback_data": f"save:{post_id}"},
            ]
        ]
    }


# ── Scanner ──────────────────────────────────────────────────────────────────


def matches_keywords(text: str) -> bool:
    lower = text.lower()
    return any(kw in lower for kw in KEYWORDS)


def fetch_sub_json(sub_name: str) -> list[dict]:
    """Fetch new posts via Reddit public JSON API (no auth required)."""
    url = f"https://www.reddit.com/r/{sub_name}/new.json?limit=50"
    r = requests.get(url, headers={"User-Agent": REDDIT_USER_AGENT}, timeout=15)
    r.raise_for_status()
    return r.json()["data"]["children"]


def fetch_sub_praw(sub_name: str) -> list[dict]:
    """Fetch new posts via PRAW (requires REDDIT_CLIENT_ID/SECRET env vars)."""
    import praw

    reddit = praw.Reddit(
        client_id=REDDIT_CLIENT_ID,
        client_secret=REDDIT_CLIENT_SECRET,
        user_agent=REDDIT_USER_AGENT,
    )
    posts = []
    for post in reddit.subreddit(sub_name).new(limit=50):
        posts.append(
            {
                "id": post.id,
                "title": post.title,
                "selftext": post.selftext,
                "score": post.score,
                "created_utc": post.created_utc,
                "permalink": post.permalink,
            }
        )
    return posts


def normalize_json_post(child: dict) -> dict:
    d = child["data"]
    return {
        "id": d["id"],
        "title": d["title"],
        "selftext": d.get("selftext", ""),
        "score": d["score"],
        "created_utc": d["created_utc"],
        "permalink": d["permalink"],
    }


def scan(dry_run: bool = False) -> int:
    state = load_state()
    seen = set(state.get("seen_reddit_ids", []))
    now = time.time()
    found = 0
    use_praw = bool(REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET)

    for sub_name in TARGET_SUBS:
        try:
            if use_praw:
                raw_posts = fetch_sub_praw(sub_name)
            else:
                raw_posts = [normalize_json_post(c) for c in fetch_sub_json(sub_name)]

            for post in raw_posts:
                if post["id"] in seen:
                    continue
                age_hours = (now - post["created_utc"]) / 3600
                if age_hours > MAX_AGE_HOURS:
                    continue
                if post["score"] < MIN_SCORE:
                    continue
                title_body = f"{post['title']} {post['selftext']}"
                if not matches_keywords(title_body):
                    continue

                snippet = REPLY_SNIPPETS.get(sub_name, REPLY_SNIPPETS["default"])
                msg = (
                    f"🎯 <b>Reddit opportunity</b> — r/{sub_name}\n\n"
                    f"<b>{html.escape(post['title'])}</b>\n"
                    f"Score: {post['score']} | Age: {age_hours:.1f}h\n"
                    f"🔗 https://reddit.com{html.escape(post['permalink'])}\n\n"
                    f"<b>Suggested reply:</b>\n{snippet}"
                )

                if dry_run:
                    print(f"\n{'='*60}\n{msg}\n")
                    seen.add(post["id"])
                    found += 1
                elif send_telegram(msg, build_keyboard(post["id"])):
                    seen.add(post["id"])
                    found += 1

            # Rate-limit courtesy pause between subs
            time.sleep(1)

        except Exception as exc:
            print(f"Error scanning r/{sub_name}: {exc}", file=sys.stderr)
            continue

    state["seen_reddit_ids"] = list(seen)
    if not dry_run:
        save_state(state)

    return found


# ── Main ─────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Reddit opportunity scanner for UnScroll"
    )
    parser.add_argument(
        "--dry-run", action="store_true", help="Print matches; do not send Telegram"
    )
    args = parser.parse_args()

    try:
        count = scan(dry_run=args.dry_run)
        if args.dry_run:
            print(f"\nFound {count} matching posts.")
        elif count == 0:
            print("No new opportunities found.")
        else:
            print(f"Sent {count} Telegram alert(s).")
        sys.exit(0)
    except Exception as exc:
        print(f"Fatal: {exc}", file=sys.stderr)
        sys.exit(1)
