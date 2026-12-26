import assert from 'node:assert/strict';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileTools } from './tools.mjs';

async function folder(...names) {
  const root = await mkdtemp(join(tmpdir(), 'tools-test-'));
  for (const name of names) await writeFile(join(root, name), '');
  return root;
}

test('one bad name does not stop the others, and is reported', async () => {
  const root = await folder('a.txt', 'b.txt');
  const { moved, failed } = await fileTools(root).big.move_files.run({ names: ['a.txt', 'gone.txt', 'b.txt'], folder: 'Notes' });
  assert.deepEqual(moved, ['a.txt', 'b.txt']);
  assert.deepEqual(failed, { 'gone.txt': 'There is no file called gone.txt.' });
  assert.deepEqual((await readdir(join(root, 'Notes'))).sort(), ['a.txt', 'b.txt']);
});

test('a path cannot leave the folder', async () => {
  const root = await folder('a.txt');
  const { move_file } = fileTools(root).small;
  await assert.rejects(move_file.run({ name: '../../secret', folder: 'x' }), /not a plain name/);
  await assert.rejects(move_file.run({ name: 'a.txt', folder: '../out' }), /not a plain name/);
  assert.deepEqual(await readdir(root), ['a.txt']);
});

test('an existing file is never overwritten', async () => {
  const root = await folder('a.txt');
  const { move_file } = fileTools(root).small;
  await move_file.run({ name: 'a.txt', folder: 'Notes' });
  await writeFile(join(root, 'a.txt'), 'second');
  await assert.rejects(move_file.run({ name: 'a.txt', folder: 'Notes' }), /already has/);
  assert.ok((await readdir(root)).includes('a.txt'));
});
