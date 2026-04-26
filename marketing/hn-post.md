# Hacker News: Show HN post

# Account: unscrolldev (needs ~7 days of karma before Show HN is unlocked)

# Submit at: https://news.ycombinator.com/submit

## Title (<=80 chars)

Show HN: UnScroll, turn infinite scroll into numbered pages on any site

## URL

[CWS_URL_PENDING]

## Text

UnScroll is a Chrome MV3 content script that replaces infinite scroll with numbered pagination on any website. Works on Reddit, Twitter, YouTube, Wikipedia, Gmail, ChatGPT, everything.

The motivation: in 1965 screens averaged 1.2 hrs/day. In 2024 it is 7+ hrs. That is not content quality. It is interface design. Infinite scroll (2006), algorithmic feeds (2012), autoplay (2013), short-form loops (2016) each removed a stopping point. When platforms switched from paginated feeds to infinite scroll, session metrics jumped. NBC saw +30% mobile pageviews, Quartz saw +50% stories/session (Roselli 2015). A 2025 study in Marketing Theory (Hoang & Lascaux) found this drives "automated" consumption where deliberate use is displaced by reflex. UnScroll puts the stopping points back.

Technical notes for HN:

- Closed Shadow DOM bar (invisible to page JS and site CSS)
- Patches history.pushState/replaceState for SPA re-init
- 15+ site-specific scroll container handlers (ytd-app, #scrollview, bodyScroll etc.)
- Sub-scroll detection with width-aware rendering (< 220px = arrows-only)
- Form-typing guard walks full DOM tree before intercepting Z/X shortcuts
- MutationObserver-based autoplay blocking

~2,650 lines, zero dependencies, Manifest V3. Source on GitHub: https://github.com/codycsmith41-a11y/UnScroll-Extension

Also includes greyscale mode, disable autoplay, mute notification badges, hide like counts and all the other levers that make the interface less engineered to hold attention.
