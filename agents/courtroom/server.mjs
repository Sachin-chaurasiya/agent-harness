import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { claude } from '../../concepts/model.mjs';
import { runCase } from './court.mjs';
import { exa } from './exa.mjs';
import { example } from './example.mjs';

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', woff2: 'font/woff2' };
const POLICY = "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const files = Object.fromEntries(await Promise.all(['index.html', 'app.css', 'app.js', 'archivo.woff2'].map(async name =>
  [name === 'index.html' ? '/' : `/${name}`, { body: await readFile(new URL(`public/${name}`, import.meta.url)), type: TYPES[name.split('.')[1]] }])));

const line = (value, most, name) => {
  if (typeof value !== 'string' || value.length > most) throw Error(`${name} must be text of at most ${most} characters.`);
  return value.trim();
};

async function readBody(req) {
  let body = '';
  for await (const chunk of req) if ((body += chunk).length > 8192) throw Error('Request too large.');
  return JSON.parse(body || '{}');
}

export async function startServer({ port = 4174, keys = process.env, model = claude, search, waitSeconds = 30, pause = 1800 } = {}) {
  const missing = ['ANTHROPIC_API_KEY', 'EXA_API_KEY'].filter(name => !keys[name]);
  const setup = { missing, example: { question: example.question, sides: example.sides, situation: example.situation, fact: example.fact } };
  // The case belongs to the app, not to a page: a reload replays it and carries on.
  let current = null;
  const viewers = new Set();
  const frame = (run, index) => `id: ${run.key}/${index}\ndata: ${JSON.stringify(run.feed.events[index])}\n\n`;

  function open(details) {
    if (current?.running) throw Error('A case is already open. Stop it first.');
    const run = current = { key: randomUUID(), feed: createFeed(), stop: new AbortController(), running: true };
    run.feed.watch(() => { if (run === current) for (const res of viewers) res.write(frame(run, run.feed.events.length - 1)); });
    // Goes on by itself unless the person starts typing.
    const askPerson = signal => new Promise(resolve => {
      const finish = fact => { clearTimeout(timer); run.asking = null; resolve(fact); };
      const timer = setTimeout(finish, waitSeconds * 1000, details.fact ?? '');
      signal.addEventListener('abort', () => finish(''), { once: true });
      run.asking = { finish, wait() { clearTimeout(timer); run.feed.add({ type: 'clock stopped' }); } };
      run.feed.add({ type: 'asking', until: Date.now() + waitSeconds * 1000, ...(details.fact && { prepared: details.fact }) });
    });
    // Not awaited: the page follows along through /api/events.
    runCase({ ...details, feed: run.feed, askPerson, signal: run.stop.signal }).finally(() => { run.running = false; });
  }

  const api = {
    example: () => open({ ...example, models: example.models(pause) }),
    open({ question, a, b, situation }) {
      if (missing.length) throw Error(`${missing.join(' and ')} missing from .env in the main folder.`);
      const asked = line(question, 300, 'The question');
      if (!asked) throw Error('A case needs a question.');
      const sides = [line(a, 80, 'An answer') || 'Yes', line(b, 80, 'An answer') || 'No'];
      if (sides[0].toLowerCase() === sides[1].toLowerCase()) throw Error('The two answers are the same. A case needs two different ones.');
      open({ question: asked, sides, situation: line(situation, 1000, 'Your situation'), models: { A: model, B: model, judge: model }, search: search ?? exa({ key: keys.EXA_API_KEY }) });
    },
    wait: () => current?.asking?.wait(),
    fact({ fact }) {
      if (!current?.asking) throw Error('The case has already gone on.');
      current.asking.finish(line(fact, 500, 'What you add'));
    },
    stop: () => current?.stop.abort(),
  };

  function watch(req, res) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    const [key, index] = String(req.headers['last-event-id'] ?? '').split('/');
    if (current) for (let i = key === current.key ? Number(index) + 1 : 0; i < current.feed.events.length; i++) res.write(frame(current, i));
    res.write(`event: live\ndata: ${JSON.stringify({ key: current?.key ?? null, ...setup })}\n\n`);
    viewers.add(res);
    const beat = setInterval(() => res.write(': still here\n\n'), 15_000);
    res.on('close', () => { clearInterval(beat); viewers.delete(res); });
  }

  const hosts = new Set();
  const server = createServer(async (req, res) => {
    // Other websites open in the browser must not be able to start or watch a case.
    const { origin, host } = req.headers;
    if (!hosts.has(host) || (origin && !hosts.has(origin.replace('http://', ''))) || req.headers['sec-fetch-site'] === 'cross-site') return res.writeHead(403).end();
    if (req.method === 'GET' && req.url === '/api/events') return watch(req, res);
    if (req.method === 'GET' && Object.hasOwn(files, req.url)) {
      const { body, type } = files[req.url];
      return res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache', 'content-security-policy': POLICY }).end(body);
    }
    const name = req.url.startsWith('/api/') ? req.url.slice(5) : '';
    if (req.method !== 'POST' || !Object.hasOwn(api, name) || req.headers['content-type'] !== 'application/json') return res.writeHead(404).end();
    let status = 200, data = {};
    try { api[name](await readBody(req)); } catch (error) { status = 400; data = { error: error.message }; }
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  const { port: at } = server.address();
  for (const name of ['localhost', '127.0.0.1']) hosts.add(`${name}:${at}`);
  return { url: `http://localhost:${at}`, close: () => { current?.stop.abort(); server.close(); server.closeAllConnections(); } };
}

if (process.argv[1] === import.meta.filename) {
  const port = Number(process.env.PORT) || 4174;
  startServer({ port }).then(({ url }) => console.log(`Courtroom: ${url}`), error => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is taken. The courtroom may already be running. To use another one: PORT=4175 npm start` : error);
    process.exit(1);
  });
}
