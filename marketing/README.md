# UnScroll Marketing

Guerrilla marketing content + automation scripts for the UnScroll Extension campaign.

## Before posting: fill in [CWS_URL_PENDING]

Once UnScroll is submitted to the Chrome Web Store, replace `[CWS_URL_PENDING]` in all files below with the real URL.

## Content files

| File                 | Platform                                              | Status                    |
| -------------------- | ----------------------------------------------------- | ------------------------- |
| `reddit-posts.md`    | Reddit (r/nosurf, r/chrome, r/productivity, r/webdev) | ready                     |
| `hn-post.md`         | Hacker News (Show HN)                                 | ready — needs karma first |
| `devto-article.md`   | dev.to                                                | ready                     |
| `product-hunt.md`    | Product Hunt                                          | ready                     |
| `twitter-thread.md`  | Twitter/X                                             | ready                     |
| `cws-description.md` | Chrome Web Store listing                              | ready                     |

## Automation scripts

| Script                          | Purpose                                   |
| ------------------------------- | ----------------------------------------- |
| `scripts/marketing-agent.sh`    | Launcher — runs all scripts in sequence   |
| `scripts/reddit-scanner.py`     | Monitor subs for engagement opportunities |
| `scripts/campaign-scheduler.py` | Queue + Telegram approval gate for posts  |
| `scripts/metrics-tracker.py`    | Daily GitHub stars/forks summary          |
| `scripts/requirements.txt`      | Python deps                               |

## State files

| File                  | Purpose                                            |
| --------------------- | -------------------------------------------------- |
| `campaign-state.json` | Seen Reddit posts, posted entries, metrics history |
| `campaign-queue.json` | Ordered post schedule with due dates and status    |

## Cron

Runs at 09:00 and 18:00 daily via cron → `marketing-agent.sh`.

All posts require Telegram approval — nothing auto-posts.
