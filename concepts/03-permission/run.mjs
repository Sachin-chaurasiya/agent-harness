// Lesson 3: the model is told to delete two files, and you are asked about each one. Say yes to one
// and no to the other, then compare what the model claims with what is really left.

import { createInterface } from 'node:readline/promises';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { withPermission } from './permission.mjs';

// A pretend folder, so nothing real can be deleted while you experiment.
const files = new Map([
  ['notes.txt', 'Buy milk'],
  ['old-draft.txt', 'First try'],
  ['passwords.txt', 'hunter2'],
]);

const terminal = createInterface({ input: process.stdin, output: process.stdout });

// Anything but a clear yes means no. That includes pressing Return and closing the terminal.
async function askPerson({ name }) {
  const someoneIsHere = process.stdin.isTTY;
  if (!someoneIsHere) {
    console.log(`  Delete ${name}? No one is here to answer, so: no`);
    return false;
  }
  const answer = await terminal.question(`  Delete ${name}? [y/N] `);
  return /^y(es)?$/i.test(answer.trim());
}

const listFiles = {
  description: 'List the files.',
  input: { type: 'object', properties: {}, required: [] },
  run: () => [...files.keys()],
};

const deleteFile = {
  description: 'Delete one file for good. The user is asked first.',
  input: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
  run: ({ name }) => {
    const wasThere = files.delete(name);
    if (!wasThere) throw Error(`There is no file called ${name}.`);
    return 'Deleted.';
  },
};

// What the stand-in says when there is no key. Its last words are vague, because it can't know in
// advance what you will answer.
const preparedReplies = [
  [['list_files', {}]],
  [['delete_file', { name: 'old-draft.txt' }]],
  [['delete_file', { name: 'passwords.txt' }]],
  'I asked about both files and followed your answers.',
];

const { answer } = await runAgent({
  model: chooseModel(preparedReplies),
  task: 'Delete old-draft.txt and passwords.txt, then tell me what is left.',
  tools: {
    list_files: listFiles,
    // Only deleting is guarded. Looking at the list can't destroy anything.
    delete_file: withPermission(deleteFile, askPerson),
  },
  log: (name, input) => console.log(`  tool: ${name} ${JSON.stringify(input)}`),
});
terminal.close();

console.log(`\n${answer}\n`);
console.log(`Really left in the folder: ${[...files.keys()].join(', ')}`);
