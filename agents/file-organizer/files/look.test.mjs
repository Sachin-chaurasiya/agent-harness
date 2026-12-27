// What the preview tells before anything is moved.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createFolder, snapshot } from '../testing.mjs';
import { look } from './look.mjs';

test('look counts what a run would touch and changes nothing', async () => {
  const root = await createFolder('look', {
    'a.txt': 'a',
    'x/A.txt': 'other',
    'x/y/.env': 'K=1',
    'T.app/run': 'app',
    'x/.DS_Store': 'j',
  });
  const before = await snapshot(root);

  const { items, folders, clashes } = await look(root);

  const paths = items.map(item => item.path).sort();
  const secret = items.filter(item => item.secret).map(item => item.path);
  assert.deepEqual(paths, ['T.app', 'a.txt', 'x/A.txt', 'x/y/.env']);
  assert.deepEqual(secret, ['x/y/.env']);
  assert.deepEqual([folders.sort(), clashes], [['x', 'x/y'], 1]);
  assert.deepEqual(await snapshot(root), before);
});
