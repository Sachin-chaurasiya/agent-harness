// What the page's server promises: a page can come and go, and other websites get nothing.

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { example } from './example.mjs';
import { startServer } from './server.mjs';

const PRETEND_KEYS = { ANTHROPIC_API_KEY: 'x', EXA_API_KEY: 'x' };

const started = [];
after(() => {
  for (const app of started) app.close();
});

async function start(options) {
  const app = await startServer({ port: 0, pause: 0, ...options });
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

// Watches a case like the page does, and returns all events up to the first one of the given type.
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

test('the example runs without keys, and a page opened later sees all of it', async () => {
  const app = await start({ keys: {} });

  const ownCase = await post(app, 'open', { question: 'q', a: '', b: '', situation: '' });
  assert.match(ownCase.error, /ANTHROPIC_API_KEY and EXA_API_KEY missing/);

  await post(app, 'example');
  await followUntil(app, 'asking');
  await post(app, 'fact', { fact: example.fact });
  // The marker for "you are up to date" can come at any point.
  const events = (await followUntil(app, 'ended')).filter(event => event.type !== 'live');
  assert.equal(events[0].type, 'opened');
  assert.equal(events.at(-1).outcome, 'ruled');

  const seenByLaterPage = await followUntil(app, 'live');
  assert.deepEqual(seenByLaterPage.slice(0, -1), events);
});

test('a page that reconnects gets only what it missed', async () => {
  const app = await start();
  await post(app, 'example');
  const seen = await followUntil(app, 'asking');
  const lastButOne = seen.at(-2);

  const missed = await followUntil(app, 'live', { 'last-event-id': lastButOne.id });

  const types = missed.map(event => event.type);
  assert.deepEqual(types, ['asking', 'live']);
});

test('the case goes on by itself when nobody answers', async () => {
  const app = await start({ waitSeconds: 0.05 });

  await post(app, 'example');

  const events = await followUntil(app, 'ended');
  assert.equal(events.at(-1).outcome, 'ruled');
});

test('the case waits once the person starts typing', async () => {
  const app = await start({ waitSeconds: 0.3 });
  await post(app, 'example');
  await followUntil(app, 'asking');

  await post(app, 'wait');
  await delay(450);

  const events = await followUntil(app, 'live');
  assert.equal(events.at(-2).type, 'clock stopped');

  const answer = await post(app, 'fact', { fact: example.fact });
  assert.equal(answer.status, 200);
  assert.equal((await followUntil(app, 'ended')).at(-1).outcome, 'ruled');
});

test('one case at a time, and stopping makes room for the next', async () => {
  const app = await start();
  await post(app, 'example');
  await followUntil(app, 'asking');

  const second = await post(app, 'example');
  assert.match(second.error, /already open/);

  await post(app, 'stop');
  const events = await followUntil(app, 'ended');
  assert.equal(events.at(-1).outcome, 'stopped');

  const third = await post(app, 'example');
  assert.equal(third.status, 200);
});

test('bad input is refused with a reason', async () => {
  const app = await start({ keys: PRETEND_KEYS });
  const goodForm = { question: 'Which?', a: 'Tea', b: 'Coffee', situation: '' };
  const errorFor = async changes => (await post(app, 'open', { ...goodForm, ...changes })).error;

  assert.match(await errorFor({ question: ' ' }), /needs a question/);
  assert.match(await errorFor({ b: 'tea' }), /are the same/);
  assert.match(await errorFor({ situation: 'x'.repeat(1001) }), /at most 1000/);
  assert.match(await errorFor({ a: 5 }), /must be text/);

  const lateFact = await post(app, 'fact', { fact: 'late' });
  assert.match(lateFact.error, /already gone on/);
});

test('other websites cannot start or watch a case', async () => {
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
