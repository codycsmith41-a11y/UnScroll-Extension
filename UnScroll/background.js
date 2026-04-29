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
    "codesandbox.io"
  ];

  chrome.commands.onCommand.addListener(function (command) {
    if (command !== "toggle-pagination") { return; }

    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (!tabs || !tabs[0] || !tabs[0].url) { return; }

      var host;
      try {
        var url = new URL(tabs[0].url);
        host = url.hostname.replace("www.", "");
      } catch (e) { return; }

      if (!host) { return; }

      chrome.storage.sync.get({ skipSites: null }, function (data) {
        var skipList = data.skipSites === null ? DEFAULT_SKIP.slice() : data.skipSites;

        var matchIdx = -1;
        for (var i = 0; i < skipList.length; i++) {
          if (host.indexOf(skipList[i]) !== -1) {
            matchIdx = i;
            break;
          }
        }

        if (matchIdx !== -1) {
          skipList.splice(matchIdx, 1);
        } else {
          skipList.push(host);
        }

        chrome.storage.sync.set({ skipSites: skipList });
      });
    });
  });

}());
