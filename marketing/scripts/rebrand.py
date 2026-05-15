#!/usr/bin/env python3
"""Rebrand RePage marketing content to UnScroll."""

from pathlib import Path

SRC = Path("/home/joshi/RePage/marketing")
DST = Path("/home/joshi/UnScroll-Extension/marketing")

REPLACEMENTS = [
    # URLs first (before text substitutions corrupt them)
    (
        "https://chromewebstore.google.com/detail/repage-unscroll-the-inter/bpenhlddapadgmhkijphelpokhaaianm",
        "[CWS_URL_PENDING]",
    ),
    (
        "https://github.com/codycsmith41-a11y/repage",
        "https://github.com/codycsmith41-a11y/UnScroll-Extension",
    ),
    # Account names
    ("repagedev", "unscrolldev"),
    # Brand text (case-sensitive order: exact case first)
    ("RePage – Unscroll the Internet", "UnScroll – Unscroll the Internet"),
    ("RePage — Unscroll the Internet", "UnScroll — Unscroll the Internet"),
    ("RePage", "UnScroll"),
    ("repage", "unscroll"),
    # Taglines
    (
        "Infinite scroll steals your time. RePage gives it back.",
        "Infinite scroll steals your time. UnScroll gives it back.",
    ),
    (
        "Infinite scroll steals your time. UnScroll gives it back.",  # idempotent
        "Infinite scroll steals your time. UnScroll gives it back.",
    ),
]


def rebrand(text: str) -> str:
    for old, new in REPLACEMENTS:
        text = text.replace(old, new)
    return text


files = [
    "reddit-posts.md",
    "hn-post.md",
    "devto-article.md",
    "product-hunt.md",
    "twitter-thread.md",
    "cws-description.md",
]

DST.mkdir(parents=True, exist_ok=True)

for fname in files:
    src_path = SRC / fname
    dst_path = DST / fname
    if not src_path.exists():
        print(f"SKIP (not found): {fname}")
        continue
    original = src_path.read_text()
    rebranded = rebrand(original)
    dst_path.write_text(rebranded)
    repage_count = rebranded.lower().count("repage")
    print(
        f"{'OK' if repage_count == 0 else 'WARN'} {fname} — remaining 'repage': {repage_count}"
    )

print("Done.")
