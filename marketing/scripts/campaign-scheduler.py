#!/usr/bin/env python3
"""
Campaign post scheduler for UnScroll Extension.

Checks campaign-queue.json for due posts and sends a Telegram message
with the full post text for copy-paste. Human approval required —
no automated platform posting.

Usage:
    python3 campaign-scheduler.py [--dry-run]
"""

import argparse
import html
import json
import sys
from datetime import date
from pathlib import Path

import requests

# ── Config ──────────────────────────────────────────────────────────────────

SCRIPT_DIR = Path(__file__).parent
MARKETING_DIR = SCRIPT_DIR.parent
QUEUE_FILE = MARKETING_DIR / "campaign-queue.json"
STATE_FILE = MARKETING_DIR / "campaign-state.json"

TELEGRAM_BOT = (
    "https://api.telegram.org/bot8297377243:AAFCVuNnSyZTYHStv0Qmqoq95qLQabOrHXk"
)
TELEGRAM_CHAT = "591320642"

# ── State ────────────────────────────────────────────────────────────────────


def load_state() -> dict:
    if STATE_FILE.exists():
        return json.loads(STATE_FILE.read_text())
    return {"seen_reddit_ids": [], "posted": [], "metrics": {}}


def save_state(state: dict) -> None:
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2))
    tmp.rename(STATE_FILE)


def load_queue() -> list[dict]:
    if not QUEUE_FILE.exists():
        print(f"Queue file not found: {QUEUE_FILE}", file=sys.stderr)
        sys.exit(1)
    return json.loads(QUEUE_FILE.read_text())


# ── Content extraction ───────────────────────────────────────────────────────


def extract_section(content: str, section_name: str) -> str:
    """Extract a named section (## heading) from markdown content."""
    lines = content.splitlines()
    in_section = False
    result = []

    for line in lines:
        if line.startswith("## ") and section_name.lower() in line.lower():
            in_section = True
            result.append(line)
            continue
        if in_section:
            if line.startswith("## ") and section_name.lower() not in line.lower():
                break
            result.append(line)

    return "\n".join(result).strip() if result else content[:2000]


def get_post_text(item: dict) -> str:
    content_file = MARKETING_DIR.parent / item["file"]
    if not content_file.exists():
        return f"[Content file not found: {item['file']}]"

    try:
        content = content_file.read_text()
    except OSError as exc:
        return f"[Error reading {item['file']}: {exc}]"
    section = item.get("section", "full")

    if section == "full":
        return content[:4000]

    extracted = extract_section(content, section)
    return extracted if extracted else content[:2000]


# ── Telegram ─────────────────────────────────────────────────────────────────


def send_telegram(text: str, reply_markup: dict | None = None) -> bool:
    payload: dict = {
        "chat_id": TELEGRAM_CHAT,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }
    if reply_markup:
        payload["reply_markup"] = json.dumps(reply_markup)
    try:
        r = requests.post(f"{TELEGRAM_BOT}/sendMessage", json=payload, timeout=10)
        return r.json().get("ok", False)
    except Exception as exc:
        print(f"Telegram error: {exc}", file=sys.stderr)
        return False


def build_keyboard(item_id: str) -> dict:
    return {
        "inline_keyboard": [
            [
                {"text": "✅ Mark as Posted", "callback_data": f"posted:{item_id}"},
                {"text": "⏭ Skip", "callback_data": f"skip:{item_id}"},
                {"text": "📅 Reschedule +3d", "callback_data": f"reschedule:{item_id}"},
            ]
        ]
    }


# ── Scheduler ────────────────────────────────────────────────────────────────


def is_due(item: dict) -> tuple[bool, bool]:
    """Returns (is_due, is_overdue)."""
    due = date.fromisoformat(item["due_date"])
    today = date.today()
    return (due <= today, due < today)


def already_posted(item: dict, state: dict) -> bool:
    return any(p.get("queue_id") == item["id"] for p in state.get("posted", []))


def run(dry_run: bool = False) -> int:
    queue = load_queue()
    state = load_state()
    sent = 0

    for item in queue:
        if item["status"] in ("posted", "skipped"):
            continue
        if already_posted(item, state):
            continue

        due, overdue = is_due(item)
        if not due:
            continue

        post_text = get_post_text(item)
        platform = item["platform"].upper()
        sub = f" → r/{item['subreddit']}" if "subreddit" in item else ""
        overdue_flag = " ⚠️ OVERDUE" if overdue else ""

        header = (
            f"📬 <b>Post due{overdue_flag}</b> — {platform}{sub}\n"
            f"Due: {item['due_date']} | ID: {item['id']}\n"
            f"Notes: {html.escape(item.get('notes', ''))}\n\n"
            f"<b>Content (copy-paste):</b>\n"
            f"<code>{html.escape(post_text[:3000])}</code>"
        )

        if dry_run:
            print(f"\n{'='*60}\n{header}\n")
        else:
            send_telegram(header, build_keyboard(item["id"]))

        sent += 1

    return sent


# ── Main ─────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Campaign post scheduler for UnScroll")
    parser.add_argument(
        "--dry-run", action="store_true", help="Print due items; do not send Telegram"
    )
    args = parser.parse_args()

    try:
        count = run(dry_run=args.dry_run)
        if args.dry_run:
            print(f"\n{count} item(s) due.")
        elif count == 0:
            print("No posts due today.")
        else:
            print(f"Sent {count} Telegram approval request(s).")
        sys.exit(0)
    except Exception as exc:
        print(f"Fatal: {exc}", file=sys.stderr)
        sys.exit(1)
