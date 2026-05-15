---
title: "feat: Automated Guerrilla Marketing Campaign for UnScroll Extension"
type: feat
status: active
date: 2026-04-24
---

# feat: Automated Guerrilla Marketing Campaign for UnScroll Extension

## Overview

Build an automated system to run a coordinated, organic guerrilla marketing campaign for UnScroll Extension across Reddit, Hacker News, dev.to, Product Hunt, and Twitter/X. Existing marketing content (written for the legacy RePage brand) is rebranded to UnScroll and deployed through a Python-based campaign agent that monitors opportunities, schedules posts, and tracks metrics — all with a human-in-the-loop Telegram approval gate to stay within platform TOS and keep the campaign voice authentic.

---

## Problem Frame

UnScroll Extension v3.0 is live but has low visibility. Existing RePage marketing copy is high quality and ready but still branded for the old project. No campaign infrastructure exists — posts happen ad-hoc if at all. A systematic approach is needed: identify the right communities, adapt the content, catch organic engagement opportunities before they go cold, and track what is working.

---

## Requirements Trace

- R1. All marketing content must be rebranded from RePage → UnScroll with updated links and copy
- R2. Reddit scanner must monitor target subreddits for relevant conversations and alert via Telegram
- R3. Posting schedule must queue campaigns with human Telegram approval — no automated platform posting without review
- R4. Metrics tracker must report daily GitHub stars, CWS install count (if obtainable), and sub karma
- R5. All scripts must integrate with existing Telegram bot infrastructure (already used in unscroll-agent.sh)
- R6. Campaign state (what was posted, when, where) must be persisted so the agent does not double-post
- R7. LEAN-ICT: scripts must be lightweight — no always-on processes, no heavy polling loops

---

## Scope Boundaries

- No paid advertising — out of scope by mission constraint
- No fully autonomous posting — human approval gate is non-negotiable (platform TOS + authentic voice requirement)
- No browser automation / Selenium scraping — use official APIs only (PRAW for Reddit, GitHub API)
- No Twitter/X API paid tier dependency — Twitter content is queued for manual post, not auto-posted
- No subscription or SaaS tooling — all infrastructure runs on this machine

---

## Context & Research

### Relevant Code and Patterns

- `~/.claude/unscroll-agent.sh` — existing hourly cron agent pattern; Telegram bot token + chat ID already extracted and working
- `/home/joshi/RePage/marketing/` — source of truth for all existing marketing content (6 docs: cws-description.md, devto-article.md, hn-post.md, product-hunt.md, reddit-posts.md, twitter-thread.md)
- `UnScroll-Extension/UnScroll/manifest.json` — canonical version, name, description for the extension
- Extension name: "Unscroll - Unscroll the Internet" v3.0
- GitHub repo: `codycsmith41-a11y/UnScroll-Extension`
- Telegram: bot token and chat ID in `/home/joshi/.claude/unscroll-agent.sh` (BOT + CHAT vars)

### Target Communities

| Platform     | Target              | Rationale                                               |
| ------------ | ------------------- | ------------------------------------------------------- |
| Reddit       | r/nosurf            | Core audience: people actively avoiding infinite scroll |
| Reddit       | r/digitalminimalism | Aligned values, overlaps with r/nosurf                  |
| Reddit       | r/productivity      | Mainstream crossover — framed as focus tool             |
| Reddit       | r/chrome            | Chrome extension launch post                            |
| Reddit       | r/webdev            | Technical Show HN-style post                            |
| Reddit       | r/accessibility     | WCAG angle — infinite scroll is an a11y failure         |
| Hacker News  | Show HN             | Technical credibility, LEAN-ICT angle                   |
| dev.to       | Article             | Long-form technical + ethical argument, SEO             |
| Product Hunt | Launch              | Discovery channel for tool users                        |
| Twitter/X    | Thread              | Reach tech/digital-wellbeing audience                   |
| Mastodon     | fosstodon.org       | Open source / LEAN-ICT aligned community                |

### Existing Content Inventory

| File                 | Status       | Action needed         |
| -------------------- | ------------ | --------------------- |
| `reddit-posts.md`    | RePage brand | Rebrand + link update |
| `hn-post.md`         | RePage brand | Rebrand + link update |
| `devto-article.md`   | RePage brand | Rebrand + link update |
| `product-hunt.md`    | RePage brand | Rebrand + link update |
| `twitter-thread.md`  | RePage brand | Rebrand + link update |
| `cws-description.md` | RePage brand | Rebrand only          |

### Institutional Learnings

- HN account `repagedev` needs ~7 days of karma before Show HN unlocks — plan karma-building period before the main Show HN post
- Reddit karma similarly matters for new accounts — check sub posting rules before queuing

---

## Key Technical Decisions

- **Python + PRAW** for Reddit: official Reddit API, rate-limit aware, widely documented. No scraping.
- **GitHub REST API** (no auth needed for public repo) for stars/forks metric.
- **CWS installs**: Chrome Web Store does not expose install count via API. Track via periodic Puppeteer screenshot or skip — defer to implementation.
- **Telegram approval gate**: Scanner sends formatted alert with "Post now / Skip / Save for later" options as inline keyboard buttons — prevents any platform post without a human tap.
- **Campaign state file**: JSON at `marketing/campaign-state.json` — records what was posted, when, platform, content hash. Simple and portable.
- **Cron, not always-on**: scanner runs twice daily via cron (not a daemon). Aligns with LEAN-ICT and mirrors unscroll-agent.sh pattern.
- **Separate script from unscroll-agent.sh**: marketing agent runs on its own cron entry to avoid coupling with the fix agent.

---

## Open Questions

### Resolved During Planning

- **Auto-post vs. human gate**: Human gate via Telegram. Guerrilla marketing works because it feels genuine — automated posting reads as spam and risks bans.
- **Where to store marketing files**: `UnScroll-Extension/marketing/` — co-located with the project, version-controlled.
- **Which Twitter/X API tier**: None. Twitter posts are queued and sent to Telegram for manual copy-paste. Twitter's API costs money and rate-limits kills organic cadence anyway.

### Deferred to Implementation

- **CWS install count scraping**: Check if Puppeteer can fetch the store page install count reliably. If not, drop metric — GitHub stars + Reddit karma are sufficient.
- **Reddit account karma baseline**: Verify `cody.c.smith41` account karma before first post — some subs require 10+ karma.
- **Mastodon API**: Determine if fosstodon.org or mastodon.social account exists; create if not. Mastodon is low-priority vs. Reddit + HN.
- **HN karma account**: Verify `repagedev` account status and karma level. May need a karma-building period before Show HN.

---

## High-Level Technical Design

> _This illustrates the intended approach and is directional guidance for review, not implementation specification._

```
Campaign cron (twice daily)
    │
    ├─ reddit-scanner.py
    │       PRAW.search(keywords) → filter by subreddit + recency
    │       → format alert (post title, URL, suggested reply)
    │       → POST Telegram inline keyboard (Post / Skip / Save)
    │
    ├─ metrics-tracker.py
    │       GitHub API → stars, forks, open issues
    │       → format daily summary
    │       → POST Telegram message
    │
    └─ campaign-state check
            Load marketing/campaign-state.json
            → identify next queued post if any
            → if due: send Telegram approval request

Telegram callback handler (via webhook or polling)
    │
    ├─ "Post" button → copy post text to Telegram (user pastes manually)
    ├─ "Skip" → mark skipped in campaign-state.json
    └─ "Save" → mark saved-for-later
```

---

## Implementation Units

- U1. **Rebrand marketing content from RePage to UnScroll**

**Goal:** Copy all 6 RePage marketing docs into `UnScroll-Extension/marketing/`, replace all "RePage" references with "UnScroll", update all links (CWS URL, GitHub URL, account names), and update the title/tagline throughout.

**Requirements:** R1

**Dependencies:** None

**Files:**

- Create: `UnScroll-Extension/marketing/reddit-posts.md`
- Create: `UnScroll-Extension/marketing/hn-post.md`
- Create: `UnScroll-Extension/marketing/devto-article.md`
- Create: `UnScroll-Extension/marketing/product-hunt.md`
- Create: `UnScroll-Extension/marketing/twitter-thread.md`
- Create: `UnScroll-Extension/marketing/cws-description.md`
- Create: `UnScroll-Extension/marketing/README.md`

**Approach:**

- Derive canonical extension name, CWS URL, GitHub repo URL from `UnScroll-Extension/UnScroll/manifest.json` and the GitHub remote
- Replace: "RePage" → "UnScroll", "repage" → "unscroll", old CWS URL → new CWS URL, old GitHub URL → new GitHub URL, old Twitter account → new account
- Tagline update: "Infinite scroll steals your time. RePage gives it back." → "Infinite scroll steals your time. UnScroll gives it back."
- README.md lists all files, their status (ready/posted), and target platform

**Patterns to follow:**

- `/home/joshi/RePage/marketing/` source files

**Test scenarios:**

- Happy path: grep "RePage" across all output files returns zero matches
- Happy path: all CWS and GitHub links resolve (manual check or curl -I)
- Edge case: verify `devto-article.md` front-matter `cover_image` URL updated to UnScroll repo screenshot
- Edge case: check twitter-thread.md — old "repagedev" account name replaced with UnScroll account name

**Verification:**

- Zero occurrences of "RePage" or old CWS/GitHub URLs in `marketing/` files
- README.md lists all 6 files with correct status

---

- U2. **Reddit opportunity scanner**

**Goal:** Python script that monitors target subreddits for posts matching keywords (infinite scroll, digital wellbeing, screen time, distraction, focus tools, Chrome extensions) and sends a Telegram alert with the post title, URL, top comment context, and a pre-drafted reply pulled from the relevant marketing file.

**Requirements:** R2, R5, R7

**Dependencies:** U1 (needs rebranded marketing content for reply drafts)

**Files:**

- Create: `UnScroll-Extension/marketing/scripts/reddit-scanner.py`
- Create: `UnScroll-Extension/marketing/scripts/requirements.txt`

**Approach:**

- PRAW read-only mode (no auth posting — scanner only reads)
- Keywords: `["infinite scroll", "endless scroll", "screen time", "digital wellbeing", "stop scrolling", "focus tool", "distraction", "chrome extension pagination"]`
- Target subs: r/nosurf, r/digitalminimalism, r/productivity, r/chrome, r/webdev, r/accessibility
- Filter: posts within last 48h, score > 5, not already in `campaign-state.json` seen list
- Output: Telegram message with inline keyboard [Reply to this / Skip / Save for later]
- LEAN-ICT: exit after one pass, no sleep loop, cron-driven

**Patterns to follow:**

- `~/.claude/unscroll-agent.sh` Telegram notification pattern (bot token, chat ID, curl POST)

**Test scenarios:**

- Happy path: script finds a matching post → Telegram message sent with title, URL, subreddit, and suggested reply snippet
- Happy path: script finds nothing → sends "No new opportunities found" or exits silently (configurable)
- Edge case: post already in campaign-state.json seen list → skipped, not re-alerted
- Edge case: PRAW rate limit hit → graceful exit with error logged, no crash
- Error path: Telegram API unreachable → log error to stderr, exit non-zero (cron captures)
- Error path: Reddit credentials missing or PRAW auth fail → clear error message, exit non-zero

**Verification:**

- Run with `--dry-run` flag against live Reddit → prints matches to stdout without sending Telegram
- Campaign-state.json updated with seen post IDs after each run

---

- U3. **Campaign post scheduler**

**Goal:** Script and state file that queues planned posts (HN, Reddit, dev.to, Product Hunt, Twitter/X) with human approval via Telegram. Tracks what has been posted, when, and where. Sends Telegram notification when a queued post is due, with the full post text for copy-paste.

**Requirements:** R3, R5, R6

**Dependencies:** U1

**Files:**

- Create: `UnScroll-Extension/marketing/scripts/campaign-scheduler.py`
- Create: `UnScroll-Extension/marketing/campaign-state.json`
- Create: `UnScroll-Extension/marketing/campaign-queue.json`

**Approach:**

- `campaign-queue.json` defines the ordered post schedule: `[{platform, file, section, due_date, status}]`
- `campaign-state.json` records: seen Reddit post IDs, posted entries (platform, date, URL/proof)
- Scheduler checks queue: if a post is due and status is "pending", send Telegram message with full text + [Mark as Posted / Skip / Reschedule +3d] inline keyboard
- No automatic posting to any platform — text is sent to Telegram for the user to copy-paste
- Initial queue order: (1) r/nosurf post, (2) r/chrome post, (3) r/productivity post, (4) dev.to article, (5) HN Show HN, (6) Product Hunt, (7) Twitter thread, (8) r/webdev, (9) r/accessibility, (10) r/digitalminimalism

**Patterns to follow:**

- `~/.claude/unscroll-agent.sh` state file pattern (JSON, written atomically)

**Test scenarios:**

- Happy path: a post is due → Telegram message contains full platform-ready text with no formatting errors
- Happy path: user marks as posted → campaign-state.json updated, status flips to "posted" with timestamp
- Edge case: due_date in past → send alert immediately (overdue notice)
- Edge case: campaign-queue.json missing → exit with clear error, do not crash
- Error path: Telegram API unreachable → log error, persist state unchanged, exit non-zero

**Verification:**

- Dry-run mode prints next due item without sending Telegram
- After marking a post as posted, that entry no longer appears as pending

---

- U4. **Metrics tracker**

**Goal:** Script that fetches GitHub stars and forks for `codycsmith41-a11y/UnScroll-Extension` daily and sends a Telegram summary. Optionally attempts to scrape CWS install count.

**Requirements:** R4, R5, R7

**Dependencies:** None (can run independently)

**Files:**

- Create: `UnScroll-Extension/marketing/scripts/metrics-tracker.py`

**Approach:**

- GitHub REST API (unauthenticated): `GET /repos/codycsmith41-a11y/UnScroll-Extension` → stargazers_count, forks_count, open_issues_count
- Persist previous counts in `campaign-state.json` under `metrics.github` → compute delta and include in message ("⭐ 12 stars (+2 since yesterday)")
- CWS: attempt `requests.get` on the CWS listing page and parse install count from page HTML (known selector) — if selector breaks, skip with warning, do not crash
- Telegram message format: clean daily summary, deltas shown

**Test scenarios:**

- Happy path: GitHub API returns counts → Telegram message shows current + delta
- Happy path: zero delta → message still sent, shows "no change"
- Edge case: first run, no previous counts in state → show current counts only, no delta
- Error path: GitHub API rate limit or network fail → log error, skip Telegram, exit non-zero
- Edge case: CWS scrape selector no longer valid → log warning, send metrics without CWS count

**Verification:**

- `--dry-run` prints metrics to stdout without sending Telegram
- campaign-state.json `metrics.github` field updated after each successful run

---

- U5. **Campaign cron integration**

**Goal:** Register the marketing scripts as a cron job that runs twice daily, separate from the existing fix agent cron. Provide a single launcher script (`marketing-agent.sh`) that calls all three scripts in sequence.

**Requirements:** R5, R6, R7

**Dependencies:** U2, U3, U4

**Files:**

- Create: `UnScroll-Extension/marketing/scripts/marketing-agent.sh`
- Modify: system crontab (via `crontab -e` instruction or `crontab` file)

**Approach:**

- `marketing-agent.sh`: runs reddit-scanner.py → campaign-scheduler.py → metrics-tracker.py in sequence; each runs and exits; total wall time < 30s
- Cron schedule: `0 9,18 * * *` (9am + 6pm) — active hours, LEAN-ICT (2 runs/day not 24)
- Failure isolation: each script called with `|| true` — one failure does not block others
- Logging: append stdout/stderr to `~/.claude/marketing-agent.log` with datestamp prefix

**Test scenarios:**

- Happy path: all three scripts exit 0 → log shows clean run
- Error path: one script exits non-zero → log shows error, other scripts still run
- Test expectation: cron schedule correct — verify via `crontab -l` after installation

**Verification:**

- `crontab -l` shows marketing-agent entry at `0 9,18 * * *`
- Manual run of `marketing-agent.sh` completes in under 30 seconds

---

## System-Wide Impact

- **Interaction graph:** Marketing agent runs independently of unscroll-agent.sh — no shared locks or state files (campaign-state.json is marketing-only)
- **Error propagation:** Each script exits non-zero on failure; marketing-agent.sh logs but continues — failures in one script do not cascade
- **State lifecycle risks:** campaign-state.json must be written atomically (write to `.tmp`, then rename) to avoid corruption if cron kills mid-write
- **Unchanged invariants:** unscroll-agent.sh and its strikes/PR logic are not modified

---

## Risks & Dependencies

| Risk                                           | Mitigation                                                                                    |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Reddit blocks PRAW read-only access            | Use official API with valid user-agent string; read-only needs no auth token                  |
| HN `repagedev` account lacks karma for Show HN | Check karma before scheduling; karma-build phase first (comment on other posts)               |
| Reddit/dev.to rejects posts as spam            | Human review gate + authentic voice; don't mass-post same day; space campaigns 3-5 days apart |
| CWS install count selector changes             | CWS metric is optional; script degrades gracefully                                            |
| campaign-state.json corruption                 | Atomic write (tmp + rename); keep a daily `.bak` copy                                         |
| Platform TOS violation                         | Human approval gate on all posts; scanner is read-only; no automated account actions          |

---

## Documentation / Operational Notes

- After U1 completes, review all 6 rebranded files before queuing any posts — marketing voice matters
- Reddit posts should be spaced 3-5 days apart across different subs to avoid spam detection
- HN Show HN: optimal submission time is weekday 9am–12pm ET — scheduler should flag this
- dev.to article: can be published independently; doesn't require karma
- Product Hunt: coordinate launch day — best day is Tuesday–Thursday; requires advance planning

---

## Sources & References

- Existing marketing content: `/home/joshi/RePage/marketing/`
- Existing agent pattern: `~/.claude/unscroll-agent.sh`
- Extension manifest: `UnScroll-Extension/UnScroll/manifest.json`
- PRAW docs: https://praw.readthedocs.io/
- GitHub REST API: https://docs.github.com/en/rest
- Reddit API TOS: https://www.reddit.com/wiki/api/
