// What the page's server promises: a page can come and go, and other websites get nothing.

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, test } from 'node:test';
import { scripted } from '../../concepts/model.mjs';
import { startServer } from './server.mjs';

const started = [];
after(() => {
  for (const app of started) app.close();
});

async function start(replies = []) {
  const app = await startServer({ port: 0, model: scripted(replies), canChat: true });
  started.push(app);
  return app;
}

async function post(app, action, body = {}) {
  const response = await fetch(`${app.url}/api/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, ...(await response.json()) };
}

// Watches like the page does, and returns all events up to the first one of the given type.
async function followUntil(app, type, headers) {
  const stop = new AbortController();
  const response = await fetch(`${app.url}/api/events`, {
    headers,
    signal: AbortSignal.any([stop.signal, AbortSignal.timeout(5000)]),
  });

  const events = [];
  let unread = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const messages = (unread + chunk).split('\n\n');
    // The last part may be only half a message. The rest of it comes with the next chunk.
    unread = messages.pop();

    for (const message of messages) {
      const event = parseMessage(message);
      if (!event) continue;
      events.push(event);
      if (event.type === type) {
        stop.abort();
        return events;
      }
    }
  }
}

// A message has one field per line, such as "id: ..." and "data: ...". Heartbeats have no data.
function parseMessage(message) {
  const fields = {};
  for (const line of message.split('\n')) {
    const colon = line.indexOf(': ');
    fields[line.slice(0, colon)] = line.slice(colon + 2);
  }
  if (!fields.data) return undefined;
  const event = { ...JSON.parse(fields.data), id: fields.id };
  if (fields.event) event.type = fields.event;
  return event;
}

const refundFloorLamp = [['refund', { order: '1002', item: '1002-1', reason: 'Too tall' }]];

test('the made-up chat plays without a key, and a page opened later sees all of it', async () => {
  const app = await startServer({ port: 0, canChat: false });
  started.push(app);

  assert.match((await post(app, 'chat')).error, /ANTHROPIC_API_KEY is missing/);
  await post(app, 'example');
  const events = (await followUntil(app, 'example over')).filter(({ type }) => type !== 'live');
  const seenByLaterPage = await followUntil(app, 'live');

  assert.equal(events.filter(({ type }) => type === 'receipt').length, 3);
  assert.deepEqual(seenByLaterPage.slice(0, -1), events);
});

test('a person can chat, and decide as the colleague', async () => {
  const app = await start([refundFloorLamp, 'It waits.']);
  await post(app, 'chat');

  await post(app, 'message', { text: 'Refund the floor lamp.' });
  const events = await followUntil(app, 'agent');
  const checks = events.filter(({ type }) => type === 'check');
  assert.deepEqual(
    checks.map(({ check, passed }) => [check, passed]),
    [
      ['known', true],
      ['own', true],
      ['rules', true],
      ['small', false],
    ],
  );

  // Neither a missing answer nor a text such as "false" may count as a yes.
  for (const isApproved of [undefined, 'false', 1]) {
    const vague = await post(app, 'decide', { item: '1002-1', isApproved });
    assert.match(vague.error, /yes or no/);
  }
  await post(app, 'decide', { item: '1002-1', isApproved: true });
  assert.equal((await followUntil(app, 'receipt')).at(-1).price, 85_00);
  const again = await post(app, 'decide', { item: '1002-1', isApproved: true });
  assert.match(again.error, /no longer open/);
});

test('a page that reconnects gets only what it missed', async () => {
  const app = await start(['Hello Ada.']);
  await post(app, 'chat');
  await post(app, 'message', { text: 'Hi' });
  const seen = await followUntil(app, 'agent');
  const lastButOne = seen.at(-2);

  const missed = await followUntil(app, 'live', { 'last-event-id': lastButOne.id });

  assert.deepEqual(
    missed.map(({ type }) => type),
    ['agent', 'live'],
  );
});

test('a new chat starts from nothing', async () => {
  const app = await start([refundFloorLamp, 'It waits.']);
  await post(app, 'chat');
  await post(app, 'message', { text: 'Refund the floor lamp.' });

  await post(app, 'chat');

  const types = (await followUntil(app, 'live')).map(({ type }) => type);
  assert.deepEqual(types, ['opened', 'live']);
  const oldRequest = await post(app, 'decide', { item: '1002-1', isApproved: true });
  assert.match(oldRequest.error, /no longer open/);
});

test('nobody can write into the made-up chat, or before one has begun', async () => {
  const app = await start();
  assert.match((await post(app, 'message', { text: 'Hi' })).error, /Start a chat first/);

  await post(app, 'example');

  assert.match((await post(app, 'message', { text: 'Hi' })).error, /Start a chat first/);
});

test('what stays hidden is shown to the person, but never part of what the AI is given', async () => {
  const app = await start(['Hello.']);
  await post(app, 'chat');
  await post(app, 'message', { text: 'What did you write about me?' });

  const events = await followUntil(app, 'agent');

  const { hidden } = events.find(({ type }) => type === 'opened');
  const { text } = events.find(({ type }) => type === 'context');
  assert.equal(hidden.staffNotes.length, 2);
  for (const secret of [hidden.card, ...hidden.staffNotes]) assert.ok(!text.includes(secret));
});

test('other websites cannot chat or watch', async () => {
  const app = await start();
  const { port } = new URL(app.url);
  const host = `localhost:${port}`;
  const json = { 'content-type': 'application/json' };

  // Not fetch, because fetch doesn't let us pretend to be another website.
  const statusOf = (method, path, headers) =>
    new Promise((resolve, reject) => {
      const outgoing = request({ port, host: '127.0.0.1', method, path, headers }, response => {
        resolve(response.statusCode);
        response.destroy();
      });
      outgoing.on('error', reject).end();
    });

  const fromEvilPage = { host, ...json, origin: 'https://evil.example' };
  assert.equal(await statusOf('POST', '/api/example', fromEvilPage), 403);
  assert.equal(await statusOf('GET', '/api/events', { host: 'evil.example' }), 403);
  assert.equal(await statusOf('GET', '/api/events', { host, 'sec-fetch-site': 'cross-site' }), 403);

  const plainForm = { host, 'content-type': 'text/plain' };
  assert.equal(await statusOf('POST', '/api/example', plainForm), 404);
  assert.equal(await statusOf('GET', '/server.mjs', { host }), 404);
  assert.equal(await statusOf('GET', '/', { host }), 200);
});
