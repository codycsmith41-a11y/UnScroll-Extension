# Chrome Web Store — Screenshots Specification

## Technical Requirements

- **Dimensions:** 1280×800 px (recommended) or 640×400 px
- **Format:** JPEG or 24-bit PNG (no alpha channel)
- **Count:** Minimum 1, maximum 5
- **Device frames:** Optional — use bare screenshots for clarity
- **Text overlays:** Permitted; keep legible at thumbnail size (200×125 px)

---

## Screenshot 1 — Pagination Bar on Reddit (Hero)

**Filename:** `screenshot-01-reddit-pagination.png`  
**Content:**
- Reddit homepage (r/popular or r/programming) with the UnScroll nav bar visible at the bottom
- Nav bar shows: `‹ 1 2 3 4 5 … 47 ›` with page 1 active/highlighted
- Full browser viewport — no browser chrome, just the page
- Caption overlay (bottom-left, white on dark pill): **"Numbered pages on every site"**

**Purpose:** Immediately communicates the core value proposition.

---

## Screenshot 2 — Popup UI

**Filename:** `screenshot-02-popup.png`  
**Content:**
- UnScroll popup open over a webpage (blurred/neutral background)
- Popup shows: site status indicator, enable/disable toggle, keyboard shortcuts reference (Z/X, arrows)
- Disabled sites list section visible
- Caption overlay: **"One-click control per domain"**

**Purpose:** Shows the popup UI and per-site disable functionality.

---

## Screenshot 3 — Sub-Scroll Containers

**Filename:** `screenshot-03-sub-scroll.png`  
**Content:**
- Wikipedia article page showing both the main page nav bar AND a separate nav bar on a sidebar/TOC panel
- Both nav bars simultaneously visible
- Caption overlay: **"Sub-scroll containers get their own bar"**

**Purpose:** Differentiates UnScroll from simpler tools — handles nested scrollable areas.

---

## Screenshot 4 — Greyscale + Feature Toggles

**Filename:** `screenshot-04-greyscale.png`  
**Content:**
- Split-screen or side-by-side: left half full colour (Twitter/X feed), right half same feed in greyscale
- UnScroll popup partially visible showing the Greyscale toggle enabled
- Caption overlay: **"Greyscale mode — less stimulating"**

**Purpose:** Demonstrates the wellbeing features beyond pagination.

---

## Screenshot 5 — Before / After Comparison

**Filename:** `screenshot-05-before-after.png`  
**Content:**
- Left half labelled "Before": endless infinite scroll arrow / spinner at bottom of a feed
- Right half labelled "After": clean UnScroll pagination bar `‹ 1 2 3 … 47 ›`
- Bold headline centred: **"Stop scrolling. Start reading."**
- Background: neutral grey or dark brand colour

**Purpose:** Visual summary for users scanning the store listing quickly.

---

## Promotional Images (Optional but Recommended)

### Small Promo Tile — 440×280 px

**Filename:** `promo-small-440x280.png`  
**Content:**
- UnScroll wordmark centred
- Tagline below: *"Infinite scroll steals your time. UnScroll gives it back."*
- Dark background (#1a1a2e or similar)
- Pagination bar `‹ 1 2 3 … 47 ›` as decorative element

### Large Promo Tile — 920×680 px

**Filename:** `promo-large-920x680.png`  
**Content:**
- Same as small tile with more breathing room
- Add bullet points for 3 key features: Pagination · Keyboard Shortcuts · Privacy

### Marquee — 1400×560 px

**Filename:** `promo-marquee-1400x560.png`  
**Content:**
- Wide landscape format
- Left: extension screenshot (popup or pagination bar)
- Right: headline + tagline + 3 feature bullets

---

## Icon Requirements

| Size | Filename | Status |
|------|----------|--------|
| 128×128 | icon128.png | **Required** — generate from unscroll.png |
| 48×48  | icon48.png  | Recommended |
| 32×32  | icon32.png  | Recommended |
| 16×16  | icon16.png  | Recommended |

Current asset: `UnScroll/unscroll.png` (96×96). Upscale/downscale to required sizes.  
CWS upload UI requires a separate 128×128 icon — do not rely on manifest icons alone.
