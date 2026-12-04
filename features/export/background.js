// Page export's service worker side: the right-click "Open thread down to this
// comment" item. It has the page read the chain it can see, stashes that in
// chrome.storage.session and opens the thread page, which shows it and fetches
// the rest on request. No more climbing in the dark where nobody can see.

import { inject, call } from './tab.js';

const MENU_ID = 'giga-export-chain';

export function initExport() {
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: MENU_ID,
        title: 'Open thread down to this comment',
        contexts: ['all'],
        documentUrlPatterns: ['https://*.reddit.com/r/*/comments/*'],
      });
    });
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === MENU_ID && tab) openChain(tab, info.frameId || 0);
  });
}

async function openChain(tab, frameId) {
  const target = { tabId: tab.id, frameIds: [frameId] };
  try {
    await inject(target);
  } catch {
    return; // Not a page we can touch, so there's nowhere to report to either.
  }

  try {
    const { url, post, chain } = await call(target, 'captureChain');
    const job = crypto.randomUUID();
    // tabId is the Reddit tab the thread page sends its fetches through, since
    // that tab has Reddit's cookies and the content scripts that read pages.
    await chrome.storage.session.set({
      [`export.chain.${job}`]: { tabId: tab.id, url, post, chain, stopReason: null, autoLoaded: false },
    });
    await chrome.tabs.create({
      url: chrome.runtime.getURL(`features/export/thread.html?job=${job}`),
      index: tab.index + 1,
      openerTabId: tab.id,
    });
  } catch (error) {
    await call(target, 'toast', `Couldn't open the thread: ${error.message}`).catch(() => {});
  }
}
