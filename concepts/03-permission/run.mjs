import { createInterface } from 'node:readline/promises';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { withPermission } from './permission.mjs';

// A pretend folder, so nothing real can be deleted while you experiment.
const files = new Map([['notes.txt', 'Buy milk'], ['old-draft.txt', 'First try'], ['passwords.txt', 'hunter2']]);
const object = properties => ({ type: 'object', properties, required: Object.keys(properties) });

const terminal = createInterface({ input: process.stdin, output: process.stdout });
// Anything but a clear yes means no. That includes pressing Return and closing the terminal.
const ask = async ({ name }) => {
  if (!process.stdin.isTTY) { console.log(`  Delete ${name}? No one is here to answer, so: no`); return false; }
  return /^y(es)?$/i.test((await terminal.question(`  Delete ${name}? [y/N] `)).trim());
};

const tools = {
  list_files: { description: 'List the files.', input: object({}), run: () => [...files.keys()] },
  delete_file: withPermission({
    description: 'Delete one file for good. The user is asked first.',
    input: object({ name: { type: 'string' } }),
    run: ({ name }) => { if (!files.delete(name)) throw Error(`There is no file called ${name}.`); return 'Deleted.'; },
  }, ask),
};

const { answer } = await runAgent({
  model: chooseModel([
    [['list_files', {}]],
    [['delete_file', { name: 'old-draft.txt' }]],
    [['delete_file', { name: 'passwords.txt' }]],
    'I asked about both files and followed your answers.',
  ]),
  task: 'Delete old-draft.txt and passwords.txt, then tell me what is left.',
  tools,
  log: (name, input) => console.log(`  tool: ${name} ${JSON.stringify(input)}`),
});
terminal.close();
console.log(`\n${answer}\n\nReally left in the folder: ${[...files.keys()].join(', ')}`);
