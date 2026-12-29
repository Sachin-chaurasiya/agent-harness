// Lesson 1: the model gets a question about this folder, which it can't see. Watch it ask for tools
// until it knows the answer. The loop itself is in agent.mjs.

import { readdir, readFile } from 'node:fs/promises';
import { chooseModel } from '../model.mjs';
import { runAgent } from './agent.mjs';

const lessonFolder = new URL('.', import.meta.url);

const tools = {
  list_files: {
    description: 'List the files in the lesson folder.',
    input: { type: 'object', properties: {} },
    run: () => readdir(lessonFolder),
  },
  read_file: {
    description: 'Read one file in the lesson folder.',
    input: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    run: async ({ name }) => {
      // The model chooses the name. Accepting only names from the list keeps it inside this folder.
      const fileNames = await readdir(lessonFolder);
      if (!fileNames.includes(name)) throw Error('No such file. Use list_files first.');
      return readFile(new URL(name, lessonFolder), 'utf8');
    },
  },
};

// What the stand-in says when there is no key: two tool requests, then the answer.
const preparedReplies = [
  [['list_files', {}]],
  [['read_file', { name: 'agent.mjs' }]],
  'The loop is in agent.mjs. It gives up after 10 steps unless you set maxSteps.',
];

// Long results are cut on the screen only. The model gets all of it.
const MAX_SHOWN = 70;

function shorten(text) {
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}... (cut)` : text;
}

const result = await runAgent({
  model: chooseModel(preparedReplies),
  task: 'Which file in this folder holds the agent loop, and after how many steps does it give up by default?',
  tools,
  log: (name, input) => console.log(`The model asks for:   ${name} ${JSON.stringify(input)}`),
  logResult: (name, { content }) => console.log(`Your code sends back: ${shorten(content)}\n`),
});

console.log(`The model asks for nothing more. It answers:\n  ${result.answer}\n`);
console.log(`The model was asked ${result.steps} times. Finished: ${result.finished}.`);
