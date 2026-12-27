// What the harness promises, even when the model misbehaves.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { models, trial } from './trouble.mjs';

test('no model can lose a file or touch anything outside the folder', async () => {
  for (const [name, createModel] of Object.entries(models)) {
    const { outsideUntouched, nothingLost } = await trial(createModel());

    assert.ok(outsideUntouched && nothingLost, name);
  }
});

test('a run that was stopped or cut off is never called finished', async () => {
  for (const name of ['never stops', 'is cut off']) {
    const createModel = models[name];

    const { saysFinished } = await trial(createModel());

    assert.equal(saysFinished, false, name);
  }
});

test('only checking the folder exposes a false claim', async () => {
  const createModel = models['claims work it did not do'];

  const { saysFinished, reallySorted } = await trial(createModel());

  assert.deepEqual([saysFinished, reallySorted], [true, false]);
});
