import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { createJournal } from './journal.mjs';

const root = await mkdtemp(join(tmpdir(), 'lesson-recovery-'));
const desk = join(root, 'desk');
const journal = createJournal(join(root, 'journal.jsonl'));
const show = async title => console.log(`${title}\n  ${(await readdir(desk, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name).slice(desk.length + 1)).sort().join('\n  ')}\n`);
const plain = name => { if (typeof name !== 'string' || !name || name !== basename(name) || name.startsWith('.')) throw Error('Use a plain name.'); return name; };

await mkdir(desk);
for (const name of ['beach.png', 'bill.pdf', 'letter.txt']) await writeFile(join(desk, name), name);

try {
  await show('Before:');
  await runAgent({
    model: chooseModel([
      [['move_file', { name: 'beach.png', folder: 'Photos' }], ['move_file', { name: 'bill.pdf', folder: 'Papers' }], ['move_file', { name: 'letter.txt', folder: 'Papers' }]],
      'Done.',
    ]),
    task: 'Move beach.png into Photos, and bill.pdf and letter.txt into Papers.',
    tools: { move_file: {
      description: 'Move one file into a folder.',
      input: { type: 'object', properties: { name: { type: 'string' }, folder: { type: 'string' } }, required: ['name', 'folder'] },
      run: async ({ name, folder }) => { await journal.move(join(desk, plain(name)), join(desk, plain(folder), name)); return 'Moved.'; },
    } },
  });
  await show('After the agent:');
  await writeFile(join(desk, 'letter.txt'), 'A new letter you wrote in the meantime');
  console.log('Meanwhile, you write a new letter.txt.\n');
  const { restored, skipped } = await journal.undo();
  console.log(`Undo: ${restored.length} put back. Left alone: ${skipped.map(({ file, why }) => `${basename(file)} (${why})`).join(', ')}\n`);
  await show('After undo:');
} finally { await rm(root, { recursive: true }); }
