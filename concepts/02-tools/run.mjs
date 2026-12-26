import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { fileTools } from './tools.mjs';

const photos = ['beach.png', 'cat.png', 'hike.png', 'sunset.png'];
const money = ['bill.pdf', 'invoice.pdf', 'receipt.pdf', 'tax.pdf'];
const music = ['demo.mp3', 'jingle.mp3', 'memo.mp3', 'ringtone.mp3'];
const plan = [['Photos', photos], ['Money', money], ['Music', music]];

const scripts = {
  small: [[['list_files', {}]], plan.flatMap(([folder, names]) => names.map(name => ['move_file', { name, folder }])), 'All 12 files are sorted.'],
  big: [[['list_files', {}]], plan.map(([folder, names]) => ['move_files', { names, folder }]), 'All 12 files are sorted.'],
};

// The same job, the same model and the same words. Only the tool changes.
for (const kind of ['small', 'big']) {
  const root = await mkdtemp(join(tmpdir(), 'lesson-tools-'));
  try {
    for (const name of [...photos, ...money, ...music]) await writeFile(join(root, name), '');
    console.log(kind === 'small' ? 'With a tool that moves one file:' : '\nWith a tool that moves many files:');
    const started = Date.now();
    let calls = 0;
    const { steps, finished } = await runAgent({
      model: chooseModel(scripts[kind]),
      task: 'Sort every file in this folder into Photos, Money and Music. Then say you are done.',
      tools: fileTools(root)[kind],
      maxSteps: 30,
      log: () => calls++,
    });
    const loose = (await readdir(root, { withFileTypes: true })).filter(entry => entry.isFile()).length;
    console.log(`  model asked ${steps} times, ${calls} tool calls, ${((Date.now() - started) / 1000).toFixed(1)} seconds, ${loose} files left over, finished: ${finished}`);
  } finally { await rm(root, { recursive: true }); }
}
