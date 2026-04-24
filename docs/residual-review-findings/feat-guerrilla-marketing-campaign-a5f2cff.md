# Residual Review Findings

Branch: feat/guerrilla-marketing-campaign  
Head SHA: a5f2cff  
Review run: 20260424-162007-9750e1dd  
Date: 2026-04-24

## Residual Review Findings

### Downstream-resolver findings (actionable, needs follow-up work)

- [P1][manual → downstream-resolver] campaign-scheduler.py:134 — **Scheduler re-sends every due item on every run**: No Telegram callback handler processes inline button responses (posted/skip/reschedule) to update `state['posted']`. Every due queue item generates two Telegram alerts daily indefinitely. Fix: implement a webhook/polling handler that receives button callbacks and updates `campaign-state.json`, OR immediately mark items as sent in state after successful Telegram delivery as a short-term workaround.

- [P2][manual → downstream-resolver] reddit-scanner.py:84 / metrics-tracker.py / campaign-scheduler.py — **load_state/save_state/send_telegram duplicated in 3 scripts**: Three separate copies with already-divergent signatures (metrics-tracker omits reply_markup, scheduler adds disable_web_page_preview). Extract to `marketing/scripts/_shared.py`.

- [P2][manual → downstream-resolver] campaign-scheduler.py:30 / metrics-tracker.py:29 — **Telegram config bare strings in 2 scripts**: `reddit-scanner.py` reads TELEGRAM_BOT/TELEGRAM_CHAT from `os.environ.get()`. `campaign-scheduler.py` and `metrics-tracker.py` have hardcoded literals with no env fallback. Standardise to env-sourced config (after token rotation — see human-action items below).

- [P2][manual → downstream-resolver] reddit-scanner.py:215 — **send_telegram return value ignored at remaining call sites**: `metrics-tracker.py` send was fixed in autofix round; `reddit-scanner.py` and `campaign-scheduler.py` remaining call sites that do not gate state on delivery. Log failure and avoid persisting state when Telegram returns False.

### Human-action required (not automatable)

> **URGENT — P0**: Rotate the Telegram bot token immediately via @BotFather (`/revoke`). The token `8297377243:AAFCVuNnSyZTYHStv0Qmqoq95qLQabOrHXk` is committed in git history across 3 files. After rotating, move the new token to a gitignored secrets file and load via env var.

- [P1][manual → human] reddit-scanner.py:37 — Telegram chat ID `591320642` committed alongside the bot token. Move to env var with token rotation above.

- [P3][manual → human] marketing/campaign-state.json — Committed with real seen Reddit post IDs and metrics snapshot from first run. Add to `.gitignore` or reset to empty template `{"seen_reddit_ids":[],"posted":[],"metrics":{}}`.
