# Unscroll smoke recipe (Chrome DevTools MCP)

Runnable end-to-end against a freshly-loaded Unscroll extension. Consumed by `ce-test-browser` and by humans driving Chrome DevTools MCP directly.

The recipe assumes:

- The Unscroll-Extension repo is checked out at `/home/joshi/UnScroll-Extension/`
- The extension at `UnScroll/` is loaded in the browser as an unpacked extension
- Chrome DevTools MCP tools are available under `mcp__plugin_chrome-devtools-mcp_chrome-devtools__*`
- The browser is signed into accounts where the test URL needs auth (Twitter/X, ChatGPT, etc.) — when not signed in, the corresponding rows are reported as "skipped: auth required"

---

## Tool calls in order

For each URL in `docs/test-pages.md`, run this sequence. Replace `<URL>` and `<expected_mode>` with the row's values.

```text
1. navigate_page({ url: "<URL>" })
2. wait_for({ ms: 1500 })                                 // give SPA + content script time
3. take_snapshot()                                        // structural view
4. evaluate_script({
     function: "() => ({
       hasBar: !!document.getElementById('noscroll-bar'),
       totalPages: (document.getElementById('noscroll-bar') || {}).dataset?.total ?? null,
       readout: document.querySelector('#noscroll-bar span:last-child')?.textContent,
       isReverse: /newest first/.test(document.querySelector('#noscroll-bar span:last-child')?.textContent || ''),
       hasContainerClass: !!document.querySelector('.noscroll-container-target'),
       hasWrapper: !!document.getElementById('noscroll-wrapper'),
       isSkipped: !document.getElementById('noscroll-bar') && !document.documentElement.classList.contains('noscroll-active')
     })"
   })
5. list_console_messages()                                // expect no errors from extension
6. take_screenshot({ filename: "<slug>-page1.png" })
7. // Advance pages
   evaluate_script({
     function: "() => {
       const e = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
       document.dispatchEvent(e);
     }"
   })
8. wait_for({ ms: 400 })
9. evaluate_script({
     function: "() => document.querySelector('#noscroll-bar span:last-child')?.textContent"
   })
   // Expect: 'Page 2 / N' (or for reverse mode: 'Page 2 / N (newest first)')
10. // Repeat steps 7-9 four more times for feeds (verify content keeps loading)
11. take_screenshot({ filename: "<slug>-page5.png" })
12. // Jump to last page
    evaluate_script({
      function: "() => {
        const e = new KeyboardEvent('keydown', { key: 'End', bubbles: true });
        document.dispatchEvent(e);
      }"
    })
13. wait_for({ ms: 400 })
14. take_screenshot({ filename: "<slug>-last.png" })
15. list_console_messages()                               // final error check
```

---

## Per-section assertions

### Section 1 — Long-form static (whole-page)

```text
assert hasBar === true
assert hasWrapper === true            // body was wrapped
assert hasContainerClass === false    // not container mode
assert isReverse === false
assert totalPages > 1                 // for the long-article URLs
assert console.errors === 0
```

### Section 2 — Social timelines (container)

```text
assert hasBar === true
assert hasWrapper === false            // body was NOT wrapped
assert hasContainerClass === true      // a container was promoted
assert isReverse === false
// after pressing Next 5x:
assert totalPages_after > totalPages_before    // new content loaded
assert console.errors === 0
```

### Section 3 — Profile pages (container)

Same assertions as Section 2.

### Section 4 — Messaging (reverse)

```text
assert hasBar === true
assert hasContainerClass === true
assert isReverse === true              // readout includes 'newest first'
// page 1 == newest:
assert visibleText_page1 contains the most recent timestamp / message
```

### Section 5 — AI chats (reverse)

Same assertions as Section 4 plus:

```text
// trigger a streaming response (manually or via prompt input):
//  while streaming:
assert currentPage stays at 1
assert totalPages_after >= totalPages_before
```

### Section 6 — Virtual-scroll (container/reverse per row)

```text
// before paginating:
record initial DOM child count of the chosen container
// after pressing Next 10x:
assert new DOM children appeared (count grew)
```

### Section 7 — Skipped

```text
assert hasBar === false
assert isSkipped === true
assert document.documentElement.classList.contains('noscroll-active') === false
```

### Section 8 — Edge cases

Run case-by-case; assertions are inline in `docs/test-pages.md` "Pass criteria" column.

---

## Reporting format

For each URL, emit one structured result:

```json
{
  "url": "<URL>",
  "expected_mode": "container",
  "observed_mode": "container",
  "result": "pass" | "fail" | "skipped",
  "reason": "auth required" | "container did not mount" | "...",
  "screenshots": ["<slug>-page1.png", "<slug>-page5.png", "<slug>-last.png"],
  "console_errors": []
}
```

Aggregate the results across the catalog and emit a summary at the end:

```text
Total: 30
Passed: 24
Failed: 2  (twitter.com/home: container missed primary column,
            claude.ai: streaming response broke follow-tail)
Skipped: 4 (auth required: chatgpt.com, gemini.google.com,
            web.whatsapp.com, app.slack.com)
```

---

## Failure triage hints

| Symptom                                                                          | Likely root cause                                                             | Where to fix                                                           |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `hasBar === false` on a non-skip URL                                             | Content script did not attach (CSP block, document_start race)                | `noscroll.js` `boot()` / SPA hook                                      |
| `hasWrapper === true` on a container URL                                         | Mode resolution picked whole-page even though host is in `KNOWN_PROFILES`     | `noscroll.js` `resolveMode` / `KNOWN_PROFILES`                         |
| Total pages stays flat across Next on a feed URL                                 | Container picked is not the feed (sidebar etc.), or site loader not firing    | `findScrollContainer` heuristic; consider per-site selector in profile |
| `isReverse === false` on a chat URL                                              | `KNOWN_PROFILES` missing the host, or override is `auto` and detection failed | `KNOWN_PROFILES` table                                                 |
| Console errors include "Cannot read properties of null (reading 'scrollHeight')" | Container disappeared mid-flight (SPA reroute)                                | `recomputeContainer` / teardown ordering                               |
| Two `#noscroll-bar` in DOM after navigation                                      | SPA debounce too short or teardown skipped                                    | `SPA_DEBOUNCE_MS` / `teardown()`                                       |
| Visible animation between pages                                                  | A `transition` snuck back into the path                                       | grep noscroll.js / noscroll.css for `transition`                       |

---

## Manual smoke (no MCP)

When MCP is unavailable, the catalog can be exercised by hand:

1. Load the unpacked extension at `UnScroll/`.
2. For each URL in `docs/test-pages.md`, open it in a tab.
3. Verify the bar mounts (or correctly does not, for skip rows).
4. Press Right Arrow 5 times. Verify the page indicator advances and content updates.
5. Press End to jump to the last page.
6. Open DevTools Console. Verify no errors from `noscroll.js`.
7. Spot-check the Pass criteria column.

Re-run before each Chrome Web Store submission.
