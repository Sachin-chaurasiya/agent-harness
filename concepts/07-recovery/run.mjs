// Lesson 7: an agent moves three files, and meanwhile you write a new file with the name of one of
// them. Then everything is undone, except what would destroy your new work.

import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { plain } from '../02-tools/tools.mjs';
import { chooseModel } from '../model.mjs';
import { createJournal } from './journal.mjs';

// A throwaway folder. The journal lies next to the desk and not on it, out of the model's reach.
const root = await mkdtemp(join(tmpdir(), 'lesson-recovery-'));
const desk = join(root, 'desk');
const journal = createJournal(join(root, 'journal.jsonl'));

await mkdir(desk);
for (const name of ['beach.png', 'bill.pdf', 'letter.txt']) await writeFile(join(desk, name), name);

const tools = {
  move_file: {
    description: 'Move one file into a folder.',
    input: {
      type: 'object',
      properties: { name: { type: 'string' }, folder: { type: 'string' } },
      required: ['name', 'folder'],
    },
    run: async ({ name, folder }) => {
      // plain() is the check from lesson 2. It refuses names that point outside the desk.
      const from = join(desk, plain(name));
      const to = join(desk, plain(folder), name);
      await journal.move(from, to);
      return 'Moved.';
    },
  },
};

// What the stand-in says when there is no key.
const preparedReplies = [
  [
    ['move_file', { name: 'beach.png', folder: 'Photos' }],
    ['move_file', { name: 'bill.pdf', folder: 'Papers' }],
    ['move_file', { name: 'letter.txt', folder: 'Papers' }],
  ],
  'Done.',
];

try {
  await showDesk('Before:');

  await runAgent({
    model: chooseModel(preparedReplies),
    task: 'Move beach.png into Photos, and bill.pdf and letter.txt into Papers.',
    tools,
  });
  await showDesk('After the agent:');

  const letter = join(desk, 'letter.txt');
  await writeFile(letter, 'A new letter you wrote in the meantime');
  console.log('Meanwhile, you write a new letter.txt.\n');

  const { restored, skipped } = await journal.undo();
  const leftAlone = skipped.map(({ file, why }) => `${basename(file)} (${why})`).join(', ');
  console.log(`Undo: ${restored.length} put back. Left alone: ${leftAlone}\n`);
  await showDesk('After undo:');

  // The list of files looks the same whether or not your letter survived, so read it too.
  console.log(`letter.txt still says: "${await readFile(letter, 'utf8')}"`);
} finally {
  await rm(root, { recursive: true });
}

async function showDesk(title) {
  const entries = await readdir(desk, { recursive: true, withFileTypes: true });
  const files = entries
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .map(path => path.slice(desk.length + 1))
    .sort();
  console.log(`${title}\n  ${files.join('\n  ')}\n`);
}
