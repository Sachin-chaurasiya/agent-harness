import assert from 'node:assert/strict';
import { test } from 'node:test';
import { count, createFeed, inWords, withFeed } from './feed.mjs';

const setup = () => {
  const feed = createFeed();
  const { move_file } = withFeed({ move_file: { run: ({ name }) => { if (name === 'bad') throw Error('no such file'); return 'ok'; } } }, feed);
  return { feed, move: name => move_file.run({ name, folder: 'New' }) };
};

test('every call is shown when it starts and when it ends, failures included', async () => {
  const { feed, move } = setup();
  await move('a');
  await assert.rejects(move('bad'), /no such file/);
  assert.deepEqual(feed.events.map(inWords), ['Moving a to New...', 'Moved a to New', 'Moving bad to New...', 'Could not move bad: no such file']);
  assert.deepEqual([count(feed.events, 'done'), count(feed.events, 'failed')], [1, 1]);
});

test('a late viewer gets the past once, then the rest as it happens', async () => {
  const { feed, move } = setup(), seen = [];
  await move('a');
  const leave = feed.watch(event => seen.push(event));
  await move('b');
  assert.deepEqual(seen, feed.events);
  leave();
  await move('c');
  assert.equal(seen.length, 4);
});

test('a tool without words of its own is still shown', () => {
  assert.equal(inWords({ name: 'send_mail', input: {}, status: 'done' }), 'Used send_mail');
});

test('a viewer that breaks does not turn finished work into a failure', async t => {
  t.mock.method(console, 'error', () => {});
  const feed = createFeed();
  feed.watch(event => { if (event.status === 'done') throw Error('broken screen'); });
  assert.equal(await withFeed({ go: { run: () => 'ok' } }, feed).go.run({}), 'ok');
  assert.deepEqual(feed.events.map(({ status }) => status), ['started', 'done']);
});
