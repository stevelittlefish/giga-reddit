// Keeps every post a subreddit feed shows, even after Reddit throws it away.
// Once the feed gets long, Reddit removes whole old faceplate-batch groups of
// posts from the page as you scroll on (checked on live Reddit, 2026-12-09:
// after a long scroll only the last 24 of 147 posts were still there). So the
// feed export can't just read the page at the end. This watcher reads each
// post as it is removed, and captureFeed in content.js merges those with the
// ones still on the page.
//
// Loaded on every Reddit page by the manifest, after shared/selectors.js,
// selectors.js and content.js, whose readPost it uses. It only records while
// the page is a subreddit feed. What it keeps lasts until the page reloads.

var giga = globalThis.giga || (globalThis.giga = {});
giga.export = giga.export || {};

if (!giga.export.feedWatch) {
  // A subreddit's own feed, in any sort. Matches the popup's FEED_URL.
  const FEED_PATH = /^\/r\/[^/]+\/?((hot|new|top|rising|controversial|best)\/?)?$/;

  const watch = giga.export.feedWatch = {
    // The feed the kept posts came from. Navigating elsewhere starts afresh.
    path: location.pathname,
    // Post id -> readPost data, for posts Reddit has removed from the page.
    removed: new Map(),
  };

  const keep = post => {
    if (!post.id || (post.parentElement && post.parentElement.closest(giga.shared.selectors.post))) return;
    try {
      watch.removed.set(post.id, giga.export.readPost(post));
    } catch {
      // A post we can't read is a post we can't keep. The rest carry on.
    }
  };

  new MutationObserver(mutations => {
    if (!FEED_PATH.test(location.pathname)) return;
    if (watch.path !== location.pathname) {
      watch.path = location.pathname;
      watch.removed.clear();
    }
    const selector = giga.shared.selectors.post;
    for (const mutation of mutations) {
      for (const node of mutation.removedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches(selector)) keep(node);
        else node.querySelectorAll(selector).forEach(keep);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
}
