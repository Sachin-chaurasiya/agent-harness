// What is left after a crash, and whether undo and continue can still make sense of it.

import assert from 'node:assert/strict';
import { appendFile, link, lstat, mkdir, readFile, rename, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import {
  createFolder,
  finishAfter,
  moveAllTo,
  moveTo,
  namesIn,
  recordedRun,
  runs,
  RUNS_DIR,
  runWith,
  snapshot,
  withRecord,
} from '../testing.mjs';
import { createRecords } from './run-record.mjs';
import { undoRun } from './undo.mjs';

test('whenever the app crashes, undo still finds every file, and a continued run can still be undone', async () => {
  let crashCount = 0;
  for (const moment of ['before', 'after']) {
    for (const next of ['undo', 'continue']) {
      crashCount += await crashAtEveryNote(moment, next);
    }
  }
  assert.ok(crashCount > 20, `only ${crashCount} crashes were tried`);
});

// Crashes at the first note, then at the second, and so on, until a run gets through without a crash.
async function crashAtEveryNote(moment, next) {
  for (let noteNumber = 1; ; noteNumber++) {
    const id = `crash-${moment}-${noteNumber}-${next}`;
    const hasCrashed = await crashAndRecover(id, { moment, noteNumber, next });
    if (!hasCrashed) return noteNumber - 1;
  }
}

async function crashAndRecover(id, { moment, noteNumber, next }) {
  const root = await createFolder(id, {
    'A/n.txt': 'from A',
    'B/n.txt': 'from B',
    'B/deep/x.txt': 'x',
    'T.app/run': 'app',
  });
  await mkdir(join(root, 'empty'));
  const before = await snapshot(root);
  const sort = finishAfter(names => moveAllAtOnce(root, names));

  const writeNote = await runs.start(id, root);
  const hasCrashed = await withRecord(crashAt(writeNote, noteNumber, moment), () =>
    runWith(sort, root).then(
      () => false,
      () => true,
    ),
  );
  if (!hasCrashed) await writeNote({ op: 'end', status: 'stopped' });

  const { canUndo, canContinue } = (await runs.list()).find(run => run.id === id);
  if (next === 'continue' && canContinue) {
    const earlier = await runs.resume(id);
    await earlier.write({ op: 'resume' });
    await withRecord(earlier.write, () =>
      runWith(sort, root, {
        keep: earlier.keep,
        ask: () => assert.fail('no secrets here'),
      }),
    );
    await earlier.write({ op: 'end', status: 'done' });
    assert.deepEqual(await namesIn(root, 'New'), ['T.app', 'n (2).txt', 'n.txt', 'x.txt'], id);
  }
  if (canUndo) assert.deepEqual((await runs.undo(id)).skipped, [], id);
  assert.deepEqual(await snapshot(root), before, id);
  return hasCrashed;
}

// Stops the app dead at one note: either just before it is written, or just after.
function crashAt(writeNote, noteNumber, moment) {
  let noteCount = 0;
  return async note => {
    noteCount++;
    if (noteCount === noteNumber && moment === 'after') await writeNote(note);
    if (noteCount >= noteNumber) throw Error('crash');
    await writeNote(note);
  };
}

// Moves at the same time, as a model may ask for, and lets them all finish or fail before going on.
async function moveAllAtOnce(root, names) {
  const results = await Promise.allSettled(names.map(name => moveTo('New', root, name)));
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
}

test('a file caught halfway, under both names at once, is put back once', async () => {
  const root = await createFolder('halfway', { 'a.txt': 'a' });
  const oldPath = join(root, 'a.txt');
  const newPath = join(root, 'New/a.txt');

  // What a crash leaves between giving a file its new name and taking the old one away.
  const writeNote = await runs.start('halfway', root);
  await mkdir(join(root, 'New'));
  await writeNote({ op: 'mkdir', path: join(root, 'New') });
  await writeNote({ op: 'move', from: oldPath, to: newPath, ...(await sizeAndTime(oldPath)) });
  await link(oldPath, newPath);

  assert.deepEqual((await runs.undo('halfway')).skipped, []);
  assert.deepEqual(await snapshot(root), { 'a.txt': 'a' });
});

test('undo never deletes a file that is only reachable by two paths', async () => {
  const root = await createFolder('alias', { 'old/a.txt': 'a' });
  const oldPath = join(root, 'old/a.txt');
  const newPath = join(root, 'New/a.txt');
  await recordedRun('alias', root, moveAllTo('New', root));

  // The place it was last in now leads to where it is.
  await symlink(join(root, 'New'), join(root, 'old'));
  const writeNote = await runs.start('alias2', root);
  await writeNote({ op: 'move', from: oldPath, to: newPath, ...(await sizeAndTime(newPath)) });
  await runs.undo('alias2');

  assert.equal(await readFile(newPath, 'utf8'), 'a');
});

test('an undo that was cut off at its last step can be finished', async () => {
  const root = await createFolder('cutundo', { 'old/a.txt': 'a' });
  const oldPath = join(root, 'old/a.txt');
  const newPath = join(root, 'New/a.txt');
  await mkdir(join(root, 'empty'));
  const before = await snapshot(root);
  const writeNote = await runs.start('cutundo', root);
  await withRecord(writeNote, () => runWith(finishAfter(moveAllTo('New', root)), root));

  // What an undo leaves when it stops right after the last file is back.
  await mkdir(join(root, 'old'));
  await writeNote({ op: 'mkdir', path: join(root, 'old') });
  await writeNote({ op: 'move', from: newPath, to: oldPath, ...(await sizeAndTime(newPath)) });
  await rename(newPath, oldPath);
  await runs.undo('cutundo');

  assert.deepEqual(await snapshot(root), before);
});

test('an undo that was cut off anywhere can be finished', async () => {
  const cutUndoAt = async noteNumber => {
    const id = `cutat-${noteNumber}`;
    const root = await createFolder(id, {
      'Tools/ffmpeg/ffmpeg': 'program',
      'Tools/ffmpeg/manual.pdf': 'manual',
      letters: 'a file without an ending',
      'z.txt': 'z',
    });
    const before = await snapshot(root);
    await recordedRun(id, root, async () => {
      await moveTo('Tools', root, 'ffmpeg');
      await moveTo('Tools', root, 'manual.pdf');
      await moveTo('Texts', root, 'letters');
      await moveTo('letters', root, 'z.txt');
    });

    const records = createRecords(RUNS_DIR);
    const writeNote = crashAt(note => records.append(id, note), noteNumber, 'after');
    const cutRecords = { ...records, append: (_, note) => writeNote(note) };
    const wasCut = await undoRun(cutRecords, id).then(
      () => false,
      () => true,
    );
    if (wasCut) await runs.undo(id).catch(ignoreFinished);

    assert.deepEqual(await snapshot(root), before, id);
    return wasCut;
  };

  let noteNumber = 1;
  while (await cutUndoAt(noteNumber)) noteNumber++;
  assert.ok(noteNumber > 10, `only ${noteNumber} cuts were tried`);
});

// The cut can come right after the last note. Then there is nothing left to undo.
function ignoreFinished(error) {
  if (!/no longer/.test(error.message)) throw error;
}

test('a note that a crash cut in half does not swallow the next one', async () => {
  const root = await createFolder('half', { 'a.txt': 'a', 'b.txt': 'b' });
  const before = await snapshot(root);

  await withRecord(await runs.start('half', root), () => moveTo('New', root, 'a.txt'));
  await appendFile(join(RUNS_DIR, 'half.jsonl'), '\n{"time":1,"op":"mo');
  const earlier = await runs.resume('half');
  await withRecord(earlier.write, () => moveTo('New', root, 'b.txt'));

  assert.equal((await runs.undo('half')).restored.length, 2);
  assert.deepEqual(await snapshot(root), before);
});

async function sizeAndTime(path) {
  const { size, mtimeMs } = await lstat(path);
  return { size, mtime: mtimeMs };
}
