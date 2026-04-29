(function () {
  "use strict";

  var DEFAULT_SKIP = [
    "youtube.com",
    "docs.google.com",
    "sheets.google.com",
    "slides.google.com",
    "drive.google.com",
    "mail.google.com",
    "calendar.google.com",
    "meet.google.com",
    "maps.google.com",
    "figma.com",
    "codepen.io",
    "codesandbox.io",
  ];

  // Built-in mode hints. Heuristic still runs when host is missing
  // here, and explicit user overrides win over this table.
  var KNOWN_PROFILES = {
    "twitter.com": "container",
    "x.com": "container",
    "reddit.com": "container",
    "old.reddit.com": "whole-page",
    "mastodon.social": "container",
    "threads.net": "container",
    "instagram.com": "container",
    "linkedin.com": "container",
    "facebook.com": "container",
    "bsky.app": "container",
    "chatgpt.com": "reverse",
    "chat.openai.com": "reverse",
    "claude.ai": "reverse",
    "gemini.google.com": "reverse",
    "perplexity.ai": "reverse",
    "discord.com": "reverse",
    "web.telegram.org": "reverse",
    "web.whatsapp.com": "reverse",
    "app.slack.com": "reverse",
  };

  var BAR_HEIGHT = 56;
  var CHECK_INTERVAL = 2000;
  var SCROLL_COOLDOWN = 400;
  var SCROLL_THRESHOLD = 80;
  var SPA_DEBOUNCE_MS = 250;
  var INIT_DELAY_MS = 500;

  // Strategy state
  var mode = "auto"; // resolved: whole-page | container | reverse
  var resolvedMode = null; // post-resolution mode actually used
  var container = null; // chosen scroll container in container/reverse mode
  var wrapper = null; // body wrap node in whole-page mode
  var isInitialized = false;
  var attached = false;

  var currentPage = 1;
  var totalPages = 1;
  var stepHeight = 0;
  var contentHeight = 0;
  var followTail = true; // reverse mode: stay pinned to newest
  var lastScrollTime = 0;
  var scrollAccumulator = 0;
  var lastGrowthAt = 0;
  var lastKnownScrollH = 0;

  // Listener/observer registry for clean teardown
  var listeners = []; // { target, type, fn, opts }
  var observers = [];
  var intervals = [];

  // Pre-attach style snapshot for restore on teardown
  var savedHtmlStyle = null;
  var savedBodyStyle = null;

  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    listeners.push({ target: target, type: type, fn: fn, opts: opts });
  }

  function clearListeners() {
    for (var i = 0; i < listeners.length; i++) {
      var l = listeners[i];
      try {
        l.target.removeEventListener(l.type, l.fn, l.opts);
      } catch (e) {}
    }
    listeners = [];
  }

  function clearObservers() {
    for (var i = 0; i < observers.length; i++) {
      try {
        observers[i].disconnect();
      } catch (e) {}
    }
    observers = [];
  }

  function clearIntervals() {
    for (var i = 0; i < intervals.length; i++) {
      try {
        clearInterval(intervals[i]);
      } catch (e) {}
    }
    intervals = [];
  }

  // ---------------------------------------------------------------
  // Mode resolution
  // ---------------------------------------------------------------

  function hostKey() {
    var host = window.location.hostname || "";
    return host.replace(/^www\./, "");
  }

  function readSettings(callback) {
    chrome.storage.sync.get(
      { skipSites: null, siteProfiles: {} },
      function (data) {
        var skipList =
          data.skipSites === null ? DEFAULT_SKIP.slice() : data.skipSites;
        callback({
          skipSites: skipList,
          siteProfiles: data.siteProfiles || {},
        });
      },
    );
  }

  function isSkipped(host, skipList) {
    for (var i = 0; i < skipList.length; i++) {
      if (host.indexOf(skipList[i]) !== -1) {
        return true;
      }
    }
    return false;
  }

  function resolveMode(host, profiles) {
    if (profiles && profiles[host] && profiles[host] !== "auto") {
      return profiles[host];
    }
    if (KNOWN_PROFILES[host]) {
      return KNOWN_PROFILES[host];
    }
    return "auto";
  }

  // ---------------------------------------------------------------
  // Container detection
  // ---------------------------------------------------------------

  function isElementInBar(el) {
    while (el) {
      if (el.id === "noscroll-bar") {
        return true;
      }
      el = el.parentNode;
    }
    return false;
  }

  function findScrollContainer() {
    if (!document.body) {
      return null;
    }
    var best = null;
    var bestScore = 0;
    var nodes = document.body.querySelectorAll("*");
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var vpArea = vw * vh;

    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (isElementInBar(el)) {
        continue;
      }
      var cs;
      try {
        cs = window.getComputedStyle(el);
      } catch (e) {
        continue;
      }
      var oy = cs.overflowY;
      if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") {
        continue;
      }
      var sh = el.scrollHeight,
        ch = el.clientHeight;
      if (sh - ch < 200) {
        continue;
      }
      var rect = el.getBoundingClientRect();
      if (rect.width < vw * 0.3 || rect.height < vh * 0.3) {
        continue;
      }
      var area = rect.width * rect.height;
      var coverage = area / vpArea;
      // Prefer larger coverage and larger absolute scrollable distance
      var score = coverage * 100 + Math.log(sh - ch);
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }
    return best;
  }

  function detectReverseFromContainer(el) {
    if (!el) {
      return false;
    }
    var max = el.scrollHeight - el.clientHeight;
    if (max < 200) {
      return false;
    }
    return el.scrollTop > max - 50;
  }

  // ---------------------------------------------------------------
  // Pagination math
  // ---------------------------------------------------------------

  function recomputeWholePage() {
    stepHeight = window.innerHeight - BAR_HEIGHT;
    if (stepHeight < 100) {
      stepHeight = 400;
    }
    if (wrapper) {
      contentHeight = wrapper.scrollHeight;
    } else {
      contentHeight = Math.max(
        document.body.scrollHeight || 0,
        document.documentElement.scrollHeight || 0,
      );
    }
    if (contentHeight <= stepHeight) {
      totalPages = 1;
    } else {
      totalPages = Math.ceil(contentHeight / stepHeight);
    }
    if (totalPages < 1) {
      totalPages = 1;
    }
    if (currentPage > totalPages) {
      currentPage = totalPages;
    }
  }

  function recomputeContainer() {
    if (!container) {
      return;
    }
    // The pagination bar is fixed at the bottom of the viewport and
    // overlaps the container's last BAR_HEIGHT pixels. Subtracting
    // here keeps every page-sized jump aligned with the actually-
    // visible content area, otherwise the last 56px of each page
    // hides under the bar.
    stepHeight = container.clientHeight - BAR_HEIGHT;
    if (stepHeight < 100) {
      stepHeight = 400;
    }
    var sh = container.scrollHeight;
    contentHeight = sh;
    var maxScroll = sh - container.clientHeight;
    if (maxScroll <= 0) {
      totalPages = 1;
    } else {
      totalPages = Math.ceil(maxScroll / stepHeight) + 1;
    }
    if (totalPages < 1) {
      totalPages = 1;
    }
    if (currentPage > totalPages) {
      currentPage = totalPages;
    }
    // Track growth so the loader nudge can decide when to poke
    if (sh > lastKnownScrollH) {
      lastKnownScrollH = sh;
      lastGrowthAt = Date.now();
    }
  }

  function maxScrollOf(el) {
    return Math.max(0, el.scrollHeight - el.clientHeight);
  }

  // ---------------------------------------------------------------
  // Page navigation per strategy
  // ---------------------------------------------------------------

  function goToPageWholePage(page) {
    if (page < 1) {
      page = 1;
    }
    if (page > totalPages) {
      page = totalPages;
    }
    currentPage = page;
    if (wrapper) {
      var offset = (currentPage - 1) * stepHeight;
      var maxOffset = contentHeight - stepHeight;
      if (maxOffset < 0) {
        maxOffset = 0;
      }
      if (offset > maxOffset) {
        offset = maxOffset;
      }
      wrapper.style.transform = "translateY(-" + offset + "px)";
    }
    window.scrollTo(0, 0);
    updateBar();
  }

  function goToPageContainer(page) {
    if (!container) {
      return;
    }
    if (page < 1) {
      page = 1;
    }
    if (page > totalPages) {
      page = totalPages;
    }
    currentPage = page;
    var max = maxScrollOf(container);
    var target = (currentPage - 1) * stepHeight;
    if (target > max) {
      target = max;
    }
    container.scrollTop = target;
    updateBar();
    nudgeLoaders();
  }

  function goToPageReverse(page) {
    if (!container) {
      return;
    }
    if (page < 1) {
      page = 1;
    }
    if (page > totalPages) {
      page = totalPages;
    }
    currentPage = page;
    followTail = currentPage === 1;
    var max = maxScrollOf(container);
    var target = max - (currentPage - 1) * stepHeight;
    if (target < 0) {
      target = 0;
    }
    if (target > max) {
      target = max;
    }
    container.scrollTop = target;
    updateBar();
    if (currentPage === totalPages) {
      nudgeLoaders();
    }
  }

  function goToPage(page) {
    if (resolvedMode === "container") {
      return goToPageContainer(page);
    }
    if (resolvedMode === "reverse") {
      return goToPageReverse(page);
    }
    return goToPageWholePage(page);
  }

  // ---------------------------------------------------------------
  // Loader nudge: in container/reverse mode, sites use scroll-based
  // IntersectionObservers near the end of the list to fetch the next
  // batch. Driving scrollTop usually fires that path naturally, but a
  // brief poke at scrollHeight - 1 catches sites that watch only the
  // exact "near-bottom" sentinel and missed our jump.
  // ---------------------------------------------------------------
  function nudgeLoaders() {
    if (!container) {
      return;
    }
    var atForwardEdge =
      resolvedMode === "container" && currentPage === totalPages;
    var atReverseEdge =
      resolvedMode === "reverse" && currentPage === totalPages; // top
    if (!atForwardEdge && !atReverseEdge) {
      return;
    }
    var idleMs = Date.now() - lastGrowthAt;
    if (idleMs < 1500) {
      return;
    }
    var savedTop = container.scrollTop;
    var max = maxScrollOf(container);
    if (max <= 0) {
      return;
    }
    container.scrollTop = max - 1;
    setTimeout(function () {
      // Restore so the user does not visibly move; bar already shows
      // the right page, which is what matters.
      if (!container) {
        return;
      }
      container.scrollTop = savedTop;
    }, 60);
  }

  // ---------------------------------------------------------------
  // Wheel / touch / keyboard handling
  // ---------------------------------------------------------------

  function inEditableTarget(e) {
    var t = e.target;
    if (!t) {
      return false;
    }
    var tag = (t.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return true;
    }
    if (t.isContentEditable) {
      return true;
    }
    return false;
  }

  function handleWheel(e) {
    if (e.target && e.target.closest && e.target.closest("#noscroll-bar")) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    var now = Date.now();
    var delta = e.deltaY;

    if (now - lastScrollTime > SCROLL_COOLDOWN) {
      scrollAccumulator = 0;
    }
    lastScrollTime = now;
    scrollAccumulator += delta;

    var adaptiveThreshold = Math.abs(delta) < 20 ? 30 : SCROLL_THRESHOLD;
    if (scrollAccumulator > adaptiveThreshold) {
      scrollAccumulator = 0;
      goToPage(currentPage + 1);
    } else if (scrollAccumulator < -adaptiveThreshold) {
      scrollAccumulator = 0;
      goToPage(currentPage - 1);
    }
  }

  function stopEvent(e) {
    if (e.target && e.target.closest && e.target.closest("#noscroll-bar")) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }

  function handleKeys(e) {
    if (inEditableTarget(e)) {
      return;
    }
    var key = e.key || "";

    if (
      key === "ArrowRight" ||
      key === "PageDown" ||
      key === "ArrowDown" ||
      key === " "
    ) {
      e.preventDefault();
      e.stopPropagation();
      goToPage(currentPage + 1);
      return;
    }
    if (key === "ArrowLeft" || key === "PageUp" || key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      goToPage(currentPage - 1);
      return;
    }
    if (key === "Home") {
      e.preventDefault();
      e.stopPropagation();
      goToPage(1);
      return;
    }
    if (key === "End") {
      e.preventDefault();
      e.stopPropagation();
      goToPage(totalPages);
      return;
    }
  }

  function attachInputHandlers() {
    if (resolvedMode === "whole-page") {
      // Whole-page: intercept document-level wheel/touch and keep
      // the page pinned at (0, 0). The 50ms scrollTo polling that
      // shipped earlier is replaced by a single capture-phase
      // listener that only fires when the page actually drifted.
      on(document, "wheel", handleWheel, { passive: false, capture: true });
      on(document, "touchmove", stopEvent, { passive: false, capture: true });
      on(
        window,
        "scroll",
        function () {
          if (window.scrollY !== 0 || window.scrollX !== 0) {
            window.scrollTo(0, 0);
          }
        },
        { capture: true },
      );
    } else {
      // Container modes: route wheel through our handler but only
      // when the wheel event happens inside our container or its
      // ancestors. The site's other scroll regions keep working.
      on(container, "wheel", handleWheel, { passive: false, capture: false });
    }
    on(document, "keydown", handleKeys, { capture: true });

    // Touch swipe is universal: works on body whether we paginate
    // body or a container.
    var touchStartY = 0;
    var touchHandled = false;
    on(
      document,
      "touchstart",
      function (e) {
        if (e.target && e.target.closest && e.target.closest("#noscroll-bar")) {
          return;
        }
        if (e.touches && e.touches.length === 1) {
          touchStartY = e.touches[0].clientY;
          touchHandled = false;
        }
      },
      { passive: true, capture: true },
    );

    on(
      document,
      "touchend",
      function (e) {
        if (touchHandled) {
          return;
        }
        if (e.changedTouches && e.changedTouches.length === 1) {
          var dy = touchStartY - e.changedTouches[0].clientY;
          if (Math.abs(dy) > 50) {
            touchHandled = true;
            goToPage(currentPage + (dy > 0 ? 1 : -1));
          }
        }
      },
      { passive: true, capture: true },
    );
  }

  // ---------------------------------------------------------------
  // Bar UI
  // ---------------------------------------------------------------

  function buildBar() {
    var existing = document.getElementById("noscroll-bar");
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    var barEl = document.createElement("div");
    barEl.id = "noscroll-bar";
    barEl.setAttribute("role", "navigation");
    barEl.setAttribute("aria-label", "Unscroll pagination");
    barEl.setAttribute(
      "style",
      "position: fixed !important;" +
        "bottom: 0 !important;" +
        "left: 0 !important;" +
        "width: 100vw !important;" +
        "height: " +
        BAR_HEIGHT +
        "px !important;" +
        "min-height: " +
        BAR_HEIGHT +
        "px !important;" +
        "max-height: " +
        BAR_HEIGHT +
        "px !important;" +
        "background: #1a1a2e !important;" +
        "display: flex !important;" +
        "flex-direction: row !important;" +
        "justify-content: center !important;" +
        "align-items: center !important;" +
        "gap: 6px !important;" +
        "z-index: 2147483647 !important;" +
        "border-top: 2px solid #4361ee !important;" +
        "font-family: -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif !important;" +
        "box-shadow: 0 -4px 20px rgba(0,0,0,0.4) !important;" +
        "padding: 0 10px !important;" +
        "overflow: hidden !important;" +
        "pointer-events: auto !important;",
    );
    document.body.appendChild(barEl);
    updateBar();
  }

  function makeBtn(text, pageNum, isActive, isDisabled, ariaLabel) {
    var btn = document.createElement("button");
    btn.textContent = text;
    btn.setAttribute("type", "button");
    if (ariaLabel) {
      btn.setAttribute("aria-label", ariaLabel);
    }
    if (isActive) {
      btn.setAttribute("aria-current", "page");
    }
    if (isDisabled) {
      btn.setAttribute("aria-disabled", "true");
    }

    var bg = isActive ? "#4361ee" : "#16213e";
    var col = isActive ? "#ffffff" : "#e0e0e0";
    var fw = isActive ? "700" : "500";
    var op = isDisabled ? "0.3" : "1";
    var cur = isDisabled ? "default" : "pointer";

    btn.setAttribute(
      "style",
      "display:inline-block !important;" +
        "padding:7px 14px !important;" +
        "margin:0 !important;" +
        "border:1px solid #4361ee !important;" +
        "background:" +
        bg +
        " !important;" +
        "color:" +
        col +
        " !important;" +
        "border-radius:5px !important;" +
        "cursor:" +
        cur +
        " !important;" +
        "font-size:13px !important;" +
        "font-weight:" +
        fw +
        " !important;" +
        "opacity:" +
        op +
        " !important;" +
        "font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif !important;" +
        "line-height:1.2 !important;" +
        "white-space:nowrap !important;" +
        "min-width:36px !important;" +
        "height:34px !important;" +
        "pointer-events:auto !important;" +
        "position:static !important;" +
        "text-decoration:none !important;" +
        "float:none !important;",
    );

    if (!isDisabled) {
      btn.addEventListener("mouseenter", function () {
        if (!isActive) {
          btn.style.background = "#4361ee";
          btn.style.color = "#fff";
        }
      });
      btn.addEventListener("mouseleave", function () {
        if (!isActive) {
          btn.style.background = bg;
          btn.style.color = col;
        }
      });
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        goToPage(pageNum);
      });
    }
    return btn;
  }

  function makePageInput() {
    var input = document.createElement("input");
    input.type = "number";
    input.min = "1";
    input.max = String(totalPages);
    input.value = String(currentPage);
    input.setAttribute("aria-label", "Go to page");
    input.setAttribute(
      "style",
      "width:54px !important;" +
        "height:34px !important;" +
        "padding:4px 6px !important;" +
        "margin:0 4px !important;" +
        "background:#0f3460 !important;" +
        "color:#ffffff !important;" +
        "border:1px solid #4361ee !important;" +
        "border-radius:5px !important;" +
        "font-size:12px !important;" +
        "text-align:center !important;" +
        "font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif !important;" +
        "outline:none !important;",
    );
    function commit() {
      var n = parseInt(input.value, 10);
      if (!isFinite(n)) {
        flashInvalid(input);
        input.value = String(currentPage);
        return;
      }
      if (n < 1) {
        n = 1;
      }
      if (n > totalPages) {
        n = totalPages;
      }
      goToPage(n);
    }
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        commit();
        input.blur();
      }
    });
    input.addEventListener("blur", commit);
    // Stop bubbling so document keydown handler does not paginate
    // while the user is typing the page number.
    input.addEventListener("keyup", function (e) {
      e.stopPropagation();
    });
    return input;
  }

  function flashInvalid(el) {
    var orig = el.style.borderColor;
    el.style.borderColor = "#ff6464";
    setTimeout(function () {
      el.style.borderColor = orig || "#4361ee";
    }, 350);
  }

  function getPageNumbers(current, total) {
    var pages = [];
    var i;
    if (total <= 9) {
      for (i = 1; i <= total; i++) {
        pages.push(i);
      }
      return pages;
    }
    pages.push(1);
    if (current > 4) {
      pages.push("dots");
    }
    var s = current - 2;
    if (s < 2) {
      s = 2;
    }
    var end = current + 2;
    if (end > total - 1) {
      end = total - 1;
    }
    for (i = s; i <= end; i++) {
      pages.push(i);
    }
    if (current < total - 3) {
      pages.push("dots");
    }
    pages.push(total);
    return pages;
  }

  function updateBar() {
    var barEl = document.getElementById("noscroll-bar");
    if (!barEl) {
      return;
    }
    while (barEl.firstChild) {
      barEl.removeChild(barEl.firstChild);
    }

    barEl.appendChild(
      makeBtn("First", 1, false, currentPage === 1, "First page"),
    );
    barEl.appendChild(
      makeBtn(
        "Prev",
        currentPage - 1,
        false,
        currentPage === 1,
        "Previous page",
      ),
    );

    var pages = getPageNumbers(currentPage, totalPages);
    for (var i = 0; i < pages.length; i++) {
      if (pages[i] === "dots") {
        var d = document.createElement("span");
        d.textContent = "...";
        d.setAttribute(
          "style",
          "color:#666 !important;padding:0 2px !important;font-size:14px !important;",
        );
        barEl.appendChild(d);
      } else {
        barEl.appendChild(
          makeBtn(
            String(pages[i]),
            pages[i],
            pages[i] === currentPage,
            false,
            "Go to page " + pages[i],
          ),
        );
      }
    }
    barEl.appendChild(
      makeBtn(
        "Next",
        currentPage + 1,
        false,
        currentPage === totalPages,
        "Next page",
      ),
    );
    barEl.appendChild(
      makeBtn(
        "Last",
        totalPages,
        false,
        currentPage === totalPages,
        "Last page",
      ),
    );

    if (totalPages > 1) {
      barEl.appendChild(makePageInput());
    }

    var info = document.createElement("span");
    info.textContent =
      "Page " +
      currentPage +
      " / " +
      totalPages +
      (resolvedMode === "reverse" ? " (newest first)" : "");
    info.setAttribute(
      "style",
      "color:#a0a0a0 !important;" +
        "font-size:11px !important;" +
        "font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif !important;" +
        "margin-left:10px !important;" +
        "white-space:nowrap !important;",
    );
    barEl.appendChild(info);
  }

  function showNotice(text) {
    var n = document.createElement("div");
    n.textContent =
      text ||
      "Unscroll active. Scroll, swipe, or use arrow keys to turn pages.";
    n.setAttribute(
      "style",
      "position:fixed !important;top:16px !important;right:16px !important;" +
        "background:rgba(26,26,46,0.95) !important;color:#e0e0e0 !important;" +
        "padding:12px 20px !important;border-radius:8px !important;" +
        "border:1px solid #4361ee !important;z-index:2147483647 !important;" +
        "font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif !important;" +
        "font-size:13px !important;box-shadow:0 4px 20px rgba(0,0,0,0.4) !important;" +
        "max-width:300px !important;",
    );
    document.body.appendChild(n);
    setTimeout(function () {
      n.style.opacity = "0";
      n.style.transition = "opacity 0.5s ease";
      setTimeout(function () {
        if (n.parentNode) {
          n.parentNode.removeChild(n);
        }
      }, 600);
    }, 3000);
  }

  // ---------------------------------------------------------------
  // Whole-page wrap
  // ---------------------------------------------------------------

  function wrapContent() {
    wrapper = document.createElement("div");
    wrapper.id = "noscroll-wrapper";
    while (document.body.firstChild) {
      wrapper.appendChild(document.body.firstChild);
    }
    document.body.appendChild(wrapper);
    wrapper.style.cssText =
      "position: relative !important;" +
      "top: 0 !important;" +
      "left: 0 !important;" +
      "width: 100% !important;" +
      "padding-bottom: " +
      BAR_HEIGHT +
      "px !important;" +
      "transform: translateY(0) !important;";
  }

  function unwrapContent() {
    if (!wrapper || !wrapper.parentNode) {
      wrapper = null;
      return;
    }
    while (wrapper.firstChild) {
      document.body.appendChild(wrapper.firstChild);
    }
    wrapper.parentNode.removeChild(wrapper);
    wrapper = null;
  }

  // ---------------------------------------------------------------
  // Monitor: react to content growth and viewport changes
  // ---------------------------------------------------------------

  function startMonitor() {
    var pollId = setInterval(function () {
      var oldTotal = totalPages;
      if (resolvedMode === "whole-page") {
        recomputeWholePage();
      } else {
        recomputeContainer();
      }
      if (totalPages !== oldTotal) {
        if (resolvedMode === "reverse" && followTail) {
          goToPageReverse(1);
        } else {
          updateBar();
        }
      }
    }, CHECK_INTERVAL);
    intervals.push(pollId);

    var watchTarget = resolvedMode === "whole-page" ? wrapper : container;
    if (typeof MutationObserver !== "undefined" && watchTarget) {
      var mo = new MutationObserver(function () {
        var oldTotal = totalPages;
        if (resolvedMode === "whole-page") {
          recomputeWholePage();
        } else {
          recomputeContainer();
        }
        if (totalPages !== oldTotal) {
          if (resolvedMode === "reverse" && followTail) {
            goToPageReverse(1);
          } else {
            updateBar();
          }
        }
      });
      mo.observe(watchTarget, { childList: true, subtree: true });
      observers.push(mo);
    }

    if (typeof ResizeObserver !== "undefined" && watchTarget) {
      var ro = new ResizeObserver(function () {
        var oldTotal = totalPages;
        if (resolvedMode === "whole-page") {
          recomputeWholePage();
        } else {
          recomputeContainer();
        }
        if (totalPages !== oldTotal) {
          updateBar();
        }
      });
      ro.observe(watchTarget);
      observers.push(ro);
    }

    on(window, "resize", function () {
      if (resolvedMode === "whole-page") {
        recomputeWholePage();
        goToPageWholePage(currentPage);
      } else {
        recomputeContainer();
        if (resolvedMode === "reverse") {
          goToPageReverse(currentPage);
        } else {
          goToPageContainer(currentPage);
        }
      }
    });
  }

  // ---------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------

  function snapshotRootStyles() {
    if (document.documentElement) {
      savedHtmlStyle = document.documentElement.getAttribute("style") || "";
    }
    if (document.body) {
      savedBodyStyle = document.body.getAttribute("style") || "";
    }
  }

  function restoreRootStyles() {
    if (document.documentElement) {
      if (savedHtmlStyle === "") {
        document.documentElement.removeAttribute("style");
      } else if (savedHtmlStyle !== null) {
        document.documentElement.setAttribute("style", savedHtmlStyle);
      }
    }
    if (document.body) {
      if (savedBodyStyle === "") {
        document.body.removeAttribute("style");
      } else if (savedBodyStyle !== null) {
        document.body.setAttribute("style", savedBodyStyle);
      }
    }
  }

  function teardown() {
    clearListeners();
    clearObservers();
    clearIntervals();
    var bar = document.getElementById("noscroll-bar");
    if (bar && bar.parentNode) {
      bar.parentNode.removeChild(bar);
    }
    if (resolvedMode === "whole-page") {
      unwrapContent();
    }
    if (container) {
      container.classList.remove("noscroll-container-target");
      container = null;
    }
    if (document.documentElement) {
      document.documentElement.classList.remove("noscroll-active");
    }
    restoreRootStyles();
    isInitialized = false;
    attached = false;
    resolvedMode = null;
    currentPage = 1;
    totalPages = 1;
    scrollAccumulator = 0;
    lastKnownScrollH = 0;
    lastGrowthAt = 0;
  }

  function initWholePage() {
    if (!document.body) {
      return false;
    }
    document.documentElement.classList.add("noscroll-active");
    document.documentElement.style.cssText =
      "overflow:hidden !important;height:100vh !important;" +
      "max-height:100vh !important;margin:0 !important;padding:0 !important;";
    document.body.style.cssText =
      "overflow:hidden !important;height:100vh !important;" +
      "max-height:100vh !important;margin:0 !important;padding:0 !important;" +
      "position:relative !important;";
    wrapContent();
    recomputeWholePage();
    return true;
  }

  function initContainerLike() {
    container = findScrollContainer();
    if (!container) {
      return false;
    }
    container.classList.add("noscroll-container-target");
    if (resolvedMode === "auto-reverse-detect") {
      resolvedMode = detectReverseFromContainer(container)
        ? "reverse"
        : "container";
    }
    lastKnownScrollH = container.scrollHeight;
    lastGrowthAt = Date.now();
    recomputeContainer();
    return true;
  }

  function initialize(modeRequest) {
    if (isInitialized) {
      return;
    }
    if (!document.body) {
      return;
    }
    isInitialized = true;
    attached = true;
    snapshotRootStyles();

    var requested = modeRequest || mode;
    if (requested === "auto") {
      // First try container detection. If it lands a meaningful
      // container and the container is bottom-anchored, treat as
      // reverse. Otherwise fall back to whole-page.
      resolvedMode = "auto-reverse-detect";
      var ok = initContainerLike();
      if (!ok) {
        resolvedMode = "whole-page";
        initWholePage();
      }
    } else if (requested === "container") {
      resolvedMode = "container";
      var c = initContainerLike();
      if (!c) {
        resolvedMode = "whole-page";
        initWholePage();
      }
    } else if (requested === "reverse") {
      resolvedMode = "reverse";
      var r = initContainerLike();
      if (!r) {
        resolvedMode = "whole-page";
        initWholePage();
      }
    } else {
      resolvedMode = "whole-page";
      initWholePage();
    }

    buildBar();
    if (resolvedMode === "reverse") {
      goToPage(1); // bottom of content
    } else {
      goToPage(1);
    }
    attachInputHandlers();
    showNotice();
    startMonitor();
  }

  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------

  function boot() {
    var host = hostKey();
    readSettings(function (settings) {
      if (isSkipped(host, settings.skipSites)) {
        return;
      }
      mode = resolveMode(host, settings.siteProfiles);

      if (document.documentElement) {
        document.documentElement.style.overflow = "hidden";
      }
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", function () {
          setTimeout(function () {
            initialize(mode);
          }, INIT_DELAY_MS);
        });
      } else {
        setTimeout(function () {
          initialize(mode);
        }, INIT_DELAY_MS);
      }
      window.addEventListener("load", function () {
        setTimeout(function () {
          if (!isInitialized) {
            initialize(mode);
          }
          setTimeout(function () {
            if (resolvedMode === "whole-page") {
              recomputeWholePage();
            } else {
              recomputeContainer();
            }
            updateBar();
          }, INIT_DELAY_MS);
        }, 1000);
      });
    });
  }

  // Storage change listener: reinit on skip-list flips and on
  // siteProfile changes for our host. Survives teardown/reinit cycles
  // because it is registered exactly once at module load.
  chrome.storage.onChanged.addListener(function (changes) {
    var host = hostKey();
    var needsReload = false;

    if (changes.skipSites) {
      var newList = changes.skipSites.newValue || [];
      var oldList = changes.skipSites.oldValue || [];
      var nowSkipped = isSkipped(host, newList);
      var wasSkipped = isSkipped(host, oldList);
      if (nowSkipped !== wasSkipped) {
        needsReload = true;
      }
    }

    if (changes.siteProfiles) {
      var newP = changes.siteProfiles.newValue || {};
      var oldP = changes.siteProfiles.oldValue || {};
      if (newP[host] !== oldP[host]) {
        needsReload = true;
      }
    }

    if (needsReload) {
      window.location.reload();
    }
  });

  // ---------------------------------------------------------------
  // SPA navigation: debounced teardown + reinit on history changes
  // ---------------------------------------------------------------

  (function () {
    var pending = null;

    function scheduleReinit() {
      if (pending) {
        clearTimeout(pending);
      }
      pending = setTimeout(function () {
        pending = null;
        if (attached) {
          teardown();
        }
        // Re-resolve mode in case the host changed (e.g.,
        // chatgpt.com → claude.ai via internal link is rare, but
        // SPA route changes within one host can matter too).
        var host = hostKey();
        readSettings(function (settings) {
          if (isSkipped(host, settings.skipSites)) {
            return;
          }
          mode = resolveMode(host, settings.siteProfiles);
          initialize(mode);
        });
      }, SPA_DEBOUNCE_MS);
    }

    var origPush = history.pushState.bind(history);
    var origReplace = history.replaceState.bind(history);
    history.pushState = function () {
      origPush.apply(history, arguments);
      scheduleReinit();
    };
    history.replaceState = function () {
      origReplace.apply(history, arguments);
      scheduleReinit();
    };
    window.addEventListener("popstate", scheduleReinit);
    window.addEventListener("hashchange", scheduleReinit);
  })();

  boot();
})();
