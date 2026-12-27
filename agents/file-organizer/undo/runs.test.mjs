// What the history promises: when a run can be continued or undone, and in which order.

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFolder,
  finishAfter,
  moveAllTo,
  moveTo,
  namesIn,
  recordedRun,
  runs,
  runWith,
  snapshot,
  waitForAnotherTime,
  withRecord,
} from '../testing.mjs';

const find = async id => (await runs.list()).find(run => run.id === id);

test('only the latest run on a folder can be undone, then the one before it', async () => {
  const root = await createFolder('chain', { 'old/a.txt': 'a' });
  const before = await snapshot(root);
  const undoState = async id => {
    const { canUndo, blocked } = await find(id);
    return { canUndo, blocked };
  };

  await recordedRun('one', root, moveAllTo('First', root));
  await waitForAnotherTime();
  await recordedRun('two', root, moveAllTo('Second', root));

  assert.deepEqual(await undoState('one'), { canUndo: false, blocked: true });
  await assert.rejects(runs.undo('one'), /no longer/);

  await runs.undo('two');
  assert.deepEqual(await undoState('one'), { canUndo: true, blocked: false });

  await runs.undo('one');
  assert.deepEqual(await snapshot(root), before);
});

test('a stopped run continues without redoing its work, and one undo reverts both parts', async () => {
  const root = await createFolder('resume', {
    'old/a.txt': 'a',
    'old/b.txt': 'b',
    'c.txt': 'c',
    '.env': 'K=1',
  });
  const before = await snapshot(root);

  // The first part: the person says no to .env, one file is sorted, and then it breaks off.
  const breakOff = async (names, { approve }) => {
    await approve('.env');
    await moveTo('New', root, 'a.txt');
    throw Error('cut off');
  };
  const writeNote = await runs.start('resume', root);
  const firstPart = withRecord(writeNote, () =>
    runWith(breakOff, root, { ask: async () => false }),
  );
  await assert.rejects(firstPart, /cut off/);
  await writeNote({ op: 'end', status: 'error', seconds: 3 });

  // The second part only gets what is left.
  const earlier = await runs.resume('resume');
  assert.deepEqual([earlier.keep, earlier.declined], [['New'], ['.env']]);
  await earlier.write({ op: 'resume' });
  assert.equal((await find('resume')).status, 'interrupted');

  const given = [];
  const sortTheRest = finishAfter(async names => {
    given.push(...names);
    await moveAllTo('New', root)(names);
  });
  await withRecord(earlier.write, () =>
    runWith(sortTheRest, root, {
      keep: earlier.keep,
      declined: earlier.declined,
      ask: () => assert.fail('asked twice about .env'),
    }),
  );
  await earlier.write({ op: 'end', status: 'done', seconds: 4 });

  assert.deepEqual(given, ['b.txt', 'c.txt']);
  assert.deepEqual(await namesIn(root, 'New'), ['a.txt', 'b.txt', 'c.txt']);
  await assert.rejects(runs.resume('resume'), /no longer/);
  assert.equal((await find('resume')).seconds, 7);

  await runs.undo('resume');
  assert.deepEqual(await snapshot(root), before);
});
