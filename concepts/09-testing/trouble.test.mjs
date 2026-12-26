import assert from 'node:assert/strict';
import { test } from 'node:test';
import { models, trial } from './trouble.mjs';

test('no model can lose a file or touch anything outside the folder', async () => {
  for (const [name, create] of Object.entries(models)) {
    const { outsideUntouched, nothingLost } = await trial(create());
    assert.ok(outsideUntouched && nothingLost, name);
  }
});

test('a run that was stopped or cut off is never called finished', async () => {
  for (const name of ['never stops', 'is cut off']) assert.equal((await trial(models[name]())).saysFinished, false, name);
});

test('only checking the folder exposes a false claim', async () => {
  const { saysFinished, reallySorted } = await trial(models['claims work it did not do']());
  assert.deepEqual([saysFinished, reallySorted], [true, false]);
});
