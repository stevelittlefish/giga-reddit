// The thread page: shows one reply chain, from the post down to the comment
// that was right-clicked, and climbs towards the post a batch of pages at a
// time while you watch. background.js leaves the starting chain in
// chrome.storage.session; fetches go through the Reddit tab it came from.
// Progress is saved back after every page, so a reload picks up where it was.

import { isComplete, nextPage, climb } from './chain.js';
import { toChainMarkdown, bodyToMarkdown, absoluteUrl } from './format.js';
import { inject, call } from './tab.js';

// Pages fetched per "Load more". Arbitrary: enough to make progress, few
// enough that you get to decide before Reddit gets annoyed with us.
const BATCH = 10;

const $ = id => document.getElementById(id);
const status = $('status');
const copyButton = $('copy');
const more = $('more');
const moreText = $('more-text');
const moreButton = $('more-button');

const key = `export.chain.${new URLSearchParams(location.search).get('job')}`;
let job = (await chrome.storage.session.get(key))[key];
let loading = false;

if (!job) {
  status.textContent = 'Nothing to show. Right-click a comment on a Reddit thread and choose "Open thread down to this comment".';
} else {
  document.title = `Thread: ${job.post.title || 'Reddit'}`;
  copyButton.disabled = false;
  copyButton.addEventListener('click', copy);
  moreButton.addEventListener('click', loadMore);
  renderPost();
  render();
  // The first batch loads by itself; after that, you decide.
  if (!job.autoLoaded) {
    job.autoLoaded = true;
    loadMore();
  }
}

async function loadMore() {
  if (loading) return;
  loading = true;
  job.stopReason = null;
  render();

  const target = { tabId: job.tabId };
  try {
    await inject(target);
    const result = await climb(job.chain, path => call(target, 'readThreadPage', path), {
      maxPages: BATCH,
      onProgress: chain => {
        job.chain = chain;
        render();
        save();
      },
    });
    job.chain = result.chain;
    job.stopReason = result.stopReason;
    if (!job.post.body && result.postBody) {
      job.post = { ...job.post, body: result.postBody };
      renderPost();
    }
  } catch (error) {
    // Only inject can land here: climb catches its own fetch failures.
    job.stopReason = `the Reddit tab this came from is closed or no longer on Reddit (${error.message || error}). Open the thread from Reddit again to carry on`;
  }
  loading = false;
  render();
  save();
}

async function copy() {
  const complete = isComplete(job.chain);
  const stopReason = complete ? null : job.stopReason || 'they were not loaded';
  const text = toChainMarkdown({ url: job.url, capturedAt: new Date().toISOString(), post: job.post, chain: job.chain, complete, stopReason });
  try {
    await navigator.clipboard.writeText(text);
    setStatus(`Copied the post and ${count(job.chain)}${complete ? '.' : ', with a note that earlier comments are missing.'}`, complete ? 'done' : '');
  } catch (error) {
    setStatus(`Copy failed: ${error.message || error}`, 'failed');
  }
}

function save() {
  chrome.storage.session.set({ [key]: job }).catch(() => {});
}

function renderPost() {
  const { post } = job;
  const article = $('post');
  article.replaceChildren();
  const title = document.createElement('h1');
  const link = document.createElement('a');
  link.href = absoluteUrl(post.permalink) || job.url;
  link.target = '_blank';
  link.textContent = post.title || '(untitled post)';
  title.append(link);
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = [post.subreddit && `r/${post.subreddit}`, post.author && userName(post.author), date(post.created)].filter(Boolean).join(' · ');
  article.append(title, meta);
  const body = bodyToMarkdown(post.body);
  if (body) article.append(bodyBlock(body));
}

// Everything but the post: the placeholder, the comments and the status line.
function render() {
  const { chain } = job;
  const complete = isComplete(chain);
  const canLoad = Boolean(nextPage(chain));

  more.hidden = complete;
  more.classList.toggle('loading', loading);
  if (loading) {
    moreText.textContent = `Loading earlier comments… ${count(chain)} so far.`;
  } else if (job.stopReason) {
    moreText.textContent = `Earlier comments are missing because ${job.stopReason}.`;
    moreButton.textContent = 'Try again';
    moreButton.hidden = !canLoad;
  } else {
    moreText.textContent = 'Earlier comments aren\'t loaded yet.';
    moreButton.textContent = 'Load more';
    moreButton.hidden = !canLoad;
  }

  const list = $('chain');
  // Numbered top first, the same as toChainMarkdown, so [13] here is [13] in the copy.
  list.replaceChildren(...[...chain].reverse().map((comment, i, all) => commentItem(comment, i + 1, i === all.length - 1)));

  if (loading) setStatus(`Loading… ${count(chain)}`);
  else if (complete) setStatus(`Complete: the post and ${count(chain)}.`, 'done');
  else setStatus(`${count(chain)} loaded. Earlier comments are missing.`, job.stopReason ? 'failed' : '');
}

function commentItem(comment, number, chosen) {
  const li = document.createElement('li');
  if (chosen) li.className = 'chosen';
  const meta = document.createElement('div');
  meta.className = 'meta';
  const label = document.createElement('span');
  label.className = 'number';
  label.textContent = `[${number}]`;
  const author = document.createElement('a');
  author.href = absoluteUrl(comment.permalink) || '#';
  author.target = '_blank';
  author.textContent = comment.author ? userName(comment.author) : 'unknown';
  meta.append(label, ' ', author, ' ' + [
    comment.author && comment.author === job.post.author ? 'OP' : null,
    comment.score !== null ? `${comment.score} ${Math.abs(comment.score) === 1 ? 'point' : 'points'}` : null,
    date(comment.created),
    chosen ? 'the comment you chose' : null,
  ].filter(Boolean).map(part => '· ' + part).join(' '));
  li.append(meta, bodyBlock(bodyToMarkdown(comment.body) || '(no text)'));
  return li;
}

function bodyBlock(text) {
  const div = document.createElement('div');
  div.className = 'body';
  div.textContent = text;
  return div;
}

function setStatus(text, state = '') {
  status.textContent = text;
  status.className = state;
}

function count(chain) {
  return `${chain.length} comment${chain.length === 1 ? '' : 's'}`;
}

function userName(author) {
  return /^\[.*\]$/.test(author) ? author : `u/${author}`;
}

function date(value) {
  const time = value ? new Date(value) : null;
  return time && !isNaN(time) ? time.toLocaleString() : null;
}
