// The rules the model cannot get around, whatever it asks the tools to do.

import assert from 'node:assert/strict';
import { readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createFolder, home, KEYS } from '../testing.mjs';
import { operations } from './operations.mjs';

test('tools cannot leave the folder, follow links, read likely secrets or remove full folders', async () => {
  const root = await createFolder('scope', { 'in.txt': 'in', 'Docs/b.txt': 'b', '.env': 'KEY=1' });
  const outside = join(home, 'outside.txt');
  await writeFile(outside, 'private');
  await symlink(outside, join(root, 'link.txt'));
  await symlink(home, join(root, 'up'));

  for (const path of ['../outside.txt', outside, 'link.txt', 'up/outside.txt', '.env']) {
    await assert.rejects(operations.read_file(root, { path }), undefined, path);
  }
  await assert.rejects(operations.move_file(root, { path: 'in.txt', directory: 'up' }));
  await assert.rejects(operations.move_file(root, { path: 'in.txt', directory: '..' }));
  await assert.rejects(operations.remove_empty_subdirectory(root, { path: 'Docs' }), /not empty/);
  await assert.rejects(operations.remove_empty_subdirectory(root, { path: '.' }));

  assert.equal(await readFile(join(root, 'in.txt'), 'utf8'), 'in');
});

test('list_directory does not follow a link out of the folder', async () => {
  const root = await createFolder('listing', { 'in.txt': 'in', 'Docs/b.txt': 'b' });
  const outside = await createFolder('private', { 'payslip.txt': 'x' });
  await symlink(outside, join(root, 'link'));

  await assert.rejects(operations.list_directory(root, { path: 'link' }), /Not a folder/);

  // The link itself belongs to the folder, so its name may be shown.
  const { entries } = await operations.list_directory(root, { path: '.' });
  assert.deepEqual(entries, [
    { name: 'Docs', type: 'directory' },
    { name: 'in.txt', type: 'file' },
    { name: 'link', type: 'link' },
  ]);
});

test('read_file refuses .env and .key files, and never returns any part of a key', async () => {
  const root = await createFolder('reading', {
    '.env': 'A=1',
    'server.key': 'k',
    'SERVER.KEY.txt': 'plain',
    // This key begins before the 4,096 characters that are shown, and ends after them.
    'edge.txt': 'x'.repeat(4080) + ' ' + KEYS.anthropic,
    'late.txt': 'y'.repeat(9000) + ' ' + KEYS.github,
  });
  await writeFile(join(root, 'wide.txt'), Buffer.from(`key ${KEYS.aws}`, 'utf16le'));

  for (const path of ['.env', 'server.key']) {
    await assert.rejects(operations.read_file(root, { path }), /not allowed/);
  }
  assert.equal((await operations.read_file(root, { path: 'SERVER.KEY.txt' })).text, 'plain');
  for (const path of ['edge.txt', 'late.txt', 'wide.txt']) {
    const result = await operations.read_file(root, { path });
    assert.equal(result.confidential, true, path);
    assert.ok(!JSON.stringify(result).includes('sk-ant'), path);
  }
});

test('every kind of .env file is refused, and a Keynote presentation is not mistaken for a key', async () => {
  const root = await createFolder('kinds', {
    '.env.local': 'PASSWORD=hunter2',
    '.env.production': 'x',
    '.env.example': 'PASSWORD=',
    'talk.key': 'PK\x03\x04 slides',
    'server.key': 'abc',
  });

  for (const path of ['.env.local', '.env.production', 'server.key']) {
    await assert.rejects(operations.read_file(root, { path }), /not allowed/, path);
  }
  // These would throw if they were refused.
  for (const path of ['.env.example', 'talk.key']) await operations.read_file(root, { path });
});

test('move_file cannot be used to get around the approval step', async () => {
  const root = await createFolder('bypass', {
    'keys.txt': KEYS.stripe,
    'plain.txt': 'hello',
    'Docs/x.txt': 'x',
    'Confidential/old.txt': 'x',
  });

  await assert.rejects(
    operations.move_file(root, { path: 'keys.txt', directory: 'Docs' }),
    /confidential/,
  );
  for (const directory of ['Confidential', 'confidential', './Confidential/']) {
    for (const path of ['keys.txt', 'plain.txt']) {
      const move = operations.move_file(root, { path, directory });
      await assert.rejects(move, undefined, `${path} ${directory}`);
    }
  }
  await assert.rejects(
    operations.move_to_confidential(root, { path: 'plain.txt' }),
    /not confidential/,
  );
});

test('nothing can be taken out of, or put into, an app or a code project', async () => {
  const root = await createFolder('whole', {
    'repo/.git/HEAD': 'h',
    'repo/src/x.js': 'x',
    'T.app/Contents/run': 'r',
    'a.txt': 'a',
  });
  const moves = [
    ['repo/src/x.js', '.'],
    ['repo/.git/HEAD', '.'],
    ['T.app/Contents/run', '.'],
    ['a.txt', 'repo/src'],
    ['a.txt', 'T.app/Contents'],
  ];

  for (const [path, directory] of moves) {
    const move = operations.move_file(root, { path, directory });
    await assert.rejects(move, /one piece|Create that/, path);
  }
});
