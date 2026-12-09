// Page export's part of the popup: capture the thread, or the subreddit feed,
// in the current tab, then copy or save it as Markdown or JSON.

import { toMarkdown, toJson, exportFilename, toFeedMarkdown, toFeedJson, feedFilename } from './format.js';
import { inject, call } from './tab.js';

const THREAD_URL = /^https:\/\/(www\.)?reddit\.com\/r\/[^/]+\/comments\//;
// A subreddit's own feed, in any sort: /r/name/, /r/name/new/, /r/name/top/?t=week.
const FEED_URL = /^https:\/\/(www\.)?reddit\.com\/r\/[^/?#]+\/?((hot|new|top|rising|controversial|best)\/?)?([?#]|$)/;
const DEFAULT_MAX_CLICKS = 25;
const STORAGE_KEY = 'export.maxClicks';

export async function initExport(section) {
  const status = section.querySelector('[data-status]');
  const limit = section.querySelector('[data-max-clicks]');
  const buttons = [...section.querySelectorAll('button[data-action]')];
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  const stored = await chrome.storage.local.get(STORAGE_KEY);
  limit.value = stored[STORAGE_KEY] ?? DEFAULT_MAX_CLICKS;
  limit.addEventListener('change', () => {
    const value = Math.max(0, Math.floor(Number(limit.value) || 0));
    limit.value = value;
    chrome.storage.local.set({ [STORAGE_KEY]: value });
  });

  const url = (tab && tab.url) || '';
  if (FEED_URL.test(url)) {
    initFeed(tab, section, status, buttons);
    return;
  }
  if (!THREAD_URL.test(url)) {
    status.textContent = 'Open a Reddit comment thread or subreddit to export it.';
    buttons.forEach(button => (button.disabled = true));
    return;
  }

  // One capture per popup per click limit; later buttons reuse it.
  const captures = new Map();
  const getCapture = maxClicks => {
    if (!captures.has(maxClicks)) {
      captures.set(maxClicks, capture(tab.id, maxClicks).catch(error => {
        captures.delete(maxClicks);
        throw error;
      }));
    }
    return captures.get(maxClicks);
  };

  chrome.runtime.onMessage.addListener(message => {
    if (message.type !== 'giga-export-progress') return;
    status.textContent = message.stage === 'expanding'
      ? `Expanding replies: ${message.clicks} of up to ${message.maxClicks} clicks…`
      : 'Reading the thread…';
  });

  for (const button of buttons) {
    button.addEventListener('click', async () => {
      buttons.forEach(b => (b.disabled = true));
      status.textContent = 'Expanding replies and reading the thread…';
      try {
        const data = await getCapture(Number(limit.value));
        const [format, action] = button.dataset.action.split('-');
        const text = format === 'md' ? toMarkdown(data) : toJson(data);
        if (action === 'copy') {
          await navigator.clipboard.writeText(text);
        } else {
          await save(text, exportFilename(data.post, format), format === 'md' ? 'text/markdown' : 'application/json');
        }
        status.textContent = summary(data, action === 'copy' ? 'Copied' : 'Saved');
      } catch (error) {
        status.textContent = `Export failed: ${error.message || error}`;
      } finally {
        buttons.forEach(b => (b.disabled = false));
      }
    });
  }
}

// On a subreddit feed: read the posts already loaded. Nothing to expand, so
// the click limit is hidden. A fresh read per click, since the master may
// scroll more in between.
function initFeed(tab, section, status, buttons) {
  section.querySelector('h2').textContent = 'Export subreddit feed';
  section.querySelector('[data-max-clicks]').closest('label').style.display = 'none';
  status.textContent = 'Scroll the page to load as many posts as you want, then export.';

  for (const button of buttons) {
    button.addEventListener('click', async () => {
      buttons.forEach(b => (b.disabled = true));
      status.textContent = 'Reading the feed…';
      try {
        await inject({ tabId: tab.id });
        const data = await call({ tabId: tab.id }, 'captureFeed');
        const [format, action] = button.dataset.action.split('-');
        const text = format === 'md' ? toFeedMarkdown(data) : toFeedJson(data);
        if (action === 'copy') {
          await navigator.clipboard.writeText(text);
        } else {
          await save(text, feedFilename(data, format), format === 'md' ? 'text/markdown' : 'application/json');
        }
        status.textContent = `${action === 'copy' ? 'Copied' : 'Saved'} ${data.posts.length} posts.`
          + (data.watched ? '' : ' Reload the page to catch posts Reddit drops as you scroll.');
      } catch (error) {
        status.textContent = `Export failed: ${error.message || error}`;
      } finally {
        buttons.forEach(b => (b.disabled = false));
      }
    });
  }
}

async function capture(tabId, maxClicks) {
  await inject({ tabId });
  return call({ tabId }, 'capture', { maxClicks });
}

function save(text, filename, type) {
  const url = `data:${type};charset=utf-8,${encodeURIComponent(text)}`;
  return chrome.downloads.download({ url, filename: `reddit-export/${filename}` });
}

function summary(data, verb) {
  const { remaining, limitReached } = data.expansion;
  let message = `${verb} the post and ${data.comments.length} comments.`;
  if (remaining) message += ` ${remaining} "more replies" left unexpanded${limitReached ? ' (click limit reached)' : ''}.`;
  return message;
}
