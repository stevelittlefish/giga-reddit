// Checks that chain.js climbs from a comment to the post without falling off,
// looping, or picking up strangers along the way.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCommentId, isComplete, nextPage, extendChain, climb } from '../../../features/export/chain.js';

const comment = (id, parentId) => ({ id, parentId, parentPermalink: parentId ? `/r/test/comments/abc/comment/${parentId.slice(3)}/` : null });

test('comment IDs are t1_, posts and missing parents are not', () => {
  assert.equal(isCommentId('t1_abc'), true);
  assert.equal(isCommentId('t3_abc'), false);
  assert.equal(isCommentId(null), false);
});

test('a chain is complete once its top comment has no comment above it', () => {
  assert.equal(isComplete([comment('t1_c', 't1_b'), comment('t1_b', null)]), true);
  assert.equal(isComplete([comment('t1_c', 't1_b'), comment('t1_b', 't3_post')]), true);
  assert.equal(isComplete([comment('t1_c', 't1_b')]), false);
  assert.equal(isComplete([]), false);
});

test('the next page is the top comment\'s parent page, until the chain is complete', () => {
  assert.equal(nextPage([comment('t1_c', 't1_b')]), '/r/test/comments/abc/comment/b/');
  assert.equal(nextPage([comment('t1_c', null)]), null);
  assert.equal(nextPage([{ id: 't1_c', parentId: 't1_b', parentPermalink: null }]), null);
});

test('extending follows parents upwards and ignores siblings and the chain\'s own comments', () => {
  const chain = [comment('t1_e', 't1_d'), comment('t1_d', 't1_c')];
  const found = [
    comment('t1_a', null), comment('t1_b', 't1_a'), comment('t1_x', 't1_a'),
    comment('t1_c', 't1_b'), comment('t1_d', 't1_c'),
  ];
  const longer = extendChain(chain, found);
  assert.deepEqual(longer.map(c => c.id), ['t1_e', 't1_d', 't1_c', 't1_b', 't1_a']);
  assert.equal(chain.length, 2, 'the original chain is untouched');
});

test('extending stops at a gap and never loops', () => {
  assert.deepEqual(extendChain([comment('t1_c', 't1_b')], [comment('t1_a', null)]).map(c => c.id), ['t1_c']);
  const loop = extendChain([comment('t1_c', 't1_b')], [comment('t1_b', 't1_a'), comment('t1_a', 't1_b')]);
  assert.deepEqual(loop.map(c => c.id), ['t1_c', 't1_b', 't1_a']);
});

// A pretend Reddit where each comment's page adds one new ancestor per fetch,
// as live Reddit did on 2026-12-04 (10 fetches gained 10 comments).
const thread = ['t1_a', 't1_b', 't1_c', 't1_d', 't1_e', 't1_f'].map((id, i, ids) => comment(id, ids[i - 1] || null));
const fakeReddit = fetched => async path => {
  fetched.push(path);
  const i = thread.findIndex(c => path.endsWith(`/${c.id.slice(3)}/`));
  return { post: { body: { tag: 'div', children: ['text'] } }, comments: thread.slice(i, i + 2) };
};

test('climbing stops after its page budget and carries on from there next time', async () => {
  const fetched = [];
  const steps = [];
  const first = await climb([thread[5]], fakeReddit(fetched), { maxPages: 2, onProgress: chain => steps.push(chain.length) });
  assert.deepEqual(first.chain.map(c => c.id), ['t1_f', 't1_e', 't1_d']);
  assert.equal(first.stopReason, null, 'running out of budget is a pause, not a failure');
  assert.deepEqual(steps, [2, 3]);
  assert.ok(first.postBody);

  const second = await climb(first.chain, fakeReddit(fetched), { maxPages: 10 });
  assert.deepEqual(second.chain.map(c => c.id), ['t1_f', 't1_e', 't1_d', 't1_c', 't1_b', 't1_a']);
  assert.equal(isComplete(second.chain), true);
  assert.equal(second.stopReason, null);
  assert.equal(fetched.length, 5, 'no fetching once the post is reached');
});

test('climbing says why it stopped short', async () => {
  const failing = await climb([thread[5]], async () => { throw new Error('Reddit answered 500'); }, { maxPages: 5 });
  assert.equal(failing.stopReason, 'fetching them failed (Reddit answered 500)');
  assert.equal(failing.chain.length, 1);

  const empty = await climb([thread[5]], async () => ({ post: null, comments: [] }), { maxPages: 5 });
  assert.equal(empty.stopReason, "Reddit's page for them didn't include them");

  const unlinked = await climb([{ id: 't1_f', parentId: 't1_e', parentPermalink: null }], async () => assert.fail('no fetch'), { maxPages: 5 });
  assert.equal(unlinked.stopReason, 'Reddit gives no link to them');
});
