// The file organizer: a small web server that runs on this computer. Start reading here.
//
// It answers the page, and starts and stops everything else. Where to find what:
//
//   web/     what the page can ask for (api.mjs), and one run from start to end (start-run.mjs)
//   files/   what happens to the files, and every safety check (organize.mjs, operations.mjs)
//   agent/   the model, what it is told, and one round of sorting (sort-batch.mjs)
//   undo/    the record of every run, and how to put things back (runs.mjs)
//   public/  the page itself
//
// To follow one run: web/start-run.mjs, then files/organize.mjs, then agent/sort-batch.mjs.

import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { startHarness, stopHarness } from './agent/harness.mjs';
import { savedPreferences, searchMemory } from './agent/memory.mjs';
import { model } from './agent/model.mjs';
import { PORT } from './settings.mjs';
import { api } from './web/api.mjs';
import { currentRun, watch } from './web/live-run.mjs';
import { isBusy } from './web/one-at-a-time.mjs';
import { loadPageFiles } from './web/page-files.mjs';

// Room for a path and an answer. No request from the page needs more.
const MAX_REQUEST_CHARACTERS = 8192;

// How long a run gets to finish its current step when the app is closed: 30 times 100 ms.
const SHUTDOWN_CHECKS = 30;
const SHUTDOWN_CHECK_MS = 100;

const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

// The page may load only its own files and talk only to this app. So even if a file name could smuggle
// a script into the page, it would not run, and nothing could be sent elsewhere.
const PAGE_POLICY = [
  "default-src 'none'",
  "style-src 'self'",
  "script-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const pageFiles = await loadPageFiles();
const server = createServer(handleRequest);

async function handleRequest(request, response) {
  const { method, url, headers } = request;
  if (isFromAnotherSite(headers)) return response.writeHead(403).end();

  if (method === 'GET' && url === '/api/events') return watch(request, response);
  if (method === 'GET' && pageFiles.has(url)) return sendPageFile(response, pageFiles.get(url));

  const name = url.startsWith('/api/') ? url.slice('/api/'.length) : '';
  // A form on another website can send a POST too, but not with this content type.
  const isApiCall = method === 'POST' && headers['content-type'] === 'application/json';
  if (!isApiCall || !Object.hasOwn(api, name)) return response.writeHead(404).end();
  await answerApiCall(request, response, name);
}

// Other websites open in the browser must not be able to start or watch a run.
function isFromAnotherSite({ host, origin, 'sec-fetch-site': site }) {
  if (!HOSTS.has(host)) return true;
  if (origin && !HOSTS.has(origin.replace('http://', ''))) return true;
  return site === 'cross-site';
}

function sendPageFile(response, { body, type }) {
  response.writeHead(200, {
    'content-type': type,
    'cache-control': 'no-cache',
    'content-security-policy': PAGE_POLICY,
  });
  response.end(body);
}

async function answerApiCall(request, response, name) {
  let status = 200;
  let data;
  try {
    data = await api[name](await readBody(request));
  } catch (error) {
    status = 400;
    data = { error: error.message };
  }
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > MAX_REQUEST_CHARACTERS) throw Error('Request too large.');
  }
  return JSON.parse(body || '{}');
}

function listen() {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });
}

function explainStartFailure(error) {
  if (error.code !== 'EADDRINUSE') return error;
  return `Port ${PORT} is taken. The file organizer may already be running. To use another one: PORT=4175 npm start`;
}

async function shutDown() {
  // Lets a run in progress write how it ended, so it can still be undone.
  currentRun()?.stop.abort();
  for (let check = 0; isBusy() && check < SHUTDOWN_CHECKS; check++) await delay(SHUTDOWN_CHECK_MS);

  server.close();
  // Every open page keeps a connection for events, and close() alone would wait for those.
  server.closeAllConnections();
  await stopHarness();
  process.exit();
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);

// The port first: a second copy must not touch the state of the one that is already running.
try {
  await listen();
} catch (error) {
  console.error(explainStartFailure(error));
  process.exit(1);
}
await startHarness();
console.log(`File organizer: http://localhost:${PORT} (model: ${model ?? 'not set'})`);

// So the page can show what was saved earlier. If it fails, the next run will look again.
if (model && !savedPreferences()) searchMemory().catch(() => {});
