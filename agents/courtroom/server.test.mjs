import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, test } from 'node:test';
import { example } from './example.mjs';
import { startServer } from './server.mjs';

const keys = { ANTHROPIC_API_KEY: 'x', EXA_API_KEY: 'x' };
const open = [];
after(() => { for (const app of open) app.close(); });
async function start(options) { const app = await startServer({ port: 0, pause: 0, ...options }); open.push(app); return app; }
const post = async (app, name, body = {}) => { const res = await fetch(`${app.url}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: res.status, ...await res.json() }; };

// Reads the event stream until something it is waiting for arrives.
async function follow(app, done, headers) {
  const stop = new AbortController();
  const events = [];
  let text = '';
  const res = await fetch(`${app.url}/api/events`, { headers, signal: AbortSignal.any([stop.signal, AbortSignal.timeout(5000)]) });
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    text += chunk;
    for (let end; (end = text.indexOf('\n\n')) >= 0; text = text.slice(end + 2)) {
      const part = Object.fromEntries(text.slice(0, end).split('\n').map(row => [row.split(': ')[0], row.slice(row.indexOf(': ') + 2)]));
      if (part.data) events.push({ ...JSON.parse(part.data), id: part.id, ...(part.event && { type: part.event }) });
      if (events.length && done(events.at(-1))) { stop.abort(); return events; }
    }
  }
}
const ended = ({ type }) => type === 'ended', asking = ({ type }) => type === 'asking', live = ({ type }) => type === 'live';

test('the example runs without keys, and a page opened later sees all of it', async () => {
  const app = await start({ keys: {} });
  assert.match((await post(app, 'open', { question: 'q', a: '', b: '', situation: '' })).error, /ANTHROPIC_API_KEY and EXA_API_KEY missing/);
  await post(app, 'example');
  await follow(app, asking);
  await post(app, 'fact', { fact: example.fact });
  const events = (await follow(app, ended)).filter(event => !live(event)); // the marker for "you are up to date" can come at any point
  assert.equal(events.at(-1).outcome, 'ruled');
  assert.equal(events[0].type, 'opened');
  assert.deepEqual((await follow(app, live)).slice(0, -1), events);
});

test('a page that reconnects gets only what it missed', async () => {
  const app = await start();
  await post(app, 'example');
  const seen = await follow(app, asking);
  const missed = await follow(app, live, { 'last-event-id': seen.at(-2).id });
  assert.deepEqual(missed.map(({ type }) => type), ['asking', 'live']);
});

test('the case goes on by itself, unless the person starts typing', async () => {
  const quick = await start({ waitSeconds: 0.05 });
  await post(quick, 'example');
  assert.equal((await follow(quick, ended)).at(-1).outcome, 'ruled');

  const slow = await start({ waitSeconds: 0.3 });
  await post(slow, 'example');
  await follow(slow, asking);
  await post(slow, 'wait');
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal((await follow(slow, live)).at(-2).type, 'clock stopped');
  assert.equal((await post(slow, 'fact', { fact: example.fact })).status, 200);
  assert.equal((await follow(slow, ended)).at(-1).outcome, 'ruled');
});

test('one case at a time, and stopping makes room for the next', async () => {
  const app = await start();
  await post(app, 'example');
  await follow(app, asking);
  assert.match((await post(app, 'example')).error, /already open/);
  await post(app, 'stop');
  assert.equal((await follow(app, ended)).at(-1).outcome, 'stopped');
  assert.equal((await post(app, 'example')).status, 200);
});

test('bad input is refused with a reason', async () => {
  const app = await start({ keys });
  const ask = more => post(app, 'open', { question: 'Which?', a: 'Tea', b: 'Coffee', situation: '', ...more });
  assert.match((await ask({ question: ' ' })).error, /needs a question/);
  assert.match((await ask({ b: 'tea' })).error, /are the same/);
  assert.match((await ask({ situation: 'x'.repeat(1001) })).error, /at most 1000/);
  assert.match((await ask({ a: 5 })).error, /must be text/);
  assert.match((await post(app, 'fact', { fact: 'late' })).error, /already gone on/);
});

test('other websites cannot start or watch a case', async () => {
  const app = await start();
  const { port } = new URL(app.url);
  const status = (method, path, headers) => new Promise((resolve, reject) => request({ port, host: '127.0.0.1', method, path, headers }, res => { resolve(res.statusCode); res.destroy(); }).on('error', reject).end());
  const host = `localhost:${port}`, json = { 'content-type': 'application/json' };
  assert.equal(await status('POST', '/api/example', { host, ...json, origin: 'https://evil.example' }), 403);
  assert.equal(await status('GET', '/api/events', { host: 'evil.example' }), 403);
  assert.equal(await status('GET', '/api/events', { host, 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await status('POST', '/api/example', { host, 'content-type': 'text/plain' }), 404);
  assert.equal(await status('GET', '/server.mjs', { host }), 404);
  assert.equal(await status('GET', '/', { host }), 200);
});
