// Lesson 2: the same job, the same model and the same words, done twice. Only the tool changes.
// Compare how many calls the model has to write out each time.

import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { fileTools } from './tools.mjs';

const FILES_PER_FOLDER = {
  Photos: ['beach.png', 'cat.png', 'hike.png', 'sunset.png'],
  Money: ['bill.pdf', 'invoice.pdf', 'receipt.pdf', 'tax.pdf'],
  Music: ['demo.mp3', 'jingle.mp3', 'memo.mp3', 'ringtone.mp3'],
};
const allFiles = Object.values(FILES_PER_FOLDER).flat();

await sortWith('small', 'With a tool that moves one file:');
console.log();
await sortWith('big', 'With a tool that moves many files:');

async function sortWith(kind, title) {
  // A throwaway folder, so both tools start with the same mess and nothing of yours is touched.
  const root = await mkdtemp(join(tmpdir(), 'lesson-tools-'));
  try {
    for (const name of allFiles) await writeFile(join(root, name), '');

    console.log(title);
    const started = Date.now();
    let calls = 0;
    const { steps, finished } = await runAgent({
      model: chooseModel(preparedReplies(kind)),
      task: 'Sort every file in this folder into Photos, Money and Music. Then say you are done.',
      tools: fileTools(root)[kind],
      // A model that moves its 12 files one step at a time needs more than the usual 10.
      maxSteps: 30,
      log: () => calls++,
    });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    // The model says it is done. The folder shows whether that is true.
    const leftOver = await countLooseFiles(root);
    console.log(
      `  model asked ${steps} times, ${calls} tool calls, ${seconds} seconds, ${leftOver} files left over, finished: ${finished}`,
    );
  } finally {
    await rm(root, { recursive: true });
  }
}

// Files still lying in the main folder, not in one of its subfolders.
async function countLooseFiles(root) {
  const entries = await readdir(root, { withFileTypes: true });
  return entries.filter(entry => entry.isFile()).length;
}

// What the stand-in says when there is no key: look around, move everything at once, then stop.
function preparedReplies(kind) {
  const folders = Object.entries(FILES_PER_FOLDER);
  const moves = {
    small: folders.flatMap(([folder, names]) => names.map(name => ['move_file', { name, folder }])),
    big: folders.map(([folder, names]) => ['move_files', { names, folder }]),
  };
  return [[['list_files', {}]], moves[kind], 'All 12 files are sorted.'];
}
