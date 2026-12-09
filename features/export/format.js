// Turns a captured thread into Markdown or JSON. Pure: no DOM, no chrome.*, so
// node --test can poke at it. Bodies arrive as the plain trees content.js
// builds: strings for text, { tag, children, href?, src?, alt? } for elements.

import { threadName, feedName } from '../../shared/names.js';

const REDDIT = 'https://www.reddit.com';

const BLOCK_TAGS = new Set([
  'p', 'div', 'blockquote', 'pre', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'table',
]);

/** Makes Reddit's relative links absolute. */
export function absoluteUrl(url) {
  if (!url) return url;
  if (url.startsWith('//')) return 'https:' + url;
  if (url.startsWith('/')) return REDDIT + url;
  return url;
}

/** Converts a body tree to Markdown. */
export function bodyToMarkdown(tree) {
  if (!tree) return '';
  return tidy(blocks(tree.children));
}

// Renders a list of nodes, putting blank lines around block elements.
function blocks(nodes) {
  let out = '';
  for (const node of nodes) {
    if (typeof node !== 'string' && BLOCK_TAGS.has(node.tag)) {
      out += '\n\n' + block(node) + '\n\n';
    } else {
      out += inline(node);
    }
  }
  return out;
}

function block(node) {
  const { tag } = node;
  if (/^h[1-6]$/.test(tag)) return '#'.repeat(Number(tag[1])) + ' ' + oneLine(blocks(node.children));
  if (tag === 'hr') return '---';
  if (tag === 'pre') return '```\n' + plainText(node).replace(/\n+$/, '') + '\n```';
  if (tag === 'blockquote') return tidy(blocks(node.children)).split('\n').map(line => ('> ' + line).trimEnd()).join('\n');
  if (tag === 'ul' || tag === 'ol') return list(node);
  if (tag === 'li') return '- ' + indentAfterFirst(tidy(blocks(node.children)), '  ');
  if (tag === 'table') return table(node);
  return tidy(blocks(node.children));
}

function list(node) {
  const items = node.children.filter(child => typeof child !== 'string' && child.tag === 'li');
  return items.map((item, i) => {
    const marker = node.tag === 'ol' ? `${i + 1}. ` : '- ';
    return marker + indentAfterFirst(tidy(blocks(item.children)), ' '.repeat(marker.length));
  }).join('\n');
}

function table(node) {
  const rows = elements(node, 'tr').map(row =>
    row.children.filter(cell => typeof cell !== 'string' && (cell.tag === 'th' || cell.tag === 'td'))
      .map(cell => oneLine(blocks(cell.children)).replace(/\|/g, '\\|')));
  if (!rows.length) return '';
  const width = Math.max(...rows.map(row => row.length));
  const line = row => '| ' + Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ') + ' |';
  return [line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
}

function inline(node) {
  if (typeof node === 'string') return node.replace(/\s+/g, ' ');
  const inner = () => node.children.map(inline).join('');
  switch (node.tag) {
    case 'br': return '  \n';
    case 'strong': case 'b': return wrap('**', inner());
    case 'em': case 'i': return wrap('*', inner());
    case 'del': case 's': case 'strike': return wrap('~~', inner());
    case 'code': return '`' + plainText(node) + '`';
    case 'sup': return '^(' + inner().trim() + ')';
    case 'img': return node.src ? `![${node.alt || ''}](${absoluteUrl(node.src)})` : '';
    case 'a': {
      const label = inner().trim();
      const href = absoluteUrl(node.href);
      if (!href) return label;
      return !label || label === href ? `<${href}>` : `[${label}](${href})`;
    }
    default: return BLOCK_TAGS.has(node.tag) ? ' ' + oneLine(blocks(node.children)) + ' ' : inner();
  }
}

// Wraps text in a marker, keeping surrounding spaces outside it.
function wrap(marker, text) {
  const match = text.match(/^(\s*)(.*?)(\s*)$/s);
  return match[2] ? match[1] + marker + match[2] + marker + match[3] : text;
}

function plainText(node) {
  return typeof node === 'string' ? node : node.children.map(plainText).join('');
}

function elements(node, tag) {
  if (typeof node === 'string') return [];
  const found = node.tag === tag ? [node] : [];
  return found.concat(...node.children.map(child => elements(child, tag)));
}

function oneLine(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function indentAfterFirst(text, pad) {
  return text.split('\n').map((line, i) => (i && line ? pad + line : line)).join('\n');
}

// Trims each line's trailing spaces (except Markdown line breaks) and stray
// single leading spaces, squashes runs of blank lines and trims the ends.
// Lines inside ``` fences are left exactly as they are.
function tidy(text) {
  let fenced = false;
  let blanks = 0;
  const out = [];
  for (const raw of text.split('\n')) {
    if (/^(> )*```/.test(raw.trim())) fenced = !fenced;
    else if (fenced) { out.push(raw); blanks = 0; continue; }
    let line = raw.endsWith('  ') && raw.trim() ? raw.trimEnd() + '  ' : raw.trimEnd();
    line = line.replace(/^ (?=\S)/, '');
    blanks = line ? 0 : blanks + 1;
    if (blanks < 2) out.push(line);
  }
  return out.join('\n').replace(/^\n+|\s+$/g, '');
}

/**
 * Orders comments as a tree and numbers them by reply chain: [1], [1.1], [1.2], [2].
 * Comments whose parent wasn't captured are treated as top level.
 */
export function numberComments(comments) {
  const ids = new Set(comments.map(c => c.id));
  const children = new Map();
  for (const comment of comments) {
    const parent = comment.parentId && ids.has(comment.parentId) ? comment.parentId : null;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(comment);
  }
  const out = [];
  const walk = (parent, prefix) => {
    (children.get(parent) || []).forEach((comment, i) => {
      const path = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
      out.push({ ...comment, path });
      walk(comment.id, path);
    });
  };
  walk(null, '');
  return out;
}

// "u/name", except for Reddit's placeholders like [deleted], which aren't users.
function userName(author) {
  return /^\[.*\]$/.test(author) ? author : `u/${author}`;
}

function percent(ratio) {
  return Math.round(ratio * 100) + '%';
}

/**
 * Estimates up and down votes from the score (ups minus downs) and the upvote
 * ratio (ups over all votes), which is all Reddit shows. Returns null when the
 * numbers can't support a guess: a missing value, a score of 0 (the formula
 * gives 0 ups whatever really happened), or a ratio within 0.05 of 50%, where
 * a rounding wobble in the ratio swings the answer wildly. The 0.05 is our own
 * arbitrary cut-off, not anything Reddit documents.
 */
export function estimateVotes(score, ratio) {
  if (score === null || score === undefined || ratio === null || ratio === undefined || score === 0) return null;
  if (Math.abs(2 * ratio - 1) < 0.05) return null;
  const ups = Math.round(score * ratio / (2 * ratio - 1));
  const downs = ups - score;
  if (!Number.isFinite(ups) || ups < 0 || downs < 0) return null;
  return { ups, downs };
}

// "62 (86% upvoted, about 74 up / 12 down)", or as much of it as is known.
function scoreText(score, ratio) {
  if (score === null || score === undefined) return null;
  if (ratio === null || ratio === undefined) return String(score);
  const votes = estimateVotes(score, ratio);
  return `${score} (${percent(ratio)} upvoted${votes ? `, about ${votes.ups} up / ${votes.downs} down` : ''})`;
}

function expansionNote(expansion) {
  if (!expansion || !expansion.remaining) return null;
  const reason = expansion.limitReached ? `the click limit (${expansion.clicks}) was reached` : 'they could not be loaded';
  return `${expansion.remaining} "more replies" button(s) were not expanded because ${reason}, so some replies are missing.`;
}

/** The whole thread as Markdown, written for an LLM to read. */
export function toMarkdown(capture) {
  const { post } = capture;
  const comments = numberComments(capture.comments);
  const lines = postSection(capture, commentCount(post, `${comments.length} captured`));

  lines.push('', '---', '', '## Comments', '');
  lines.push('Each comment starts with its position in the reply chain: [2.1] is the first reply to [2]. OP marks the post\'s author. Scores are as Reddit displays them.');
  const note = expansionNote(capture.expansion);
  if (note) lines.push('', `Note: ${note}`);

  for (const comment of comments) lines.push(...commentSection(comment, post, comment.path));
  return lines.join('\n') + '\n';
}

/**
 * One reply chain as Markdown: the post, then each comment from the top-level
 * one down to the chosen comment. capture is { url, capturedAt, post, chain,
 * complete, stopReason }, with chain leaf first as chain.js builds it.
 */
export function toChainMarkdown(capture) {
  const { post } = capture;
  const comments = [...capture.chain].reverse();
  const leaf = capture.chain[0];
  const lines = postSection(capture, commentCount(post, `${comments.length} in this reply chain`), [
    ['Chosen comment', leaf && absoluteUrl(leaf.permalink)],
  ]);

  lines.push('', '---', '', '## Reply chain', '');
  lines.push('One line of replies from the post down to a chosen comment, top first. Each comment replies to the one above it; other replies are left out. OP marks the post\'s author. Scores are as Reddit displays them.');
  if (!capture.complete) {
    lines.push('', `Note: the chain doesn't reach the post. Earlier comments are missing${capture.stopReason ? ` because ${capture.stopReason}` : ''}.`);
  }

  comments.forEach((comment, i) => lines.push(...commentSection(comment, post, String(i + 1))));
  return lines.join('\n') + '\n';
}

function commentCount(post, captured) {
  return post.commentCount !== null ? `${post.commentCount} on Reddit, ${captured}` : captured;
}

// The title, metadata and body that start every Markdown export.
function postSection(capture, comments, extra = []) {
  const { post } = capture;
  const lines = [`# ${post.title}`, ''];

  const meta = [
    ['Subreddit', post.subreddit && `r/${post.subreddit}`],
    ['Author', post.author && userName(post.author)],
    ['Posted', post.created],
    ['Score', scoreText(post.score, post.upvoteRatio)],
    ['Flair', post.flair],
    ['Comments', comments],
    ['URL', absoluteUrl(post.permalink) || capture.url],
    ['Link', post.link && absoluteUrl(post.link) !== absoluteUrl(post.permalink) ? absoluteUrl(post.link) : null],
    ...extra,
    ['Captured', capture.capturedAt],
  ];
  for (const [label, value] of meta) {
    if (value !== null && value !== undefined && value !== '') lines.push(`- ${label}: ${value}`);
  }

  const body = bodyToMarkdown(post.body);
  if (body) lines.push('', body);
  return lines;
}

// One comment's heading and body, labelled with its position.
function commentSection(comment, post, label) {
  const details = [
    comment.author ? userName(comment.author) : 'unknown',
    comment.author && comment.author === post.author ? 'OP' : null,
    comment.score !== null ? `${comment.score} ${Math.abs(comment.score) === 1 ? 'point' : 'points'}` : null,
    comment.created,
    comment.collapsed ? 'collapsed by Reddit' : null,
  ].filter(Boolean).join(' · ');
  return ['', `### [${label}] ${details}`, '', bodyToMarkdown(comment.body) || '*(no text)*'];
}

/** The whole thread as JSON, with bodies as Markdown and comments in tree order. */
export function toJson(capture) {
  const { post } = capture;
  return JSON.stringify({
    url: capture.url,
    capturedAt: capture.capturedAt,
    expansion: capture.expansion,
    post: { ...post, permalink: absoluteUrl(post.permalink), body: bodyToMarkdown(post.body) },
    comments: numberComments(capture.comments).map(comment => ({
      ...comment,
      permalink: absoluteUrl(comment.permalink),
      isOp: Boolean(comment.author) && comment.author === post.author,
      body: bodyToMarkdown(comment.body),
    })),
  }, null, 2) + '\n';
}

/**
 * Replaces links to href with their contents. In a feed, Reddit wraps a
 * post's whole text body in one link to the post itself (checked on live
 * Reddit, 2026-12-09), which would turn the blurb into one giant Markdown link
 * and flatten its paragraphs.
 */
export function unwrapLinks(tree, href) {
  if (!tree || typeof tree === 'string') return tree;
  const target = absoluteUrl(href);
  const children = tree.children.flatMap(child =>
    typeof child !== 'string' && child.tag === 'a' && target && absoluteUrl(child.href) === target
      ? unwrapLinks(child, href).children
      : [unwrapLinks(child, href)]);
  return { ...tree, children };
}

// A feed post's body as Markdown, without the link-to-itself wrapper.
function feedBody(post) {
  return bodyToMarkdown(unwrapLinks(post.body, post.permalink));
}

/** The subreddit a feed URL belongs to, such as "linuxaudio", or null. */
export function feedSubreddit(url) {
  const match = /^\/r\/([^/]+)/.exec(new URL(url).pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * A subreddit feed as Markdown: every post the page had loaded, in page order.
 * capture is { url, capturedAt, posts }, with posts as content.js reads them.
 */
export function toFeedMarkdown(capture) {
  const subreddit = feedSubreddit(capture.url);
  const lines = [`# ${subreddit ? `r/${subreddit}` : 'Reddit feed'}`, ''];
  lines.push(`- Feed: ${capture.url}`);
  lines.push(`- Posts: ${capture.posts.length}${capture.wanted ? ` (asked for ${capture.wanted})` : ''}`);
  lines.push(`- Captured: ${capture.capturedAt}`);
  lines.push('', 'Posts are in the order the page showed them. Scores are as Reddit displays them. Up and down counts are estimates worked out from the score and the upvote ratio, which Reddit fuzzes, so treat them as rough.');

  capture.posts.forEach((post, i) => {
    lines.push('', '---', '', `## ${i + 1}. ${post.title || '(untitled)'}`, '');
    const meta = [
      ['Subreddit', post.subreddit && post.subreddit !== subreddit ? `r/${post.subreddit}` : null],
      ['Author', post.author && userName(post.author)],
      ['Posted', post.created],
      ['Score', scoreText(post.score, post.upvoteRatio)],
      ['Comments', post.commentCount],
      ['Type', post.postType],
      ['Flair', post.flair],
      ['URL', absoluteUrl(post.permalink)],
      ['Link', post.link && absoluteUrl(post.link) !== absoluteUrl(post.permalink) ? absoluteUrl(post.link) : null],
    ];
    for (const [label, value] of meta) {
      if (value !== null && value !== undefined && value !== '') lines.push(`- ${label}: ${value}`);
    }
    const body = feedBody(post);
    if (body) lines.push('', body);
  });
  return lines.join('\n') + '\n';
}

/** A subreddit feed as JSON, with bodies as Markdown and estimated votes added. */
export function toFeedJson(capture) {
  return JSON.stringify({
    url: capture.url,
    subreddit: feedSubreddit(capture.url),
    capturedAt: capture.capturedAt,
    posts: capture.posts.map(post => {
      const votes = estimateVotes(post.score, post.upvoteRatio);
      return {
        ...post,
        permalink: absoluteUrl(post.permalink),
        estimatedUps: votes ? votes.ups : null,
        estimatedDowns: votes ? votes.downs : null,
        body: feedBody(post),
      };
    }),
  }, null, 2) + '\n';
}

/** A file name for a feed export: subreddit_feed_2026-12-09-1430.ext */
export function feedFilename(capture, extension) {
  return feedName(feedSubreddit(capture.url), capture.capturedAt) + '.' + extension;
}

/** A readable, unique file name: subreddit_postid_short-title.ext */
export function exportFilename(post, extension) {
  return threadName(post) + '.' + extension;
}
