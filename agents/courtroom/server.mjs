// The courtroom as a web page. Start it with: npm start
//
// The page can ask for only a few things, listed in createActions. Everything else is refused.
//
//   current-case.mjs  the open case, and the pages that watch it
//   public-files.mjs  which files the browser may load
//   public/           the page itself

import { createServer } from 'node:http';
import { claude } from '../../concepts/model.mjs';
import { createCurrentCase } from './current-case.mjs';
import { exa } from './exa.mjs';
import { example } from './example.mjs';
import { MAX_CHARACTERS } from './limits.mjs';
import { loadPublicFiles } from './public-files.mjs';

const DEFAULT_PORT = 4174;
const MAX_REQUEST_CHARACTERS = 8192;

// The page shows text from strangers. Even if some of it got in as code, the browser would not run it,
// and could not load anything from another website.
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
 * @param {object} [options.keys] Where to find ANTHROPIC_API_KEY and EXA_API_KEY.
 * @param {number} [options.waitSeconds] How long the person has to start adding a fact.
 * @param {number} [options.pause] Milliseconds between the replies of the made-up case.
 */
export async function startServer({ port, keys = process.env, waitSeconds = 30, pause = 1800 }) {
  const files = await loadPublicFiles();
  const missingKeys = ['ANTHROPIC_API_KEY', 'EXA_API_KEY'].filter(name => !keys[name]);

  // What the page needs to know before a case is open. It learns which keys are missing, never the keys.
  const setup = {
    missing: missingKeys,
    example: {
      question: example.question,
      sides: example.sides,
      situation: example.situation,
    },
  };
  const currentCase = createCurrentCase({ waitSeconds, setup });
  const actions = createActions(currentCase, { keys, missingKeys, pause });

  const ownHosts = new Set();
  const server = createServer(async (request, response) => {
    if (!comesFromOwnPage(request, ownHosts)) {
      response.writeHead(403).end();
      return;
    }
    if (request.method === 'GET' && request.url === '/api/events') {
      currentCase.watch(request, response);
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
      currentCase.stop();
      server.close();
      // Pages that watch a case keep their connection open, and the server would wait for them.
      server.closeAllConnections();
    },
  };
}

function createActions(currentCase, { keys, missingKeys, pause }) {
  return {
    example: () => currentCase.open({ ...example, models: example.models(pause) }),

    open(form) {
      if (missingKeys.length > 0) {
        throw Error(`${missingKeys.join(' and ')} missing from .env in the main folder.`);
      }
      currentCase.open({
        ...checkForm(form),
        models: { A: claude, B: claude, judge: claude },
        search: exa({ key: keys.EXA_API_KEY }),
      });
    },

    // The person has started typing, so the case should not go on without them.
    wait: () => currentCase.stopClock(),

    fact({ fact }) {
      const question = currentCase.openQuestion();
      question.answer(checkText(fact, MAX_CHARACTERS.fact, 'What you add'));
    },

    stop: () => currentCase.stop(),
  };
}

function checkForm({ question, a, b, situation }) {
  const checkedQuestion = checkText(question, 300, 'The question');
  if (!checkedQuestion) throw Error('A case needs a question.');

  const sides = [checkText(a, 80, 'An answer') || 'Yes', checkText(b, 80, 'An answer') || 'No'];
  if (sides[0].toLowerCase() === sides[1].toLowerCase()) {
    throw Error('The two answers are the same. A case needs two different ones.');
  }

  return {
    question: checkedQuestion,
    sides,
    situation: checkText(situation, 1000, 'Your situation'),
  };
}

function checkText(value, maxCharacters, name) {
  if (typeof value !== 'string' || value.length > maxCharacters) {
    throw Error(`${name} must be text of at most ${maxCharacters} characters.`);
  }
  return value.trim();
}

// This server runs on your computer, and any website open in your browser can try to reach it. Without
// this check, one could start a case at your cost or read what you wrote.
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

async function runAction(action, request, response) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' };
  try {
    action(await readBody(request));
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
    console.log(`Courtroom: ${url}`);
  } catch (error) {
    console.error(
      error.code === 'EADDRINUSE'
        ? `Port ${port} is taken. The courtroom may already be running. To use another one: PORT=4180 npm start`
        : error,
    );
    process.exit(1);
  }
}

// The tests import this file, and then nothing should start by itself.
if (process.argv[1] === import.meta.filename) await startFromTerminal();
