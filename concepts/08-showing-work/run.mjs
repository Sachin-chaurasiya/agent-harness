// Lesson 8: three files should be moved, but one of them does not exist. You see each step live,
// and then someone who joins late gets the same story.

import { setTimeout as delay } from 'node:timers/promises';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { count, createFeed, inWords, withFeed } from './feed.mjs';

// Slow enough to see each step start before it ends.
const PAUSE = 400;

// A pretend folder. Note that holiday.mov is not in it.
const files = new Set(['beach.png', 'bill.pdf', 'letter.txt']);

const moveFile = {
  description: 'Move one file into a folder.',
  input: {
    type: 'object',
    properties: { name: { type: 'string' }, folder: { type: 'string' } },
    required: ['name', 'folder'],
  },
  run: async ({ name }) => {
    await delay(PAUSE);
    const wasThere = files.delete(name);
    if (!wasThere) throw Error('there is no such file');
    return 'Moved.';
  },
};

// What the stand-in says when there is no key.
const preparedReplies = [
  [
    ['move_file', { name: 'beach.png', folder: 'Photos' }],
    ['move_file', { name: 'bill.pdf', folder: 'Papers' }],
    ['move_file', { name: 'holiday.mov', folder: 'Videos' }],
  ],
  'I moved beach.png and bill.pdf, but holiday.mov could not be moved because there is no such file.',
];

const feed = createFeed();

console.log('Watching from the start:');
feed.watch(event => console.log(`  ${inWords(event)}`));

const { answer } = await runAgent({
  model: chooseModel(preparedReplies),
  task: 'Move beach.png to Photos, bill.pdf to Papers and holiday.mov to Videos. Then sum up in one sentence.',
  tools: withFeed({ move_file: moveFile }, feed),
});

console.log('\nSomeone who joins now sees the same story:');
feed.watch(event => {
  // Everything is over by now, so only how each step ended is still of interest.
  if (event.status !== 'started') console.log(`  ${inWords(event)}`);
});

const moved = count(feed.events, 'done', 'move_file');
const failed = count(feed.events, 'failed', 'move_file');
console.log(`\nWhat the model says:  ${answer}`);
console.log(`What the feed counts: ${moved} moved, ${failed} failed`);
