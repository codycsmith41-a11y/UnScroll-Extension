---
title: "fix: Unscroll multi-surface pagination, instant switch, and feed compatibility"
type: fix
status: active
date: 2026-04-29
---

# fix: Unscroll multi-surface pagination, instant switch, and feed compatibility

## Overview

Unscroll currently wraps the whole `document.body` in a single transform-translated wrapper to fake pagination. This breaks down on three classes of sites that the user explicitly called out as troublesome:

1. **Social timelines / profile / messaging** (Twitter/X, Reddit, Mastodon, Threads, Instagram, LinkedIn, Facebook) — infinite-scroll feeds stop loading because the site listens for `scrollY`/`IntersectionObserver` near the bottom, but Unscroll pins `window.scrollTo(0, 0)` and translates content via CSS transform. New batches never fetch.
2. **AI chats** (ChatGPT, Claude.ai, Gemini, Perplexity) — conversations are reverse-anchored (newest message at bottom). Unscroll's "page 1 = top" puts the user on the oldest message and forces them to End every time the assistant streams a response.
3. **Virtual-scroll surfaces** (Discord channels, Telegram Web, Slack, Twitter/X, modern Reddit) — only items inside the current viewport render. Locking `scrollTop = 0` collapses the rendered window to the first batch only.

The plan also removes the 0.22s transform transition the user wants gone (instant page switch), hardens the lifecycle around SPA navigation, and adds a Chrome DevTools-driven test harness with a curated list of edge-case pages so regressions on these surfaces are detectable instead of discovered by users.

---

## Problem Frame

Unscroll's promise is "browse the web in pages, like reading a book" while preserving the underlying website's behavior. Today it delivers that for static long-form pages (blog posts, docs, news articles) but degrades the experience on the highest-traffic site categories: social, messaging, and AI chat. The whole-body transform strategy fundamentally conflicts with three modern web patterns:

- **Infinite scroll feeds** depend on the document or a container being scrollable.
- **Virtual scroll** depends on `scrollTop` driving render decisions.
- **Reverse-anchored chat** depends on the bottom being the natural starting position.

Additionally, the 220ms transform animation feels heavy compared to the "turn a page" mental model. The user wants instant switching, not motion.

The deliverable is a refactor of the content script's pagination engine plus a standing browser-based test harness that exercises the troublesome surfaces.

---

## Requirements Trace

- R1. Eliminate the 220ms scroll motion. Page change is an instant cut, not an animated translate.
- R2. Pagination MUST work on infinite-scroll feeds without breaking the site's loader. New batches keep arriving as the user advances pages.
- R3. Pagination MUST work on virtual-scroll containers (e.g. Discord, Telegram, modern Twitter) so items beyond the first viewport actually render.
- R4. Pagination MUST support a **reverse mode** where page 1 is the newest content (AI chats, messaging threads).
- R5. Per-site behavior MUST be configurable: `auto` / `whole-page` / `container` / `reverse` / `skip`. The popup MUST expose this and persist via `chrome.storage.sync`.
- R6. Sticky headers, fixed nav bars, modals, and tooltips MUST render at the correct viewport position (not displaced by the wrapping transform).
- R7. SPA navigations (Twitter route changes, Reddit feed flips, ChatGPT new-chat) MUST re-initialize cleanly without leaking listeners or duplicate bars.
- R8. The pagination bar MUST keep working: prev/next/first/last buttons, ellipsis logic, page-of-total readout. Aesthetic polish on top of that.
- R9. A repeatable browser-test recipe MUST exist (`docs/test-pages.md`) listing edge-case URLs, what to verify on each, and how to reproduce. Driven by `ce-test-browser` / Chrome DevTools MCP.
- R10. `Alt+Shift+P` toggle, popup site enable/disable, default skip list, and `chrome.storage.sync` mirroring continue to work.

---

## Scope Boundaries

- No new permissions beyond current `storage`, `activeTab`, `tabs`. If a fix requires `scripting` or `host_permissions`, it gets called out in Open Questions and deferred until justified.
- No build pipeline introduced. Extension stays vanilla JS, ES5-style for parity with current code, single content script.
- No cross-browser port (Firefox / Safari) in this plan.
- No analytics or telemetry. Extension stays fully local.
- No paid-plan / account features. The Patreon link is unrelated to the scroll engine.

### Deferred to Follow-Up Work

- Automated CI test runner for the browser test harness — current scope only delivers the recipe + curated URL list. Hooking it into a scheduled run (Playwright, GitHub Actions) is a separate PR.
- Per-container pagination bar (one bar per scroll surface when a page has multiple) — current scope keeps a single bottom bar that drives whichever container is currently active. Multi-bar UX is a follow-up if the single-bar mode proves insufficient on dual-pane apps.

---

## Context & Research

### Relevant Code and Patterns

- `UnScroll/noscroll.js` — main content script. Key functions today: `wrapContent` (body wrap), `killScrolling` (wheel/touch/key handling), `calculatePages` (page math), `goToPage` (transform translate), `buildBar` / `updateBar` / `makeBtn` / `getPageNumbers` (UI), `startMonitor` (Mutation/ResizeObserver), SPA hook IIFE at end of file. Will be refactored, not rewritten.
- `UnScroll/noscroll.css` — minimal: forces `overflow:hidden` on html+body and sets wrapper to `position:relative`. The transition lives in inline `wrapper.style.cssText` inside `wrapContent`, not in this file.
- `UnScroll/manifest.json` — MV3, single content script at `document_start` with `<all_urls>`. `Alt+Shift+P` command wired to background. Permissions: `storage`, `activeTab`, `tabs`.
- `UnScroll/background.js` — only handles the toggle command; mirrors skip list to/from `chrome.storage.sync`.
- `UnScroll/popup.html` + `popup.js` — current popup shows site status, toggle button, skip list editor, reset-to-defaults. Extends naturally to a "Site mode" picker.

### Institutional Learnings

- No `docs/solutions/` directory exists in this repo. Learnings will be added under `docs/solutions/` as they emerge during implementation.

### External References

- CSS spec: a transformed ancestor creates the containing block for `position: fixed` descendants (https://www.w3.org/TR/css-transforms-1/#transform-rendering). This is _the_ root cause of broken modals/tooltips when wrapping the body in a `transform: translateY` element.
- IntersectionObserver root behavior: when a scroll container is `overflow:hidden`, IntersectionObserver entries with `root: <that-container>` never fire — the loader patterns used by Twitter/Reddit/Mastodon are sensitive to this.
- Virtual-scroll libraries (`react-window`, `react-virtualized`, `@tanstack/virtual`, custom): all derive `startIndex` / `endIndex` from `scrollTop` of the scroll container. Page-by-translate without driving `scrollTop` is invisible to them.
- Chrome DevTools MCP (`mcp__plugin_chrome-devtools-mcp_chrome-devtools__*`): `navigate_page`, `take_snapshot`, `evaluate_script`, `list_console_messages`, `take_screenshot` — the verification surface used by `ce-test-browser`.

---

## Key Technical Decisions

- **Two pagination strategies, picked per site, not globally:**
  - `whole-page` (current behavior, refactored): for static long-form pages. Wrap body, translate by step height. Used as the default fallback.
  - `container`: detect the dominant scrollable region (largest `overflow: auto/scroll` element with the most child content, or a known per-site selector), and drive `scrollTop` of that container in step-sized jumps. The host page keeps its native scroll architecture intact, so feed loaders and virtual-scroll renderers see scroll events as they expect.
- **Drive `scrollTop`, do not transform, when in `container` mode.** This is the single most important compatibility fix. `scrollTop` jumps are not animated by default and they keep the site's IntersectionObservers / scroll listeners firing.
- **Reverse mode = "page 1 is the bottom."** Internally, `goToPage(n)` maps to `scrollTop = max - (n - 1) * step`. Initial render lands on page 1 (bottom). New content appended at the bottom causes page 1 to grow; recalc on MutationObserver keeps the user pinned to the latest content unless they have navigated away.
- **Site profile resolution order:** explicit per-site override (popup) → built-in known-site profile table → host heuristic → default `whole-page`. Skip list short-circuits everything as today.
- **Eliminate the transition entirely.** Set `transform` (or `scrollTop`) without a CSS transition. Honor `prefers-reduced-motion` trivially since there is no motion to reduce. The `wrapper.style.cssText` block in `wrapContent` drops the `transition` and `will-change: transform` declarations.
- **Replace 50ms `setInterval(scrollTo)` polling with a single capture-phase `scroll` listener** that resets `scrollTop`/`scrollLeft` only when not in `container` mode and only when the page is actually scrolled out of position. The current 50ms loop is jank and battery cost.
- **Container detection heuristic:** rank candidates by (a) computed `overflow-y` in `auto`/`scroll`, (b) `scrollHeight > clientHeight + 200`, (c) bounding rect area as fraction of viewport, (d) is a descendant of `body` and not the bar itself. Cache the chosen container; re-run on SPA nav and on Mutation events that add/remove large subtrees.
- **No build step.** Extension code stays plain JS in the existing files. Functions that benefit from isolation (page math, container ranking, mode resolution) get split into clearly-named functions inside `noscroll.js`, but no module bundler.
- **Test harness lives as a markdown checklist + Chrome DevTools MCP recipe**, not Jest/Playwright. Aligns with the "no build step" principle and matches how `ce-test-browser` actually executes.

---

## Open Questions

### Resolved During Planning

- "Should reverse mode be auto-detected or opt-in?" — Auto-detect using a heuristic (host matches known list **or** initial `scrollTop` of the chosen container is near `scrollHeight - clientHeight` on first paint), with explicit popup override. This avoids surprising users on sites that happen to have bottom-anchored layouts but are not actually chats.
- "Do we keep the body wrap when in container mode?" — No. In container mode the body is left alone; only the chosen container is paginated. The bottom bar still attaches to `document.body`.
- "What happens to the Alt+Shift+P toggle?" — Unchanged. It still adds/removes the host from the skip list and reloads. Mode selection is a separate popup control.

### Deferred to Implementation

- Exact selector list for built-in site profiles (Twitter `[data-testid="primaryColumn"]`, ChatGPT `main` vs. `[role="presentation"]` etc.) — selectors are brittle and need to be confirmed live during U2/U3/U4. Profiles ship with a fallback to the heuristic when the selector misses.
- Whether `container` mode needs a per-site per-instance mapping when a page has multiple meaningful scroll regions (e.g., Slack: channel list + message list + thread). Defer until the test harness shows a concrete failure.
- Final keyboard chord for "open mode picker" if any. May not be necessary — popup is fine.
- Whether to add `host_permissions` for known troublesome sites to enable a content-script-injected diagnostic overlay during development. Likely no, but revisit if debugging needs it.

---

## High-Level Technical Design

> _This illustrates the intended approach and is directional guidance for review, not implementation specification. The implementing agent should treat it as context, not code to reproduce._

Mode resolution and pagination dispatch:

```text
                      page-load / SPA nav
                              │
                              ▼
                ┌─ resolveSiteProfile(host) ─┐
                │                            │
        skip ◄──┤   user override?           │
                │   built-in profile?        │
                │   heuristic?               │
                │   default                  │
                └────────────┬───────────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
        whole-page       container        reverse
        (wrap+xform)    (drive scrollTop) (mirror map)
              │              │              │
              └──────────────┴──────────────┘
                             │
                             ▼
                     bottom bar (single)
                     prev/next/first/last
                     direct page input
```

Container-mode coordinate model (for U2 + U4):

```text
     forward (chat / feed / docs)        reverse (AI chat)
     ─────────────────────────────       ─────────────────
     page 1   scrollTop = 0              page 1   scrollTop = max
     page 2   scrollTop = step           page 2   scrollTop = max - step
     ...                                 ...
     page N   scrollTop = max            page N   scrollTop = 0

     step = clientHeight - barHeight    (same in both modes)
     max  = scrollHeight - clientHeight (recompute on growth)
```

State diagram for SPA reinit (U6):

```text
   IDLE ──pushState/popstate──► PENDING_REINIT ──debounce 250ms──► TEARDOWN
                                                                     │
                                                                     ▼
   READY ◄──content settled──── INITIALIZING ◄────── attach + measure
```

---

## Implementation Units

- U1. **Eliminate scroll motion**

**Goal:** Page changes happen instantly. No transform transition, no animated `scrollTop`.

**Requirements:** R1.

**Dependencies:** None.

**Files:**

- Modify: `UnScroll/noscroll.js` (drop `transition` + `will-change` from the inline wrapper style, ensure all `goToPage` paths use a non-animated jump)
- Modify: `UnScroll/noscroll.css` (add `scroll-behavior: auto !important` on the wrapper and on any chosen scroll container class once it lands; remove any leftover transition references)

**Approach:**

- Remove `transition: transform 0.22s cubic-bezier(0.4,0,0.2,1)` and `will-change: transform` from the wrapper inline style block in `wrapContent`.
- Where `scrollTop` is set in container mode (introduced in U2), use `el.scrollTop = n` directly, not `el.scrollTo({ behavior: "smooth" })`. Defensive: explicitly set `scroll-behavior: auto` on the container via a class to override site CSS.
- Audit `goToPage` for any other animation entry points and remove.

**Patterns to follow:**

- Existing `wrapContent` style block — drop just the two properties, keep the rest.

**Test scenarios:**

- Happy path: load a long article (e.g., a Wikipedia article), press `ArrowRight`, observe the next page is shown with no visible motion (no smearing/blur, no perceptible animation frame).
- Edge case: hold `ArrowRight` to fire many `keydown` events; pages advance one-per-press without queued animation lag.
- Edge case: site CSS sets `scroll-behavior: smooth` on `:root` — extension still produces an instant jump.

**Verification:**

- Visual: page change is a cut, not a slide. Confirmed by stepping forward/back with arrows on at least three reference pages (long article, docs page, news index).
- No `transition: transform` or `scroll-behavior: smooth` strings remain reachable from the pagination code path.

---

- U2. **Container detection and `container` pagination mode**

**Goal:** Detect the dominant scrollable region of the page and paginate that region by driving its `scrollTop`, instead of wrapping the whole body in a transform. This is the load-bearing compatibility fix for feeds and virtual-scroll surfaces.

**Requirements:** R2, R3, R6.

**Dependencies:** U1.

**Files:**

- Modify: `UnScroll/noscroll.js` (introduce `findScrollContainer`, `paginateContainer`, mode dispatch; keep `wrapContent`/`goToPage` as the `whole-page` strategy)
- Modify: `UnScroll/noscroll.css` (utility class to neutralize smooth scroll on the chosen container)
- Test: `docs/test-pages.md` (lifecycle of this file is owned by U8; this unit only references it)

**Approach:**

- Add `findScrollContainer()` that ranks candidates by computed `overflow-y in {auto, scroll}`, `scrollHeight - clientHeight > 200`, viewport coverage, and not being inside `#noscroll-bar`. Returns the best match or `null`.
- Add `paginateContainer(el)` that computes `step = clientHeight - BAR_HEIGHT`, `total = ceil((scrollHeight - clientHeight) / step) + 1`, sets `scrollTop` directly per `goToPage(n)`.
- Switch dispatcher: when site profile is `container` (or heuristic picks container), do **not** call `wrapContent` and do **not** add `noscroll-active` to `<html>`. The host page keeps native scroll architecture.
- Replace the body-level `setInterval(scrollTo(0,0))` with a _targeted_ `wheel` interceptor on the container that translates wheel deltas into `goToPage(±1)` like the current logic, but does not zero out the container scroll between pages.
- Keep the bottom bar attached to `document.body`. Reuse `buildBar`/`updateBar`/`makeBtn`/`getPageNumbers`.

**Technical design:** _(directional)_

```text
findScrollContainer():
    rank = []
    for each <el> in body.querySelectorAll('*'):
        if el.id == 'noscroll-bar' or el.contains(bar): skip
        cs = getComputedStyle(el)
        if cs.overflowY not in ('auto','scroll'): skip
        if el.scrollHeight - el.clientHeight < 200: skip
        rank.push({ el, area: el.clientWidth * el.clientHeight, depth: depthOf(el) })
    return rank.sortBy(area desc, depth asc)[0]?.el ?? null
```

**Patterns to follow:**

- Existing wheel/touch/key handling in `killScrolling` — split it so it can target either `document` (whole-page) or the chosen container (container mode).
- Existing MutationObserver + ResizeObserver in `startMonitor` — point them at the chosen container in container mode.

**Test scenarios:**

- Happy path (feed): twitter.com home — `container` mode picks the primary column; pressing Next advances by one viewport, the timeline keeps loading new tweets, virtualized items render correctly.
- Happy path (docs): a regular blog post — heuristic still falls back to `whole-page`; behavior matches U1's instant-switch refactor.
- Edge case (multi-pane): Discord — heuristic picks the message list. Channel sidebar remains scrollable natively (or, accepted limitation, untouched).
- Edge case (no scrollable container): a short page that fits in viewport — totalPages = 1, bar disabled.
- Edge case (modal open): a sticky modal opens — modal stays in correct position because no transform is on the ancestor.
- Integration: SPA navigation on Twitter/X (Home → Profile → back) — container is re-resolved each time.

**Verification:**

- On twitter.com, scrolling forward 5 pages still produces new tweets; the loading spinner the site shows mid-scroll appears at least once.
- On a Discord channel with 200+ messages, advancing pages renders messages beyond the first batch (DOM contains items not initially rendered).
- `position: fixed` site headers stay glued to the viewport during paging.

---

- U3. **Infinite-scroll feed compatibility shim**

**Goal:** Even when the site's loader is `IntersectionObserver`-based and watching a sentinel near the end of the list, advancing pages must keep triggering loads. In practice this is mostly handled by U2 (driving real `scrollTop`), but some sites need a nudge.

**Requirements:** R2.

**Dependencies:** U2.

**Files:**

- Modify: `UnScroll/noscroll.js` (add `nudgeLoaders` invoked on each page change in container mode)

**Approach:**

- After `scrollTop` is set, briefly set `scrollTop` to `scrollHeight - clientHeight - 1` then back, only when on the last currently-known page and `scrollHeight` has not grown for 1500ms. This pokes IntersectionObservers without visibly moving the user, since the bar has already updated.
- MutationObserver on the chosen container fires `calculatePages` + `updateBar` whenever children change; if total pages grew while the user was on the last page, stay on the last page (now larger).
- Document the hack inline. This is the one place a comment is justified — it explains _why_, not _what_.

**Patterns to follow:**

- Existing MutationObserver in `startMonitor`.

**Test scenarios:**

- Happy path: Mastodon timeline — Next 10 times → at least 3 batches of toots load. The site's "loading more" indicator appears.
- Happy path: Reddit `/r/all` (new Reddit) — Next several times → posts past the initial 25 appear.
- Edge case: a feed at end-of-list (no more content to load) — extension does not loop, does not error, does not add fake pages.
- Edge case: feed loads slowly — bar updates total pages once the new batch arrives, current page remains stable.
- Integration: page count grows monotonically as the user advances; never decreases unless the site itself prunes.

**Verification:**

- Network tab in DevTools shows the site's batch fetch endpoints firing as the user advances.
- Total page indicator on the bar grows over time on a known infinite-scroll feed.

---

- U4. **Reverse pagination mode**

**Goal:** For AI chats and messaging, page 1 is the latest content. New messages appended at the bottom keep the user on page 1 unless they have explicitly navigated.

**Requirements:** R4.

**Dependencies:** U2.

**Files:**

- Modify: `UnScroll/noscroll.js` (`paginateContainerReverse` variant; mode dispatcher; "follow-tail" sticky logic)
- Modify: `UnScroll/popup.html` + `UnScroll/popup.js` (mode picker exposes `reverse` as an option)

**Approach:**

- Coordinate flip: `scrollTopFor(page) = (totalPages - page) * step`, clamped to `[0, max]`.
- "Follow-tail" rule: if `currentPage === 1` and content grows, recompute and re-pin to page 1 (i.e., new bottom). If `currentPage > 1`, stay on the same page (not the same `scrollTop`); the user has explicitly scrolled back through history.
- Heuristic auto-detect: built-in profile match (chat.openai.com, chatgpt.com, claude.ai, gemini.google.com, perplexity.ai, web.telegram.org, discord.com when in a channel, etc.) → reverse. As a backup, on first paint after attach, if container `scrollTop > scrollHeight - clientHeight - 50`, treat as reverse.
- Initial render lands on page 1 (the bottom).

**Patterns to follow:**

- `goToPage` / `calculatePages` shape from current code.

**Test scenarios:**

- Happy path: claude.ai with an existing long conversation — extension lands on the latest message; `Next` (page 2) shows the previous chunk.
- Happy path: stream a new assistant response in ChatGPT while on page 1 — page count grows, user stays pinned to bottom (page 1) without flicker.
- Edge case: user is on page 5 (older history) when a new message streams — they stay on page 5, total grows.
- Edge case: very short conversation that fits in one viewport — totalPages = 1, no flickering, no off-by-one.
- Edge case: user opens the popup, switches mode from `auto` to `forward` on a known reverse site — re-init, page 1 becomes top.
- Integration (SPA): on chatgpt.com, switching from one chat to another via the sidebar — re-init, lands on page 1 (bottom) of the new chat.

**Verification:**

- On a known long ChatGPT conversation, the visible content on page 1 is the last message.
- Streaming a response while on page 1 keeps the latest token visible.
- The popup mode picker reads / writes `reverse` for the site.

---

- U5. **Site profile system + popup mode picker**

**Goal:** A small, durable per-site config: `mode = auto | whole-page | container | reverse | skip`. Defaults driven by a built-in profile table. User overrides via the popup.

**Requirements:** R5, R10.

**Dependencies:** U2, U4 (so the modes the picker offers actually exist).

**Files:**

- Modify: `UnScroll/noscroll.js` (read mode from storage on init, react to storage changes — extending the existing `chrome.storage.onChanged` block)
- Modify: `UnScroll/background.js` (no change required if all mode logic stays in content + popup, but keep DEFAULT_SKIP in sync if profile table moves it)
- Modify: `UnScroll/popup.html` (add a "Mode for this site" dropdown above the existing toggle button)
- Modify: `UnScroll/popup.js` (read/write `siteProfiles` map in `chrome.storage.sync`, default to `auto` per host)

**Approach:**

- Storage shape: `siteProfiles: { [host]: "auto" | "whole-page" | "container" | "reverse" | "skip" }`. `skipSites` stays as-is for backwards compatibility; `skip` mode and `skipSites` membership are kept in sync.
- Mode resolution order on the content side: `siteProfiles[host]` if set and not `auto` → built-in `KNOWN_PROFILES[host]` table → heuristic (container detection + reverse heuristic) → `whole-page`.
- Popup adds a `<select>` rendered when on a recognizable host. Persist on change. Reload current tab on change so the new mode applies cleanly.
- Built-in `KNOWN_PROFILES` lives next to `DEFAULT_SKIP` — initial entries: twitter.com, x.com, reddit.com, mastodon.social, threads.net, instagram.com, linkedin.com, facebook.com (`container`); chatgpt.com, chat.openai.com, claude.ai, gemini.google.com, perplexity.ai (`reverse`); discord.com, web.telegram.org, web.whatsapp.com (`reverse`); youtube.com, docs.google.com etc. (`skip`, matching today's defaults).

**Patterns to follow:**

- Existing skip-list flow in `popup.js` — `loadSkipList` / `saveSkipList` / `chrome.storage.onChanged` listener in `noscroll.js`. Mirror that shape for `siteProfiles`.

**Test scenarios:**

- Happy path: open popup on twitter.com — dropdown shows `container` (from built-in), user picks `whole-page`, page reloads, new mode applies.
- Happy path: open popup on a brand-new site — dropdown shows `auto` and resolves to whatever the heuristic picks.
- Edge case: user picks `skip` from the dropdown — host is added to `skipSites` and the page reloads to a non-Unscrolled state. Picking any other mode removes from `skipSites`.
- Edge case: storage sync arrives from another device while the page is open — `chrome.storage.onChanged` triggers a controlled re-init, not a duplicate bar.
- Integration: settings persist across tabs on the same machine; clearing extension storage falls back to built-in defaults.

**Verification:**

- Popup dropdown reflects stored value, persists across reloads, and applies on next page load.
- `chrome.storage.sync.get` returns a `siteProfiles` map shaped as above.
- Toggle button + skip-list editor still work.

---

- U6. **Lifecycle hardening: SPA nav, listener cleanup, performance**

**Goal:** No leaked listeners, no duplicate bars, no 50ms scrollTo polling, stable re-init across SPA route changes.

**Requirements:** R7, R6 (for the perf-driven jank reduction).

**Dependencies:** U2, U4.

**Files:**

- Modify: `UnScroll/noscroll.js` (replace `setInterval(scrollTo(0,0), 50)` with capture-phase `scroll` handler scoped to the strategy in use; add an explicit `teardown()` that the SPA hook calls before reinit; debounce the SPA reinit to coalesce burst route changes)

**Approach:**

- Introduce `teardown()` that removes all event listeners, observers, intervals, and DOM nodes (`#noscroll-bar`, `#noscroll-wrapper`, `noscroll-active` class). Track listener references in module-scope arrays so removal is exact.
- SPA hook (the IIFE at the bottom of `noscroll.js`) becomes: on `pushState`/`replaceState`/`popstate`/`hashchange`, debounce 250ms, call `teardown()`, then `initialize()`. Today's 600ms `setTimeout` is replaced.
- Drop the 50ms `setInterval` that resets `scrollY`. In whole-page mode, wheel/touch/keys are already intercepted; the only residual scroll comes from anchor jumps and focus shifts. A single `scroll` listener on `window` (capture) that calls `window.scrollTo(0,0)` only when `window.scrollY > 0` is enough.
- `MutationObserver` `subtree: true` on container mode is scoped to the chosen container, not the whole document.

**Patterns to follow:**

- Existing observer wiring in `startMonitor`.

**Test scenarios:**

- Happy path: navigate Twitter Home → Profile → Settings → back. Each transition produces exactly one `#noscroll-bar` in the DOM at any time, no warning in console about removed nodes.
- Happy path: rapid pushState (clicking a feed of links quickly) — debounce coalesces, only the final route reinitializes.
- Edge case: a site that calls `replaceState` 10x/sec for analytics — extension does not reinit on every call.
- Edge case: extension disabled mid-page via popup — `teardown()` runs, page is restored to native scroll.
- Performance: idle CPU usage drops; no 20Hz `scrollTo` work in `chrome://tracing` or DevTools Performance.

**Verification:**

- DevTools "Performance" panel shows no recurring 50ms task originating from `noscroll.js` during idle.
- DOM has exactly one `#noscroll-bar` after any sequence of SPA navigations.
- After disable-on-this-site, `document.documentElement.classList.contains('noscroll-active')` is false and native scroll works.

---

- U7. **Bar polish: direct page input + visual consistency**

**Goal:** Aesthetic and functional pagination bar. Adds a "go to page N" input, tightens visual states for active/disabled, and preserves the current dark theme.

**Requirements:** R8.

**Dependencies:** U1 (so the bar reflects instant-switch behavior).

**Files:**

- Modify: `UnScroll/noscroll.js` (`updateBar` adds a small numeric input; new helper `makePageInput`)
- Modify: `UnScroll/noscroll.css` (optional shared styles if any inline styles get extracted; otherwise no change)

**Approach:**

- Inline numeric input between the page number buttons and the "Page X / Y" readout. Submitting the input (Enter) calls `goToPage(parsedValue)`. Empty/invalid/out-of-range = no-op, brief red flash.
- Hover/active states stay consistent with the current `#4361ee` accent. Disabled buttons keep the 0.3 opacity but lose the `cursor: not-allowed` (browser default is fine).
- Add a small "•" divider between the number block and the input on screens wider than ~600px; collapse on narrow viewports.
- Aria labels on prev/next/first/last/page-N for screen readers.

**Patterns to follow:**

- Existing `makeBtn` factory + inline-style approach (consistent with the rest of the file's no-build philosophy).

**Test scenarios:**

- Happy path: type `5` + Enter on a 12-page article — jumps to page 5 instantly.
- Edge case: type `99` on a 12-page article — clamped to 12, brief visual feedback.
- Edge case: type `abc` — no-op, input clears or shakes.
- Edge case: very narrow viewport (< 480px) — input hides or wraps gracefully without overlapping buttons.
- Accessibility: Tab-cycle through bar focuses prev/next/first/last/input in a sensible order; aria-labels read correctly in screen-reader mode.

**Verification:**

- Bar renders identically to today on a normal-width viewport plus the new input field.
- Direct page jump works for a randomized set of in-range inputs.
- VoiceOver / NVDA announces the buttons by name.

---

- U8. **Test harness: edge-case site catalog + Chrome DevTools recipe**

**Goal:** A durable, repeatable browser-test recipe that exercises the troublesome surfaces. Drives the `ce-test-browser` step in this pipeline and any future regression checks.

**Requirements:** R9.

**Dependencies:** U2, U3, U4, U5, U6, U7. (Verifies the cumulative result.)

**Files:**

- Create: `docs/test-pages.md` (curated list)
- Create: `docs/test-recipes/unscroll-smoke.md` (Chrome DevTools MCP step-by-step)

**Approach:**

- `docs/test-pages.md` groups URLs by category, with the expected mode and what to verify on each:
  - **Long-form static:** en.wikipedia.org/wiki/Anthropic, news.ycombinator.com, a long blog post (mode: `whole-page`; verify instant switch, page math).
  - **Social timeline:** twitter.com/home, x.com/explore, mastodon.social/home, threads.net (mode: `container`; verify feed keeps loading, no broken modals).
  - **Profile pages:** twitter.com/<known-handle>, mastodon.social/@<known-handle> (mode: `container`; verify pinned tweet renders, tabs switch).
  - **Messaging:** web.telegram.org, discord.com/channels/@me, web.whatsapp.com (mode: `reverse`; verify newest message visible on page 1, follow-tail).
  - **AI chats:** chatgpt.com, claude.ai, gemini.google.com, perplexity.ai (mode: `reverse`; verify streaming, follow-tail, conversation switch).
  - **Virtual scroll:** discord.com server channel with 500+ messages, Slack web (mode: `container` or `reverse`; verify items render past first batch).
  - **Skipped (sanity):** youtube.com, docs.google.com, mail.google.com (mode: `skip`; verify extension does nothing).
  - **Edge cases:** a single-screen page (no pagination), a page with multiple `overflow:auto` containers, a page that uses smooth-scroll CSS site-wide.
- `docs/test-recipes/unscroll-smoke.md` lists, for each URL, the exact MCP calls in order: `navigate_page`, `take_snapshot` to verify the bar is mounted, `evaluate_script` to assert mode + page count, `click` Next a few times, `evaluate_script` to assert page advanced, `take_screenshot` to capture the result, `list_console_messages` to confirm no errors. The recipe is meant to be re-run by `ce-test-browser` and by humans.
- Each test row in `docs/test-pages.md` has a short pass/fail checklist a human can use without DevTools.

**Patterns to follow:**

- The verbose verification phrasing already used in this plan (input/action/expected outcome).

**Test scenarios:** _Test expectation: none -- this unit's deliverable is the test catalog itself, not feature behavior. Coverage is exercised by U1–U7's verification steps and by `ce-test-browser` consuming the recipe._

**Verification:**

- `docs/test-pages.md` contains at least 15 rows across the categories above with explicit expected mode + checklist.
- `docs/test-recipes/unscroll-smoke.md` is runnable end-to-end against a freshly loaded extension with no extra context, using only Chrome DevTools MCP tools.
- The `ce-test-browser` step in this pipeline successfully executes at least the "Long-form static" + "Social timeline" + "AI chats" subsets and reports a structured pass/fail per URL.

---

## System-Wide Impact

- **Interaction graph:** content script attaches at `document_start`, observes the chosen container (or document) for size/mutation changes, listens for storage changes, listens for SPA history changes. Background script translates `Alt+Shift+P` into a skip-list mutation. Popup reads/writes both `skipSites` and the new `siteProfiles`. Host page's own scroll listeners and IntersectionObservers are now respected in container mode (this is the key behavioral inversion vs. today).
- **Error propagation:** content script errors are silent today (no telemetry). Add console warnings (not errors) for unrecoverable cases (no body, container disappears mid-flight) so DevTools sessions surface them. The smoke recipe asserts a clean console.
- **State lifecycle risks:** SPA reinit must not leave orphan bars or zombie listeners. `teardown()` is the contract. Storage writes during a reload are debounced from the popup side already.
- **API surface parity:** `chrome.storage.sync` schema gains `siteProfiles`. `skipSites` stays. Extension-internal only — no external consumers.
- **Integration coverage:** browser-driven coverage via Chrome DevTools MCP across at least the categories in U8. Static unit-style tests are not introduced (no build step), but page math (`getPageNumbers`, `paginateContainerReverse` math) is structured as pure functions so they are trivially testable when a test runner is added later.
- **Unchanged invariants:** `Alt+Shift+P` keyboard shortcut, default skip list, popup site enable/disable button, manifest permissions, single content script entry point, no telemetry, MV3 service-worker-as-background.

---

## Risks & Dependencies

| Risk                                                                                                                         | Mitigation                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Container-detection heuristic picks the wrong element (e.g., a tiny overflow:auto sidebar) on an unknown site.               | Built-in `KNOWN_PROFILES` for the heaviest sites; popup override; bias the heuristic toward viewport-area-dominant candidates; fall back to `whole-page` rather than crash. |
| Driving `scrollTop` on a container still misses the site's loader (e.g., loader watches a custom event, not scroll).         | U3 nudge poke at end-of-list. If a specific site needs more, a per-site tweak goes in `KNOWN_PROFILES` later. Documented as a known limitation in `docs/test-pages.md`.     |
| Reverse mode "follow-tail" pins the user on page 1 unexpectedly when they wanted to read older messages.                     | Pin only if `currentPage === 1` _before_ the growth. Any user-initiated nav to a non-1 page disables follow-tail until they go back to page 1.                              |
| `position: fixed` headers/modals still shift due to non-transform reasons (e.g., site uses `transform` itself for parallax). | Out of scope — site's own transform stack is its problem. Document as a known caveat in U8.                                                                                 |
| Removing the 50ms `setInterval` allows native scroll to escape on whole-page mode.                                           | Keep the capture-phase `scroll` listener as a single guardrail; only zero out when `scrollY > 0`.                                                                           |
| Extension disable flow leaves the page in a half-state (overflow:hidden but no bar).                                         | `teardown()` is exhaustive: removes class, removes wrapper, restores `documentElement.style` and `body.style` to a snapshot taken at attach.                                |
| Adding `siteProfiles` to `chrome.storage.sync` and another machine has an older version of the extension.                    | Forward-compat: older versions ignore unknown keys. New version treats missing `siteProfiles` as `{}` and resolves to `auto` everywhere.                                    |
| Per-site selectors in `KNOWN_PROFILES` rot when sites redesign.                                                              | Heuristic is the safety net. Profiles are advisory selectors; if they miss, we fall through to detection.                                                                   |

---

## Documentation / Operational Notes

- Update `docs/store-listing/listing.md` once the smoke recipe passes — call out social/AI-chat/messaging compatibility and instant page switch as new in v3.2.
- README addition: brief paragraph on the four modes and where to set per-site overrides.
- No rollout/monitoring infrastructure (extension is local-only). "Rollout" = bumping `manifest.json` version and submitting to the store after the smoke recipe passes on the canonical site list.

---

## Sources & References

- Related code: `UnScroll/noscroll.js`, `UnScroll/noscroll.css`, `UnScroll/background.js`, `UnScroll/popup.html`, `UnScroll/popup.js`, `UnScroll/manifest.json`.
- External: CSS Transforms 1 spec — containing block rules for transformed ancestors. IntersectionObserver / virtual-scroll library docs (`react-window`, `@tanstack/virtual`).
- Tooling: Chrome DevTools MCP (`mcp__plugin_chrome-devtools-mcp_chrome-devtools__*`) used by `ce-test-browser`.
