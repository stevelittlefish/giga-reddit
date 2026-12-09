// Names for things we save. An ES module, not a content script: the popup and
// extension pages import it. Pure, so node --test can check it.

/** A readable, unique name for a thread: subreddit_postid_short-title */
export function threadName(post) {
  const slug = (post.title || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  const id = (post.id || '').replace(/^t3_/, '');
  return [post.subreddit, id, slug].filter(Boolean).join('_');
}

/** A name for a saved subreddit feed: subreddit_feed_2026-12-09-1430 (UTC). */
export function feedName(subreddit, capturedAt) {
  const stamp = (capturedAt || '').slice(0, 16).replace('T', '-').replace(':', '');
  return [subreddit || 'reddit', 'feed', stamp].filter(Boolean).join('_');
}
