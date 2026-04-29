# Unscroll edge-case test pages

This catalog drives the smoke recipe in `docs/test-recipes/unscroll-smoke.md`. Each row names the URL, the expected pagination mode, and a short pass/fail checklist a human (or a Chrome DevTools MCP run) can verify without re-deriving requirements.

Mode legend:

- **whole-page**: body wrap + transform translate (static long-form pages)
- **container**: drive the dominant scroll container's `scrollTop` (feeds, virtual scroll)
- **reverse**: like container, but page 1 = newest (chats, messaging)
- **skip**: extension takes no action

---

## 1. Long-form static (whole-page)

| URL                                                    | Expected mode | Pass criteria                                                                                                      |
| ------------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------ |
| https://en.wikipedia.org/wiki/Anthropic                | whole-page    | Bar mounts. Right arrow advances pages instantly (no slide). Page count > 3. End jumps to last page; Home returns. |
| https://news.ycombinator.com/                          | whole-page    | Bar mounts. Page count typically 1-2. Right arrow no-op past last page.                                            |
| https://lwn.net/Articles/916118/ (or any long article) | whole-page    | Bar mounts. Direct page input jumps.                                                                               |

**Verify:** no transform animation visible; pages cut.

---

## 2. Social timelines (container)

| URL                          | Expected mode        | Pass criteria                                                                                                                                                           |
| ---------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| https://twitter.com/home     | container (built-in) | Bar mounts. Status reads "container mode (built-in)". Press Next 5x — new tweets keep loading; total page count grows. Profile pictures, fixed top nav remain in place. |
| https://x.com/explore        | container (built-in) | Same as above. Modal "What's happening" overlays render at correct viewport position.                                                                                   |
| https://www.reddit.com/      | container (built-in) | New Reddit feed: Next advances by viewport, additional posts load past initial 25.                                                                                      |
| https://mastodon.social/home | container (built-in) | Toot feed advances; loading spinner visible mid-scroll. Reply modal renders correctly.                                                                                  |
| https://www.threads.net/     | container (built-in) | Threads feed loads more posts on advance.                                                                                                                               |

**Verify:** site-issued network requests for the feed batch endpoint fire in DevTools Network tab as the user advances pages.

---

## 3. Profile / detail pages (container)

| URL                                                     | Expected mode | Pass criteria                                                                                                      |
| ------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------ |
| https://twitter.com/anthropicai (or any active profile) | container     | Pinned tweet visible on page 1 with the profile header above it. Tabs (Tweets / Replies / Media) remain clickable. |
| https://mastodon.social/@Mastodon                       | container     | Profile header sticky behavior holds. Toot list paginates.                                                         |

---

## 4. Messaging / DMs (reverse)

| URL                                   | Expected mode      | Pass criteria                                                                                                                                              |
| ------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| https://web.telegram.org/ (signed-in) | reverse (built-in) | Bar reads "Page 1 / N (newest first)". Page 1 shows the latest message. Page 2 shows the previous chunk. New incoming message keeps user pinned to page 1. |
| https://discord.com/channels/@me (DM) | reverse (built-in) | Same as above. Switching channels reinitializes cleanly (one bar in DOM).                                                                                  |
| https://web.whatsapp.com/             | reverse (built-in) | Latest chat row visible on page 1.                                                                                                                         |

---

## 5. AI chats (reverse)

| URL                                               | Expected mode      | Pass criteria                                                                                                                                                                                        |
| ------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| https://chatgpt.com/ (existing long conversation) | reverse (built-in) | Page 1 = latest assistant message. While streaming a new response, page count grows but user stays on page 1 with newest token visible. Switching chats via sidebar lands on page 1 of the new chat. |
| https://claude.ai/chats/<id>                      | reverse (built-in) | Same as above. Streaming response does not cause flicker.                                                                                                                                            |
| https://gemini.google.com/app                     | reverse (built-in) | Latest turn visible on page 1.                                                                                                                                                                       |
| https://www.perplexity.ai/search/<id>             | reverse (built-in) | Most recent answer visible on page 1; older answers paginate forward (toward older).                                                                                                                 |

**Verify:** while on page 5 (older history) and a new message streams, user stays on page 5 — total grows but currentPage does not change.

---

## 6. Virtual-scroll heavy (container or reverse)

| URL                                                | Expected mode      | Pass criteria                                                                                           |
| -------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------- |
| Discord channel with 500+ messages                 | reverse (built-in) | Items beyond initial render appear when paginating. DOM contains messages not present at initial paint. |
| https://app.slack.com/client/<workspace>/<channel> | reverse (built-in) | Messages render past initial batch.                                                                     |

---

## 7. Skipped (sanity check)

| URL                                          | Expected mode | Pass criteria                                   |
| -------------------------------------------- | ------------- | ----------------------------------------------- |
| https://www.youtube.com/                     | skip          | No bar in DOM. Native scroll works.             |
| https://docs.google.com/document/d/<id>/edit | skip          | No bar in DOM. Document interaction unaffected. |
| https://mail.google.com/mail/u/0/#inbox      | skip          | No bar in DOM.                                  |
| https://www.figma.com/file/<id>              | skip          | No bar in DOM.                                  |

---

## 8. Edge cases

| Case                                               | URL or repro                                                   | Pass criteria                                                                                          |
| -------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Single-screen page (no pagination)                 | a tiny static page that fits in viewport                       | Bar mounts only when total > 1 (acceptable: bar shows "Page 1 / 1" but disabled prev/next). No errors. |
| Multiple `overflow:auto` containers                | a Discord page with sidebar + main + thread                    | Heuristic picks the main message list. Sidebar and thread panels remain natively scrollable.           |
| Site CSS sets `scroll-behavior: smooth` site-wide  | Reddit                                                         | Page change is still instant — `noscroll-container-target` class overrides.                            |
| Site uses `transform` on its own root for parallax | rare, e.g., some marketing sites                               | Modals may shift slightly. Documented limitation.                                                      |
| SPA route bursts (rapid navigation)                | Twitter clicking quickly between Home, Notifications, Messages | Exactly one `#noscroll-bar` in DOM after the burst. Debounce coalesces.                                |
| Disable mid-page via popup                         | any site                                                       | Bar disappears, page returns to native scroll, no leftover overflow:hidden.                            |
| Storage sync from another machine                  | change `siteProfiles` from devtools console of one tab         | Other tabs reinit on the change without duplicating bar.                                               |

---

## How to read this catalog

- The first time a row passes, mark a tick in a local notes file. The catalog itself is not state — re-run any time.
- A failure on a row in section 1 is a regression in pagination math or motion handling.
- A failure in section 2 or 6 is a container-mode regression (likely R2/R3).
- A failure in section 4 or 5 is a reverse-mode regression (likely R4).
- A failure in section 7 is a skip-list regression.
- A failure in section 8 is usually a lifecycle issue (R7) or a heuristic edge case.

When a new troublesome site appears in the wild, add a row to the most appropriate section with the expected mode and the pass criteria. The Chrome DevTools recipe will pick it up automatically.
