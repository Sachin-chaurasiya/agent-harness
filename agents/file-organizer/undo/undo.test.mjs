// What undo promises: everything goes back, except what would destroy newer work.

import assert from 'node:assert/strict';
import { chmod, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { agentTools } from '../agent/tools.mjs';
import { endRecord, recordWith } from '../files/current-record.mjs';
import { operations } from '../files/operations.mjs';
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

test('undo restores the exact original tree, including swapped names and empty folders', async () => {
  const root = await createFolder('undo', {
    'A/n.txt': 'from A',
    'B/n.txt': 'from B',
    'top.txt': 'top',
    'A/deep/x.txt': 'x',
    'T.app/run': 'app',
  });
  await mkdir(join(root, 'empty/inner'), { recursive: true });
  const before = await snapshot(root);

  // n.txt came from A and n (2).txt from B. Each goes to the other's old folder, under the other's
  // old name where possible.
  await recordedRun('swap', root, async () => {
    await moveTo('B', root, 'n.txt');
    await moveTo('A', root, 'n (2).txt');
    await moveTo('New', root, 'x.txt');
  });
  assert.notDeepEqual(await snapshot(root), before);
  const { skipped } = await runs.undo('swap');

  assert.deepEqual(skipped, []);
  assert.deepEqual(await snapshot(root), before);
  await assert.rejects(runs.undo('swap'), /no longer/);
});

test('undo leaves edited, missing and blocked files alone and says why', async () => {
  const root = await createFolder('partial', {
    'old/a.txt': 'a',
    'old/b.txt': 'b',
    'old/c.txt': 'c',
    'old/d.txt': 'd',
  });
  await recordedRun('partial', root, moveAllTo('New', root));

  // After the run, a is edited, b is moved away, and something new is where c came from.
  await writeFile(join(root, 'New/a.txt'), 'edited since');
  await rename(join(root, 'New/b.txt'), join(root, 'elsewhere.txt'));
  await mkdir(join(root, 'old'));
  await writeFile(join(root, 'old/c.txt'), 'newer file');
  const { restored, skipped } = await runs.undo('partial');

  const firstThreeWords = text => text.split(' ').slice(0, 3).join(' ');
  const reasons = skipped.map(item => firstThreeWords(item.reason)).sort();
  assert.equal(restored.length, 1);
  assert.deepEqual(reasons, ['It is no', 'It was edited', 'Something else is']);

  const read = path => readFile(join(root, path), 'utf8');
  assert.equal(await read('New/a.txt'), 'edited since');
  assert.equal(await read('old/c.txt'), 'newer file');
  assert.equal(await read('New/c.txt'), 'c');
  assert.equal(await read('old/d.txt'), 'd');
});

test('undo leaves an app alone that was not part of the run', async () => {
  const root = await createFolder('stranger', { 'sub/T.app/run': 'old' });
  await recordedRun('stranger', root, () => moveTo('Apps', root, 'T.app'));

  // The app is gone, and another one with the same name is where the first one lay in between.
  await rm(join(root, 'Apps/T.app'), { recursive: true });
  await mkdir(join(root, 'T.app'));
  await writeFile(join(root, 'T.app/run'), 'new');
  const { skipped } = await runs.undo('stranger');

  assert.equal(skipped.length, 1);
  assert.equal(await readFile(join(root, 'T.app/run'), 'utf8'), 'new');
});

test('undo gives folders their old access settings back', async () => {
  const root = await createFolder('access', { 'private/a.txt': 'a', 'open/b.txt': 'b' });
  await chmod(join(root, 'private'), 0o700);
  await chmod(join(root, 'open'), 0o755);

  await recordedRun('access', root, moveAllTo('New', root));
  await runs.undo('access');

  const modeOf = async name => (await lstat(join(root, name))).mode & 0o777;
  assert.deepEqual([await modeOf('private'), await modeOf('open')], [0o700, 0o755]);
});

test('a declined file in a subfolder ends up in the main folder, as the README says, and undo returns it', async () => {
  const root = await createFolder('nested', { 'drafts/example.key': 'dummy', 'drafts/a.txt': 'a' });
  const before = await snapshot(root);

  await withRecord(await runs.start('nested', root), () =>
    runWith(finishAfter(), root, { ask: async () => false }),
  );

  const paths = await readdir(root, { recursive: true });
  assert.deepEqual(paths.sort(), ['Other', 'Other/a.txt', 'example.key']);
  assert.deepEqual((await runs.undo('nested')).skipped, []);
  assert.deepEqual(await snapshot(root), before);
});

test('move_files moves what it can, keeps secrets back, and undo covers every file', async () => {
  const root = await createFolder('many', { 'a.txt': 'a', 'b.txt': 'b', '.env': 'K=1' });
  const before = await snapshot(root);

  const { moved, failed } = await withRecord(await runs.start('many', root), async () => {
    await operations.create_subdirectory(root, { name: 'New' });
    const paths = ['a.txt', '.env', 'gone.txt', '../x', 'b.txt'];
    return operations.move_files(root, { paths, directory: 'New' });
  });

  assert.deepEqual(moved, { 'a.txt': 'New/a.txt', 'b.txt': 'New/b.txt' });
  assert.deepEqual(Object.keys(failed), ['.env', 'gone.txt', '../x']);
  await runs.undo('many');
  assert.deepEqual(await snapshot(root), before);
});

test('two files that reach for the same name at the same time both get a note', async () => {
  const root = await createFolder('same', { 'a/n.txt': 'A', 'b/n.txt': 'B' });
  const before = await snapshot(root);

  await withRecord(await runs.start('same', root), async () => {
    await operations.create_subdirectory(root, { name: 'New' });
    const move = path => operations.move_file(root, { path, directory: 'New' });
    await Promise.all([move('a/n.txt'), move('b/n.txt')]);
  });

  assert.equal((await runs.undo('same')).restored.length, 2);
  assert.deepEqual(await snapshot(root), before);
});

test('nothing moves without a note once a run has ended, even in the middle of a batch', async () => {
  const numbers = Array.from({ length: 30 }, (_, number) => String(number));
  const files = Object.fromEntries(numbers.map(number => [`${number}.txt`, number]));
  const root = await createFolder('late', files);
  const before = await snapshot(root);

  // The run ends at the 8th note: one for the new folder, and seven files.
  const writeNote = await runs.start('late', root);
  const stop = new AbortController();
  let noteCount = 0;
  recordWith(async note => {
    await writeNote(note);
    noteCount++;
    if (noteCount === 8) {
      stop.abort();
      endRecord();
    }
  });
  await operations.create_subdirectory(root, { name: 'New' });
  await agentTools.tools.move_files.execute(
    { paths: Object.keys(files), directory: 'New' },
    { signal: stop.signal, workspace: root },
  );

  assert.equal((await readdir(join(root, 'New'))).length, 7);
  await assert.rejects(operations.move_file(root, { path: '20.txt', directory: 'New' }), /ended/);
  recordWith(null);
  assert.equal((await runs.undo('late')).restored.length, 7);
  assert.deepEqual(await snapshot(root), before);
});

test('two apps with the same name both stay whole, now and in the next run', async () => {
  const root = await createFolder('apps', {
    'Mac/Tool.app/Info.plist': 'mac',
    'Old/Tool.app/Info.plist': 'old',
  });
  const before = await snapshot(root);

  await recordedRun('apps1', root);
  await waitForAnotherTime();
  await recordedRun('apps2', root);

  assert.deepEqual(await namesIn(root, 'Other'), ['Tool (2).app', 'Tool.app']);
  await runs.undo('apps2');
  await runs.undo('apps1');
  assert.deepEqual(await snapshot(root), before);
});

test('a name at the limit of what a disk allows still gets a number', async () => {
  const name = `${'n'.repeat(251)}.txt`;
  const root = await createFolder('longname', { [`a/${name}`]: 'A', [`b/${name}`]: 'B' });
  const before = await snapshot(root);

  await recordedRun('longname', root, moveAllTo('New', root));

  assert.equal((await readdir(join(root, 'New'))).length, 2);
  await runs.undo('longname');
  assert.deepEqual(await snapshot(root), before);
});

test(
  'undo follows a file that the model spelled differently',
  { skip: process.platform !== 'darwin' && 'only a Mac finds both spellings' },
  async () => {
    // An accented letter can be stored as one character or as a letter plus an accent.
    const root = await createFolder('spelling', {
      'old/Report.TXT': 'r',
      'old/r\u00e9sum\u00e9.txt': 'e',
    });
    const before = await snapshot(root);

    await recordedRun('spelling', root, async () => {
      await moveTo('New', root, 'report.txt');
      await moveTo('New', root, 're\u0301sume\u0301.txt');
    });

    assert.deepEqual((await runs.undo('spelling')).skipped, []);
    assert.deepEqual(await snapshot(root), before);
  },
);

test(
  'undo brings back a folder that the run made again with other capitals',
  { skip: process.platform !== 'darwin' && 'only a Mac sees both names as one folder' },
  async () => {
    const root = await createFolder('capitals', { 'invoices/a.txt': 'a', 'b.txt': 'b' });
    await mkdir(join(root, 'photos'));
    const before = await snapshot(root);

    await recordedRun('capitals', root, async () => {
      await moveTo('Invoices', root, 'a.txt');
      await moveTo('Photos', root, 'b.txt');
    });

    assert.deepEqual((await runs.undo('capitals')).skipped, []);
    assert.deepEqual(await snapshot(root), before);
  },
);

test('undo works when a file has the name of an old folder, and a new folder the name of an old file', async () => {
  const root = await createFolder('names', {
    'Tools/ffmpeg/ffmpeg': 'program',
    'Tools/ffmpeg/manual.pdf': 'manual',
    letters: 'a file without an ending',
    'z.txt': 'z',
  });
  const before = await snapshot(root);

  await recordedRun('names', root, async () => {
    await moveTo('Tools', root, 'ffmpeg');
    await moveTo('Tools', root, 'manual.pdf');
    await moveTo('Texts', root, 'letters');
    await moveTo('letters', root, 'z.txt');
  });

  assert.deepEqual((await runs.undo('names')).skipped, []);
  assert.deepEqual(await snapshot(root), before);
});

test('a file that cannot go back keeps a name that a person can find', async () => {
  const root = await createFolder('visible', {
    'docs/report.txt': 'A',
    'invoices/report.txt': 'B',
  });
  await recordedRun('visible', root, async () => {
    await moveTo('invoices', root, 'report.txt');
    await moveTo('archive', root, 'report (2).txt');
  });

  // Something new is where the first file came from, and the second needs the place it is in now.
  await mkdir(join(root, 'docs'));
  await writeFile(join(root, 'docs/report.txt'), 'new');
  const { skipped } = await runs.undo('visible');

  assert.deepEqual(
    skipped.map(item => item.path),
    [join(root, 'invoices/report (2).txt')],
  );
  assert.deepEqual(await snapshot(root), {
    docs: 'folder',
    'docs/report.txt': 'new',
    invoices: 'folder',
    'invoices/report (2).txt': 'A',
    'invoices/report.txt': 'B',
  });
});

test('empty folders come back too when the run broke off before it moved a file', async () => {
  const root = await createFolder('onlyfolders', { 'a.txt': 'a' });
  await mkdir(join(root, '2026/Taxes'), { recursive: true });
  const before = await snapshot(root);

  const failAtOnce = async () => ({ status: 'failed', reason: 'No answer.' });
  const brokenRun = withRecord(await runs.start('onlyfolders', root), () =>
    runWith(failAtOnce, root),
  );
  await assert.rejects(brokenRun, /No answer/);
  assert.deepEqual(await namesIn(root), ['a.txt']);

  await runs.undo('onlyfolders');
  assert.deepEqual(await snapshot(root), before);
});
