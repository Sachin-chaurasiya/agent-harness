// The support desk as a web page. Start it with: npm start
//
// The page can ask for only a few things, listed in createActions. Everything else is refused.
//
//   current-chat.mjs  the open conversation, and the pages that watch it
//   public-files.mjs  which files the browser may load
//   public/           the page itself

import { createServer } from 'node:http';
import { claude } from '../../concepts/model.mjs';
import { createCurrentChat } from './current-chat.mjs';
import { loadPublicFiles } from './public-files.mjs';

const DEFAULT_PORT = 4175;
const MAX_REQUEST_CHARACTERS = 16_384;
const MAX_REASON_CHARACTERS = 200;

// The page shows what customers and the AI write. Even if some of it got in as code, the browser would
// not run it, and could not load anything from another website.
const CONTENT_POLICY = [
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

/**
 * @param {object} options
 * @param {number} options.port 0 picks a free one, which is what the tests do.
 * @param {Function} [options.model]
 * @param {boolean} [options.canChat] Whether there is a key. Without one, only the example works.
 */
export async function startServer({
  port,
  model = claude,
  canChat = Boolean(process.env.ANTHROPIC_API_KEY),
}) {
  const files = await loadPublicFiles();
  const chat = createCurrentChat({ model, canChat });
  const actions = createActions(chat);

  const ownHosts = new Set();
  const server = createServer(async (request, response) => {
    if (!comesFromOwnPage(request, ownHosts)) {
      response.writeHead(403).end();
      return;
    }
    if (request.method === 'GET' && request.url === '/api/events') {
      chat.watch(request, response);
      return;
    }
    if (request.method === 'GET' && Object.hasOwn(files, request.url)) {
      sendFile(response, files[request.url]);
      return;
    }
    const action = findAction(request, actions);
    if (!action) {
      response.writeHead(404).end();
      return;
    }
    await runAction(action, request, response);
  });

  await listen(server, port);
  const usedPort = server.address().port;
  ownHosts.add(`localhost:${usedPort}`);
  ownHosts.add(`127.0.0.1:${usedPort}`);

  return {
    url: `http://localhost:${usedPort}`,
    close() {
      server.close();
      // Pages that watch a chat keep their connection open, and the server would wait for them.
      server.closeAllConnections();
    },
  };
}

function createActions(chat) {
  return {
    example: () => chat.startExample(),
    chat: () => chat.startChat(),
    message: ({ text }) => chat.receive(text),

    decide({ item, isApproved, reason = '' }) {
      if (typeof isApproved !== 'boolean') throw Error('Say yes or no.');
      const shortReason = String(reason).trim().slice(0, MAX_REASON_CHARACTERS);
      return chat.decide(item, { isApproved, reason: shortReason });
    },
  };
}

// This server runs on your computer, and any website open in your browser can try to reach it. Without
// this check, one could chat at your cost or read what you wrote.
function comesFromOwnPage({ headers }, ownHosts) {
  const { host, origin } = headers;
  if (!ownHosts.has(host)) return false;
  if (origin && !ownHosts.has(origin.replace('http://', ''))) return false;
  return headers['sec-fetch-site'] !== 'cross-site';
}

function findAction({ method, url, headers }, actions) {
  const name = url.startsWith('/api/') ? url.slice('/api/'.length) : '';
  // Another website can send a plain form without asking first. It can't do that with JSON.
  const isJsonPost = method === 'POST' && headers['content-type'] === 'application/json';
  return isJsonPost && Object.hasOwn(actions, name) ? actions[name] : undefined;
}

// Answers when the action is done. For a message, that is when the agent has replied.
async function runAction(action, request, response) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' };
  try {
    await action(await readBody(request));
    response.writeHead(200, headers).end('{}');
  } catch (error) {
    response.writeHead(400, headers).end(JSON.stringify({ error: error.message }));
  }
}

async function readBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    // Checked while reading, so an endless request can't fill the memory.
    if (body.length > MAX_REQUEST_CHARACTERS) throw Error('Request too large.');
  }
  return JSON.parse(body || '{}') ?? {};
}

function sendFile(response, { type, body }) {
  const headers = {
    'content-type': type,
    // The browser asks again each time, so a changed file shows up after a reload.
    'cache-control': 'no-cache',
    'content-security-policy': CONTENT_POLICY,
  };
  response.writeHead(200, headers).end(body);
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    // Only this computer can connect, not others on the same network.
    server.listen(port, '127.0.0.1', resolve);
  });
}

async function startFromTerminal() {
  const port = Number(process.env.PORT) || DEFAULT_PORT;
  try {
    const { url } = await startServer({ port });
    console.log(`Support desk: ${url}`);
  } catch (error) {
    console.error(
      error.code === 'EADDRINUSE'
        ? `Port ${port} is taken. The support desk may already be running. To use another one: PORT=4176 npm start`
        : error,
    );
    process.exit(1);
  }
}

// The tests import this file, and then nothing should start by itself.
if (process.argv[1] === import.meta.filename) await startFromTerminal();
