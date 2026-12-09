// Puts format.js through its paces with hand-built body trees, the same shape
// content.js produces from the live page.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  absoluteUrl, bodyToMarkdown, numberComments, toMarkdown, toChainMarkdown, toJson, exportFilename,
  estimateVotes, unwrapLinks, toFeedMarkdown, toFeedJson, feedSubreddit, feedFilename,
} from '../../../features/export/format.js';

const el = (tag, children = [], extra = {}) => ({ tag, children, ...extra });
const body = (...children) => el('div', children);

test('relative Reddit links become absolute', () => {
  assert.equal(absoluteUrl('/r/pics/'), 'https://www.reddit.com/r/pics/');
  assert.equal(absoluteUrl('//i.redd.it/x.png'), 'https://i.redd.it/x.png');
  assert.equal(absoluteUrl('https://example.com/'), 'https://example.com/');
  assert.equal(absoluteUrl(null), null);
});

test('paragraphs are separated and HTML whitespace collapses', () => {
  const tree = body('\n  ', el('p', ['Hello\n   world']), '\n', el('p', ['Second']), '\n');
  assert.equal(bodyToMarkdown(tree), 'Hello world\n\nSecond');
});

test('inline formatting and links', () => {
  const tree = body(el('p', [
    el('strong', ['bold']), ' ', el('em', ['it']), ' ', el('del', ['gone']), ' ',
    el('code', ['x = 1']), ' ', el('a', ['here'], { href: '/r/pics/' }), ' ',
    el('a', ['https://example.com'], { href: 'https://example.com' }),
  ]));
  assert.equal(bodyToMarkdown(tree),
    '**bold** *it* ~~gone~~ `x = 1` [here](https://www.reddit.com/r/pics/) <https://example.com>');
});

test('emphasis keeps its spaces outside the markers', () => {
  assert.equal(bodyToMarkdown(body(el('p', ['a', el('strong', [' b ']), 'c']))), 'a **b** c');
});

test('lists, nested lists and ordered lists', () => {
  const tree = body(
    el('ul', [el('li', ['one']), el('li', [el('p', ['two']), el('ul', [el('li', ['inner'])])])]),
    el('ol', [el('li', ['first']), el('li', ['second'])]),
  );
  assert.equal(bodyToMarkdown(tree), '- one\n- two\n\n  - inner\n\n1. first\n2. second');
});

test('blockquotes and headings', () => {
  const tree = body(el('blockquote', [el('p', ['quoted']), el('p', ['more'])]), el('h2', ['Title']));
  assert.equal(bodyToMarkdown(tree), '> quoted\n>\n> more\n\n## Title');
});

test('code blocks keep their indentation and blank lines', () => {
  const code = 'def f():\n x = 1\n\n\n return x\n';
  const tree = body(el('pre', [el('code', [code])]));
  assert.equal(bodyToMarkdown(tree), '```\ndef f():\n x = 1\n\n\n return x\n```');
});

test('line breaks, superscript, images and tables', () => {
  const tree = body(
    el('p', ['one', el('br'), 'two ', el('sup', ['up'])]),
    el('p', [el('img', [], { src: '/x.png', alt: 'cat' })]),
    el('table', [el('thead', [el('tr', [el('th', ['a']), el('th', ['b'])])]), el('tbody', [el('tr', [el('td', ['1']), el('td', ['x|y'])])])]),
  );
  assert.equal(bodyToMarkdown(tree),
    'one  \ntwo ^(up)\n\n![cat](https://www.reddit.com/x.png)\n\n| a | b |\n| --- | --- |\n| 1 | x\\|y |');
});

test('empty and missing bodies', () => {
  assert.equal(bodyToMarkdown(null), '');
  assert.equal(bodyToMarkdown(body('  \n ')), '');
});

test('comments are numbered by reply chain, orphans go to the top level', () => {
  const numbered = numberComments([
    { id: 'a', parentId: null },
    { id: 'b', parentId: 'a' },
    { id: 'c', parentId: 'b' },
    { id: 'd', parentId: 'a' },
    { id: 'e', parentId: null },
    { id: 'f', parentId: 'missing' },
  ]);
  assert.deepEqual(numbered.map(c => `${c.id}=${c.path}`), ['a=1', 'b=1.1', 'c=1.1.1', 'd=1.2', 'e=2', 'f=3']);
});

const capture = {
  url: 'https://www.reddit.com/r/test/comments/abc123/a_title/',
  capturedAt: '2026-10-04T15:00:00.000Z',
  expansion: { clicks: 5, remaining: 3, limitReached: true },
  post: {
    id: 't3_abc123', title: 'A Title: With Ünicode!', author: 'op_person', subreddit: 'test',
    permalink: '/r/test/comments/abc123/a_title/', link: 'https://www.reddit.com/r/test/comments/abc123/a_title/',
    postType: 'text', created: '2026-10-04T12:00:00.000+0000', score: 31, upvoteRatio: 0.642,
    commentCount: 54, flair: 'Rant', body: body(el('p', ['Post body'])),
  },
  comments: [
    { id: 't1_a', parentId: null, author: 'someone', created: '2026-10-04T13:00:00.000+0000', score: 2, depth: 0, permalink: '/r/test/comments/abc123/comment/a/', collapsed: false, body: body(el('p', ['Hi'])) },
    { id: 't1_b', parentId: 't1_a', author: 'op_person', created: '2026-10-04T13:05:00.000+0000', score: 5, depth: 1, permalink: '/r/test/comments/abc123/comment/b/', collapsed: false, body: body(el('p', ['Reply'])) },
    { id: 't1_d', parentId: 't1_b', author: '[deleted]', created: null, score: null, depth: 2, permalink: null, collapsed: false, body: null },
    { id: 't1_c', parentId: null, author: 'AutoModerator', created: '2026-10-04T12:00:01.000+0000', score: 1, depth: 0, permalink: '/r/test/comments/abc123/comment/c/', collapsed: true, body: null },
  ],
};

test('markdown export has the post, metadata, note and numbered comments', () => {
  const md = toMarkdown(capture);
  assert.match(md, /^# A Title: With Ünicode!\n/);
  assert.match(md, /- Score: 31 \(64% upvoted, about 70 up \/ 39 down\)/);
  assert.match(md, /- Flair: Rant/);
  assert.match(md, /- Comments: 54 on Reddit, 4 captured/);
  assert.match(md, /- URL: https:\/\/www\.reddit\.com\/r\/test\/comments\/abc123\/a_title\//);
  assert.doesNotMatch(md, /- Link:/);
  assert.match(md, /\nPost body\n/);
  assert.match(md, /Note: 3 "more replies" button\(s\) were not expanded because the click limit \(5\) was reached/);
  assert.match(md, /### \[1\] u\/someone · 2 points · 2026-10-04T13:00:00\.000\+0000\n\nHi\n/);
  assert.match(md, /### \[1\.1\] u\/op_person · OP · 5 points/);
  assert.match(md, /### \[1\.1\.1\] \[deleted\]\n/);
  assert.match(md, /### \[2\] u\/AutoModerator · 1 point · .* · collapsed by Reddit\n\n\*\(no text\)\*/);
});

test('markdown export leaves out the note when nothing is missing', () => {
  const md = toMarkdown({ ...capture, expansion: { clicks: 1, remaining: 0, limitReached: false } });
  assert.doesNotMatch(md, /Note:/);
});

test('chain markdown runs from the top comment down to the chosen one', () => {
  const [a, b, d] = capture.comments;
  const md = toChainMarkdown({ ...capture, chain: [d, b, a], complete: true, stopReason: null });
  assert.match(md, /- Comments: 54 on Reddit, 3 in this reply chain/);
  assert.match(md, /\nPost body\n/);
  assert.match(md, /## Reply chain/);
  assert.match(md, /### \[1\] u\/someone[^]*### \[2\] u\/op_person · OP[^]*### \[3\] \[deleted\]\n/);
  assert.doesNotMatch(md, /AutoModerator|Note:|Chosen comment/);
});

test('chain markdown says when the chain does not reach the post', () => {
  const [, b] = capture.comments;
  const md = toChainMarkdown({ ...capture, chain: [b], complete: false, stopReason: 'fetching them failed (Reddit answered 500)' });
  assert.match(md, /- Chosen comment: https:\/\/www\.reddit\.com\/r\/test\/comments\/abc123\/comment\/b\//);
  assert.match(md, /Note: the chain doesn't reach the post\. Earlier comments are missing because fetching them failed \(Reddit answered 500\)\./);
});

test('json export is valid, ordered and marks OP', () => {
  const data = JSON.parse(toJson(capture));
  assert.equal(data.post.body, 'Post body');
  assert.equal(data.post.permalink, 'https://www.reddit.com/r/test/comments/abc123/a_title/');
  assert.deepEqual(data.comments.map(c => [c.path, c.isOp, c.body]), [['1', false, 'Hi'], ['1.1', true, 'Reply'], ['1.1.1', false, ''], ['2', false, '']]);
});

test('file names are readable and unique per post', () => {
  assert.equal(exportFilename(capture.post, 'md'), 'test_abc123_a-title-with-unicode.md');
  assert.equal(exportFilename({ ...capture.post, title: 'x'.repeat(80) }, 'json'), `test_abc123_${'x'.repeat(50)}.json`);
});

// Feed export. Posts are made-up, shaped like readPost's output on a live
// subreddit feed (checked 2026-12-09).
const feedPost = (overrides = {}) => ({
  id: 't3_feed1', title: 'My synth hums', author: 'knob_twiddler', subreddit: 'synthtest',
  permalink: '/r/synthtest/comments/feed1/my_synth_hums/',
  link: 'https://www.reddit.com/r/synthtest/comments/feed1/my_synth_hums/',
  postType: 'text', created: '2026-12-08T20:52:46.160000+0000',
  score: 62, upvoteRatio: 0.8604651162790697, commentCount: 17, flair: null,
  body: body(el('p', ['Ground loop, probably.'])),
  ...overrides,
});

test('vote estimates come from score and ratio, and give up when they cannot', () => {
  assert.deepEqual(estimateVotes(62, 0.8604651162790697), { ups: 74, downs: 12 });
  assert.deepEqual(estimateVotes(2, 1), { ups: 2, downs: 0 });
  assert.equal(estimateVotes(0, 0.46), null);
  assert.equal(estimateVotes(3, 0.51), null);
  assert.equal(estimateVotes(5, null), null);
  assert.equal(estimateVotes(null, 0.9), null);
});

test('feed Markdown lists every post with its numbers and blurb', () => {
  const md = toFeedMarkdown({
    url: 'https://www.reddit.com/r/synthtest/',
    capturedAt: '2026-12-09T14:30:00.000Z',
    posts: [
      feedPost(),
      feedPost({
        id: 't3_feed2', title: 'Pedalboard pics', author: 'pi_pedal', postType: 'gallery', score: 0, upvoteRatio: 0.46,
        commentCount: 1, permalink: '/r/synthtest/comments/feed2/pedalboard/', link: 'https://www.reddit.com/gallery/feed2', body: null,
      }),
    ],
  });
  assert.match(md, /^# r\/synthtest\n/);
  assert.match(md, /- Posts: 2\n/);
  assert.match(md, /## 1\. My synth hums\n\n- Author: u\/knob_twiddler\n/);
  assert.match(md, /- Score: 62 \(86% upvoted, about 74 up \/ 12 down\)/);
  assert.match(md, /- Comments: 17/);
  assert.match(md, /Ground loop, probably\./);
  assert.doesNotMatch(md, /- Subreddit:/);
  assert.match(md, /## 2\. Pedalboard pics/);
  assert.match(md, /- Score: 0 \(46% upvoted\)\n/);
  assert.match(md, /- Link: https:\/\/www\.reddit\.com\/gallery\/feed2/);
  // A text post's link is its own page, so it isn't repeated.
  assert.equal(md.match(/- Link:/g).length, 1);
});

test('feed JSON carries estimates and Markdown bodies', () => {
  const data = JSON.parse(toFeedJson({
    url: 'https://www.reddit.com/r/synthtest/new/', capturedAt: '2026-12-09T14:30:00.000Z', posts: [feedPost()],
  }));
  assert.equal(data.subreddit, 'synthtest');
  assert.equal(data.posts[0].estimatedUps, 74);
  assert.equal(data.posts[0].estimatedDowns, 12);
  assert.equal(data.posts[0].body, 'Ground loop, probably.');
  assert.equal(data.posts[0].permalink, 'https://www.reddit.com/r/synthtest/comments/feed1/my_synth_hums/');
});

test('feed file names say which subreddit and when', () => {
  assert.equal(feedSubreddit('https://www.reddit.com/r/synthtest/top/?t=week'), 'synthtest');
  assert.equal(feedFilename({ url: 'https://www.reddit.com/r/synthtest/', capturedAt: '2026-12-09T14:30:12.000Z' }, 'md'),
    'synthtest_feed_2026-12-09-1430.md');
});

test('a feed blurb wrapped in a link to its own post is unwrapped, keeping paragraphs and other links', () => {
  const permalink = '/r/synthtest/comments/feed1/my_synth_hums/';
  const wrapped = body(el('a', [
    el('p', ['First ', el('a', ['r/other'], { href: '/r/other/' })]),
    el('p', ['Second']),
  ], { href: 'https://www.reddit.com' + permalink }));
  assert.equal(bodyToMarkdown(unwrapLinks(wrapped, permalink)), 'First [r/other](https://www.reddit.com/r/other/)\n\nSecond');
  const md = toFeedMarkdown({ url: 'https://www.reddit.com/r/synthtest/', capturedAt: '2026-12-09T14:30:00.000Z', posts: [feedPost({ body: wrapped })] });
  assert.match(md, /\n\nFirst \[r\/other\]\(https:\/\/www\.reddit\.com\/r\/other\/\)\n\nSecond\n/);
});

test('feed Markdown says how many posts were asked for', () => {
  const md = toFeedMarkdown({ url: 'https://www.reddit.com/r/synthtest/', capturedAt: '2026-12-09T14:30:00.000Z', wanted: 100, posts: [feedPost()] });
  assert.match(md, /- Posts: 1 \(asked for 100\)\n/);
});

test('a crosspost link to another subreddit comes out absolute', () => {
  const md = toFeedMarkdown({
    url: 'https://www.reddit.com/r/synthtest/', capturedAt: '2026-12-09T14:30:00.000Z',
    posts: [feedPost({ postType: 'crosspost', link: '/r/elsewhere/comments/xyz/original/', body: null })],
  });
  assert.match(md, /- Link: https:\/\/www\.reddit\.com\/r\/elsewhere\/comments\/xyz\/original\/\n/);
});
