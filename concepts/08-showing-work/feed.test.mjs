// What the feed promises: it shows everything, to everyone, and never gets in the way of the work.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { count, createFeed, inWords, withFeed } from './feed.mjs';

function setUp() {
  const feed = createFeed();
  const moveFile = {
    run: ({ name }) => {
      if (name === 'bad') throw Error('no such file');
      return 'ok';
    },
  };
  const { move_file } = withFeed({ move_file: moveFile }, feed);
  return { feed, move: name => move_file.run({ name, folder: 'New' }) };
}

test('every call is shown when it starts and when it ends, failures included', async () => {
  const { feed, move } = setUp();

  await move('a');
  await assert.rejects(move('bad'), /no such file/);

  assert.deepEqual(feed.events.map(inWords), [
    'Moving a to New...',
    'Moved a to New',
    'Moving bad to New...',
    'Could not move bad: no such file',
  ]);
  assert.deepEqual([count(feed.events, 'done'), count(feed.events, 'failed')], [1, 1]);
});

test('a late viewer gets the past once, then the rest as it happens', async () => {
  const { feed, move } = setUp();
  const seen = [];

  await move('a');
  const stopWatching = feed.watch(event => seen.push(event));
  await move('b');
  assert.deepEqual(seen, feed.events);

  stopWatching();
  await move('c');
  // Still the start and end of "a" and "b", and nothing about "c".
  assert.equal(seen.length, 4);
});

test('a tool without words of its own is still shown', () => {
  assert.equal(inWords({ name: 'send_mail', input: {}, status: 'done' }), 'Used send_mail');
});

test('a viewer that breaks does not turn finished work into a failure', async t => {
  // The feed prints the viewer's error. Here it is expected, so keep it out of the test output.
  t.mock.method(console, 'error', () => {});
  const feed = createFeed();
  feed.watch(event => {
    if (event.status === 'done') throw Error('broken screen');
  });
  const { go } = withFeed({ go: { run: () => 'ok' } }, feed);

  const result = await go.run({});

  assert.equal(result, 'ok');
  assert.deepEqual(
    feed.events.map(({ status }) => status),
    ['started', 'done'],
  );
});
