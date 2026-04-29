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

  var skipList = [];
  var siteProfiles = {};
  var currentHost = "";

  function getCurrentTab(callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (tabs && tabs[0] && tabs[0].url) {
        try {
          var url = new URL(tabs[0].url);
          callback(url.hostname.replace("www.", ""), tabs[0]);
        } catch (e) {
          callback("", tabs[0]);
        }
      } else {
        callback("", null);
      }
    });
  }

  function loadSettings(callback) {
    chrome.storage.sync.get(
      { skipSites: null, siteProfiles: {} },
      function (data) {
        if (data.skipSites === null) {
          skipList = DEFAULT_SKIP.slice();
          siteProfiles = data.siteProfiles || {};
          saveSettings(callback);
        } else {
          skipList = data.skipSites;
          siteProfiles = data.siteProfiles || {};
          if (callback) {
            callback();
          }
        }
      },
    );
  }

  function saveSettings(callback) {
    chrome.storage.sync.set(
      { skipSites: skipList, siteProfiles: siteProfiles },
      function () {
        if (callback) {
          callback();
        }
      },
    );
  }

  function isSkipped(host) {
    for (var i = 0; i < skipList.length; i++) {
      if (host.indexOf(skipList[i]) !== -1) {
        return true;
      }
    }
    return false;
  }

  function effectiveModeFor(host) {
    if (isSkipped(host)) {
      return "skip";
    }
    if (siteProfiles[host] && siteProfiles[host] !== "auto") {
      return siteProfiles[host];
    }
    return "auto";
  }

  function clearChildren(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function renderSkipList() {
    var container = document.getElementById("skip-list");
    clearChildren(container);

    if (skipList.length === 0) {
      var empty = document.createElement("div");
      empty.setAttribute(
        "style",
        "color:#555;font-size:11px;padding:8px;text-align:center",
      );
      empty.textContent = "No disabled sites";
      container.appendChild(empty);
      return;
    }

    var sorted = skipList.slice().sort();
    for (var i = 0; i < sorted.length; i++) {
      (function (site) {
        var item = document.createElement("div");
        item.className = "skip-item";
        var name = document.createElement("span");
        name.className = "skip-item-name";
        name.textContent = site;
        var removeBtn = document.createElement("button");
        removeBtn.className = "remove-btn";
        removeBtn.textContent = "X";
        removeBtn.title = "Remove " + site;
        removeBtn.addEventListener("click", function () {
          removeSite(site);
        });
        item.appendChild(name);
        item.appendChild(removeBtn);
        container.appendChild(item);
      })(sorted[i]);
    }
  }

  function updateSiteStatus() {
    var statusEl = document.getElementById("site-status");
    var btnEl = document.getElementById("toggle-site-btn");
    var modeRow = document.getElementById("mode-row");
    var modeHelp = document.getElementById("mode-help");
    var modeSel = document.getElementById("mode-select");

    if (!currentHost) {
      statusEl.className = "site-status site-active";
      statusEl.textContent = "Cannot detect current site";
      btnEl.style.display = "none";
      modeRow.style.display = "none";
      modeHelp.style.display = "none";
      return;
    }

    var skipped = isSkipped(currentHost);
    if (skipped) {
      statusEl.className = "site-status site-skipped";
      statusEl.textContent = "Unscroll is disabled on " + currentHost;
      btnEl.className = "current-site-btn btn-enable";
      btnEl.textContent = "Enable Unscroll on " + currentHost;
    } else {
      statusEl.className = "site-status site-active";
      var resolvedHint = "";
      if (siteProfiles[currentHost] && siteProfiles[currentHost] !== "auto") {
        resolvedHint = " — " + siteProfiles[currentHost] + " mode";
      } else if (KNOWN_PROFILES[currentHost]) {
        resolvedHint = " — " + KNOWN_PROFILES[currentHost] + " mode (built-in)";
      }
      statusEl.textContent =
        "Unscroll is active on " + currentHost + resolvedHint;
      btnEl.className = "current-site-btn btn-disable";
      btnEl.textContent = "Disable Unscroll on " + currentHost;
    }

    btnEl.style.display = "block";
    modeRow.style.display = "flex";
    modeHelp.style.display = "block";
    modeSel.value = effectiveModeFor(currentHost);
  }

  function addSite(site) {
    site = site
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/.*$/, "");
    if (!site) {
      return;
    }
    for (var i = 0; i < skipList.length; i++) {
      if (skipList[i] === site) {
        return;
      }
    }
    skipList.push(site);
    saveSettings(function () {
      renderSkipList();
      updateSiteStatus();
    });
  }

  function removeSite(site) {
    var newList = [];
    for (var i = 0; i < skipList.length; i++) {
      if (skipList[i] !== site) {
        newList.push(skipList[i]);
      }
    }
    skipList = newList;
    saveSettings(function () {
      renderSkipList();
      updateSiteStatus();
    });
  }

  function toggleCurrentSite() {
    if (!currentHost) {
      return;
    }
    if (isSkipped(currentHost)) {
      var matchingSite = null;
      for (var i = 0; i < skipList.length; i++) {
        if (currentHost.indexOf(skipList[i]) !== -1) {
          matchingSite = skipList[i];
          break;
        }
      }
      if (matchingSite) {
        removeSite(matchingSite);
      }
    } else {
      addSite(currentHost);
    }
  }

  function setMode(newMode) {
    if (!currentHost) {
      return;
    }

    if (newMode === "skip") {
      if (!isSkipped(currentHost)) {
        skipList.push(currentHost);
      }
      delete siteProfiles[currentHost];
      saveSettings(function () {
        reloadActiveTab();
        renderSkipList();
        updateSiteStatus();
      });
      return;
    }

    if (isSkipped(currentHost)) {
      var newList = [];
      for (var i = 0; i < skipList.length; i++) {
        if (currentHost.indexOf(skipList[i]) === -1) {
          newList.push(skipList[i]);
        }
      }
      skipList = newList;
    }

    if (newMode === "auto") {
      delete siteProfiles[currentHost];
    } else {
      siteProfiles[currentHost] = newMode;
    }
    saveSettings(function () {
      reloadActiveTab();
      renderSkipList();
      updateSiteStatus();
    });
  }

  function reloadActiveTab() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (tabs && tabs[0] && tabs[0].id != null) {
        chrome.tabs.reload(tabs[0].id);
      }
    });
  }

  function setupEvents() {
    document
      .getElementById("reset-defaults-btn")
      .addEventListener("click", function () {
        if (
          !window.confirm(
            "Reset all settings to defaults? This clears site modes and the skip list.",
          )
        ) {
          return;
        }
        skipList = DEFAULT_SKIP.slice();
        siteProfiles = {};
        saveSettings(function () {
          renderSkipList();
          updateSiteStatus();
        });
      });

    document
      .getElementById("toggle-site-btn")
      .addEventListener("click", function () {
        toggleCurrentSite();
      });

    document
      .getElementById("add-site-btn")
      .addEventListener("click", function () {
        var input = document.getElementById("add-site-input");
        addSite(input.value);
        input.value = "";
      });

    document
      .getElementById("add-site-input")
      .addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          addSite(this.value);
          this.value = "";
        }
      });

    document
      .getElementById("mode-select")
      .addEventListener("change", function (e) {
        setMode(e.target.value);
      });
  }

  function init() {
    setupEvents();
    getCurrentTab(function (host) {
      currentHost = host;
      loadSettings(function () {
        renderSkipList();
        updateSiteStatus();
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
