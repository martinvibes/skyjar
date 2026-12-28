// SPDX-License-Identifier: Apache-2.0

/** How often a page may load itself again, how long that is remembered, and the first wait. */
const TRIES = 3;
const REMEMBER_MS = 60_000;
const WAIT_MS = 700;

/**
 * Runs in every page, before any of its scripts. A host that is asked for a lot
 * at once refuses some of it, and a page that misses one of its own files is
 * dead: the words are there and no button works. So when a file does not
 * arrive, the page waits a moment and loads itself again.
 */
export const RECOVER = `(function () {
  var KEY = "skyjar-recover", leaving = false;
  addEventListener("error", function (event) {
    var file = event.target && (event.target.src || event.target.href);
    if (leaving || typeof file !== "string" || file.indexOf("/_next/static/") < 0) return;
    try {
      var last = JSON.parse(sessionStorage.getItem(KEY)) || { at: 0, tries: 0 };
      var tries = Date.now() - last.at < ${REMEMBER_MS} ? last.tries : 0;
      if (tries >= ${TRIES}) return;
      sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), tries: tries + 1 }));
      leaving = true;
      setTimeout(function () { location.reload(); }, ${WAIT_MS} * Math.pow(2, tries));
    } catch (error) {}
  }, true);
})();`;
