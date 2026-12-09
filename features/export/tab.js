// Talks to page export's content scripts in a Reddit tab: injects them, then
// calls giga.export functions there and hands back the results. Used by the
// popup, the service worker and the thread page. The content scripts do the
// reading; everyone else just sends them errands.

// Content script files, in load order. Paths are from the extension root.
export const FILES = [
  'shared/selectors.js',
  'shared/expand.js',
  'features/export/selectors.js',
  'features/export/content.js',
  'features/export/feed-watch.js',
];

/** Injects the content scripts. Safe to repeat: they tolerate running twice. */
export async function inject(target) {
  await chrome.scripting.executeScript({ target, files: FILES });
}

/** Calls giga.export[name](...args) in the page and resolves to its result. */
export async function call(target, name, ...args) {
  const [frame] = await chrome.scripting.executeScript({
    target,
    args: [name, args],
    // Runs in the page's content script world, where the files above defined giga.
    func: async (name, args) => {
      try {
        return { ok: true, data: await giga.export[name](...args) };
      } catch (error) {
        return { ok: false, error: String(error && error.message ? error.message : error) };
      }
    },
  });
  const result = frame && frame.result;
  if (!result) throw new Error('The page did not respond.');
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
