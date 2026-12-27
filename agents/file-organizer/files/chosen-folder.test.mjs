// Which folders the app refuses to organize, however their name is typed.

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createFolder, home } from '../testing.mjs';
import { resolveRoot } from './chosen-folder.mjs';

test('refuses folders that are unsafe to flatten', async () => {
  await createFolder('Downloads', { 'a.txt': 'a' });
  await createFolder('project', { '.git/HEAD': 'ref', 'src/a.js': 'a' });
  await mkdir(join(home, 'Library/Mail'), { recursive: true });

  assert.equal(await resolveRoot('Downloads/'), join(home, 'Downloads'));
  assert.equal(await resolveRoot('~/Downloads'), join(home, 'Downloads'));

  const unsafe = ['', '~', '/', '/etc', '..', 'Library/Mail', 'project/src', 'missing'];
  for (const folder of unsafe) await assert.rejects(resolveRoot(folder), undefined, folder);
});
