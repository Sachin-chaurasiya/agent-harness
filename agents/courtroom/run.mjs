// The courtroom in the terminal.
//
//   npm run terminal   your own question
//   npm run example    the made-up case, which needs no keys
//
// This file finds out what to decide and starts the case. The case itself is in court.mjs, and
// narrator.mjs tells what happens in it.

import { parseArgs } from 'node:util';
import { count, createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { claude } from '../../concepts/model.mjs';
import { runCase } from './court.mjs';
import { exa } from './exa.mjs';
import { example } from './example.mjs';
import { createNarrator } from './narrator.mjs';
import { ask, say } from './terminal.mjs';

const WAIT_SECONDS = 30;
const EXAMPLE_PAUSE_MS = 900;

const { values: given } = parseArgs({
  options: {
    example: { type: 'boolean' },
    question: { type: 'string' },
    a: { type: 'string' },
    b: { type: 'string' },
    situation: { type: 'string' },
    fact: { type: 'string' },
  },
});

// Importing concepts/model.mjs has already read the .env file.
const { ANTHROPIC_API_KEY, EXA_API_KEY } = process.env;

// Nobody can answer when the program runs inside a script, so then it asks nothing and doesn't pause.
const someoneIsThere = process.stdin.isTTY && process.stdout.isTTY;

const stop = new AbortController();
// Only the first Ctrl+C ends the case in an orderly way. A second one ends the program at once.
process.once('SIGINT', () => stop.abort());

const { outcome } = await openCase();
// A finished case ends the program now, even if an abandoned request is still on its way.
process.exit(outcome === 'failed' ? 1 : 0);

async function openCase() {
  const hasNoKeys = !ANTHROPIC_API_KEY && !EXA_API_KEY;
  if (given.example || hasNoKeys) return playExample();

  const missing = whichKeyIsMissing();
  if (missing) {
    say(
      `${missing} is missing from .env in the main folder. To see a made-up case instead: npm run example`,
      'yellow',
    );
    return { outcome: 'failed' };
  }
  return playOwnCase();
}

function whichKeyIsMissing() {
  if (!ANTHROPIC_API_KEY) return 'ANTHROPIC_API_KEY';
  if (!EXA_API_KEY) return 'EXA_API_KEY';
  return undefined;
}

function playExample() {
  say('A made-up example. The pages and replies are invented, and the referee is real.', 'yellow');
  if (!given.example) {
    say(
      'To bring your own question, add ANTHROPIC_API_KEY and EXA_API_KEY to .env in the main folder.',
      'yellow',
    );
  }

  return runCase({
    ...example,
    models: example.models(someoneIsThere ? EXAMPLE_PAUSE_MS : 0),
    feed: createToldFeed(example.sides),
    askPerson: async () => example.fact,
    signal: stop.signal,
  });
}

async function playOwnCase() {
  say(
    'What you write goes to Anthropic, and parts of it can end up in web searches sent to Exa,\nwhich may use searches to train its models. Leave out names and secrets.\n',
    'yellow',
  );

  const question = await answerTo(given.question, 'What do you need to decide? ');
  const sides = [
    (await answerTo(given.a, 'One answer  (Enter for "Yes"): ')) || 'Yes',
    (await answerTo(given.b, 'The other   (Enter for "No"):  ')) || 'No',
  ];
  const situation = await answerTo(given.situation, 'Your situation, in a sentence or two: ');

  if (stop.signal.aborted) return { outcome: 'stopped' };
  if (!question) {
    say('A case needs a question.', 'yellow');
    return { outcome: 'failed' };
  }

  const feed = createToldFeed(sides);
  const started = Date.now();
  const result = await runCase({
    question,
    sides,
    situation,
    models: { A: claude, B: claude, judge: claude },
    search: exa({ key: EXA_API_KEY }),
    feed,
    askPerson: askForFact,
    signal: stop.signal,
  });
  sayWhatItTook(feed, started);
  return result;
}

function createToldFeed(sides) {
  const feed = createFeed();
  feed.watch(createNarrator(sides));
  return feed;
}

// What was given on the command line is not asked again.
async function answerTo(value, label) {
  if (value !== undefined) return value;
  if (!someoneIsThere || stop.signal.aborted) return '';
  return ask(label, { stop });
}

async function askForFact() {
  if (given.fact !== undefined) return given.fact;
  if (!someoneIsThere) return '';
  return ask(
    `\nAnything they should know? Press Enter to go on, or it goes on by itself in ${WAIT_SECONDS} seconds.\n> `,
    { stop, seconds: WAIT_SECONDS },
  );
}

function sayWhatItTook(feed, started) {
  const seconds = Math.round((Date.now() - started) / 1000);
  const searches = count(feed.events, 'started');
  // The last event says how the case ended, and what it used.
  const { usage } = feed.events.at(-1);
  say(
    `${seconds} seconds, ${searches} searches, ${usage.input} tokens read and ${usage.output} written by the AI.`,
    'dim',
  );
}
