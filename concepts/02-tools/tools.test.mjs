// What the tools promise, whatever a model asks of them. Each test gets its own folder on the disk.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileTools } from './tools.mjs';

async function folderWith(...names) {
  const root = await mkdtemp(join(tmpdir(), 'tools-test-'));
  for (const name of names) await writeFile(join(root, name), '');
  return root;
}

test('one bad name does not stop the others, and is reported', async () => {
  const root = await folderWith('a.txt', 'b.txt');
  const { move_files } = fileTools(root).big;

  const { moved, failed } = await move_files.run({
    names: ['a.txt', 'gone.txt', 'b.txt'],
    folder: 'Notes',
  });

  assert.deepEqual(moved, ['a.txt', 'b.txt']);
  assert.deepEqual(failed, { 'gone.txt': 'There is no file called gone.txt.' });
  assert.deepEqual((await readdir(join(root, 'Notes'))).sort(), ['a.txt', 'b.txt']);
});

test('a path cannot leave the folder', async () => {
  const root = await folderWith('a.txt');
  const { move_file } = fileTools(root).small;

  const takeFromOutside = move_file.run({ name: '../../secret', folder: 'x' });
  await assert.rejects(takeFromOutside, /not a plain name/);
  const putOutside = move_file.run({ name: 'a.txt', folder: '../out' });
  await assert.rejects(putOutside, /not a plain name/);

  assert.deepEqual(await readdir(root), ['a.txt']);
});

test('an existing file is never overwritten', async () => {
  const root = await folderWith('a.txt');
  const { move_file } = fileTools(root).small;
  await move_file.run({ name: 'a.txt', folder: 'Notes' });
  await writeFile(join(root, 'a.txt'), 'second');

  await assert.rejects(move_file.run({ name: 'a.txt', folder: 'Notes' }), /already has/);

  assert.ok((await readdir(root)).includes('a.txt'));
});

test('a name that differs only in capital letters does not overwrite either', async () => {
  const root = await folderWith('Report.txt');
  await mkdir(join(root, 'Notes'));
  await writeFile(join(root, 'Notes', 'report.txt'), 'old work');
  const { move_file } = fileTools(root).small;

  // On a Mac this is refused. On a disk where the two names differ it works. Both are fine.
  await move_file.run({ name: 'Report.txt', folder: 'Notes' }).catch(() => {});

  assert.equal(await readFile(join(root, 'Notes', 'report.txt'), 'utf8'), 'old work');
});

test('a single name instead of a list is refused, not read letter by letter', async () => {
  const root = await folderWith('a.txt');
  const { move_files } = fileTools(root).big;

  await assert.rejects(move_files.run({ names: 'a.txt', folder: 'Notes' }), /as a list/);
});
