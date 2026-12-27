// What the tests share: made-up folders in a temporary home folder, so no real file is ever touched.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordWith } from './files/current-record.mjs';
import { operations } from './files/operations.mjs';
import { organize } from './files/organize.mjs';
import { runStore } from './undo/runs.mjs';

// The app only works inside the home folder, so the tests get one of their own.
export const home = await realpath(await mkdtemp(join(tmpdir(), 'organizer-test-')));
process.env.HOME = home;

export const RUNS_DIR = join(home, 'runs');
export const runs = runStore(RUNS_DIR);

// Makes a folder with these files in it: { 'path/name.txt': 'what it says' }.
export async function createFolder(name, files) {
  const root = join(home, name);
  await mkdir(root);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}

// Everything in a folder and what it says, so that before and after can be compared.
export async function snapshot(root) {
  const contents = {};
  const paths = await readdir(root, { recursive: true });
  for (const path of paths.sort()) {
    contents[path] = await readFile(join(root, path), 'utf8').catch(() => 'folder');
  }
  return contents;
}

// The names in a folder, in a fixed order.
export async function namesIn(...path) {
  return (await readdir(join(...path))).sort();
}

const refuseToAsk = () => assert.fail('unexpected approval request');

// Organizes a folder with a function in the place of the model. It gets the names to sort, and says
// how its round ended.
export function runWith(sortBatch, root, { events = [], ask = refuseToAsk, ...options } = {}) {
  return organize(root, {
    emit: event => events.push(event),
    signal: new AbortController().signal,
    sortBatch,
    ask,
    ...options,
  });
}

// A stand-in for a model that does this work and then says it is done.
export const finishAfter =
  (work = () => {}) =>
  async (...args) => {
    await work(...args);
    return { status: 'completed' };
  };

export async function moveTo(folder, root, path) {
  await operations.create_subdirectory(root, { name: folder });
  await operations.move_file(root, { path, directory: folder });
}

export const moveAllTo = (folder, root) => async names => {
  for (const name of names) await moveTo(folder, root, name);
};

// Records everything that happens during this work. Pass runs.start(...) for the first argument.
export async function withRecord(writeNote, work) {
  recordWith(writeNote);
  try {
    return await work();
  } finally {
    recordWith(null);
  }
}

// One complete run with a record, as the app would do it.
export async function recordedRun(id, root, sort) {
  const writeNote = await runs.start(id, root);
  await withRecord(writeNote, async () => {
    await runWith(finishAfter(sort), root);
    await writeNote({ op: 'end', status: 'done' });
  });
}

// Runs are listed by the time they started, so two of them must not start in the same millisecond.
export const waitForAnotherTime = () => new Promise(resolve => setTimeout(resolve, 5));

// Made-up keys. Put together at run time so that secret scanners do not flag this file.
const fill = (prefix, length) => prefix + 'a1B2c3D4e5F6g7H8i9J0'.repeat(5).slice(0, length);
export const KEYS = {
  anthropic: fill('sk-' + 'ant-api03-', 60),
  openai: fill('sk-' + 'proj-', 40),
  stripe: fill('sk_' + 'live_', 24),
  aws: 'AKIA' + 'ABCDEFGHIJ234567',
  github: fill('gh' + 'p_', 36),
  google: fill('AI' + 'za', 35),
  slack: 'xox' + 'b-123456789012-abcdef',
  jwt: ['ey' + 'JhbGciOiJI', 'ey' + 'JzdWIiOiIx', 'c2lnbmF0dXJl'].join('.'),
};
