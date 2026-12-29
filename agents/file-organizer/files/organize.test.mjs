// What a whole run promises: nothing is lost, and one awkward file does not hold up the rest.

import assert from 'node:assert/strict';
import { chmod, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import {
  createFolder,
  finishAfter,
  KEYS,
  moveAllTo,
  moveTo,
  namesIn,
  recordedRun,
  runWith,
  snapshot,
  withRecord,
} from '../testing.mjs';
import { look } from './look.mjs';
import { operations } from './operations.mjs';

test('flattens without losing same-named files, keeps apps and code projects whole, and sorts what the agent missed', async () => {
  const root = await createFolder('messy', {
    'a.txt': 'top',
    'one/a.txt': 'one',
    'one/two/a.txt': 'two',
    'one/.DS_Store': 'x',
    'one/Tool.app/Contents/run': 'app',
    'repo/.git/HEAD': 'ref',
    'repo/src/x.js': 'code',
  });
  await mkdir(join(root, 'empty/deeper'), { recursive: true });
  const events = [];
  let given;

  const sortOnlyOne = finishAfter(async names => {
    given = names;
    await moveTo('Notes', root, 'a.txt');
  });
  await runWith(sortOnlyOne, root, { events });

  assert.deepEqual(given, ['Tool.app', 'a (2).txt', 'a (3).txt', 'a.txt', 'repo']);
  assert.deepEqual(await namesIn(root), ['Notes', 'Other']);
  assert.deepEqual(await namesIn(root, 'Other'), ['Tool.app', 'a (2).txt', 'a (3).txt', 'repo']);

  const read = path => readFile(join(root, path), 'utf8');
  const copies = ['Notes/a.txt', 'Other/a (2).txt', 'Other/a (3).txt'];
  assert.deepEqual((await Promise.all(copies.map(read))).sort(), ['one', 'top', 'two']);
  assert.equal(await read('Other/Tool.app/Contents/run'), 'app');
  assert.equal(await read('Other/repo/src/x.js'), 'code');

  const counts = events.at(-1).folders.map(folder => folder.count);
  assert.deepEqual(counts.sort(), [1, 4]);
});

test('a code project without .git stays whole, and a loose project file locks no folder', async () => {
  const root = await createFolder('downloaded', {
    'shop/package.json': '{}',
    'shop/src/index.js': '1',
    'shop/test/index.js': '2',
    'package.json': '{}',
    'notes.txt': 'n',
  });

  await recordedRun('downloaded', root, async () => {
    await moveTo('Code', root, 'package.json');
    await moveTo('Code', root, 'shop');
    await moveTo('Code', root, 'notes.txt');
  });

  assert.deepEqual(await namesIn(root), ['Code']);
  assert.deepEqual(await namesIn(root, 'Code'), ['notes.txt', 'package.json', 'shop']);
  assert.deepEqual(await namesIn(root, 'Code/shop'), ['package.json', 'src', 'test']);
});

test('a model failure leaves the files in place instead of dumping them in Other', async () => {
  const root = await createFolder('failing', { 'x/a.txt': 'a' });
  const fail = async () => ({ status: 'failed', reason: 'authentication' });

  await assert.rejects(runWith(fail, root), /authentication/);

  assert.deepEqual(await readdir(root), ['a.txt']);
});

test('files left when a round hits its step limit get another round instead of going to Other', async () => {
  const root = await createFolder('limited', { 'a.txt': 'a', 'b.txt': 'b', 'c.txt': 'c' });
  const rounds = [];

  const cutOffInFirstRound = async names => {
    rounds.push(names);
    const isFirst = rounds.length === 1;
    await moveAllTo('Notes', root)(isFirst ? names.slice(0, 1) : names);
    return isFirst ? { status: 'limited', reason: 'model_call_limit' } : { status: 'completed' };
  };
  await runWith(cutOffInFirstRound, root);

  assert.deepEqual(rounds, [
    ['a.txt', 'b.txt', 'c.txt'],
    ['b.txt', 'c.txt'],
  ]);
  assert.deepEqual(await readdir(root), ['Notes']);
});

test('asks once per confidential file, moves approved ones and leaves declined ones in the main folder', async () => {
  const root = await createFolder('approvals', {
    'a/.env': 'A=1',
    'b/tls.key': 'k',
    'c/notes.md': KEYS.openai,
    'plain.txt': 'hello',
  });
  const asked = [];
  const events = [];

  const askAboutSome = finishAfter(async (names, { confidential, approve }) => {
    assert.deepEqual(confidential, ['.env', 'notes.md', 'tls.key']);
    assert.equal(await approve('plain.txt'), false);
    // The person says no to this one. The second time they should not be asked again.
    assert.equal(await approve('./tls.key'), false);
    assert.equal(await approve('tls.key'), false);
  });
  const ask = async ({ path }) => {
    asked.push(path);
    return path !== 'tls.key';
  };
  await runWith(askAboutSome, root, { events, ask });

  assert.deepEqual(asked.sort(), ['.env', 'notes.md', 'tls.key']);
  assert.deepEqual(await namesIn(root, 'Confidential'), ['.env', 'notes.md']);
  assert.deepEqual(await namesIn(root), ['Confidential', 'Other', 'tls.key']);
  assert.deepEqual(events.at(-1).declined, ['tls.key']);
});

test('"all" approves only the files that were listed', async () => {
  const root = await createFolder('all', { '.env': 'A=1', 'b.key': 'k', 'c.key': 'k' });
  const cards = [];

  const addOneAndAskAboutAll = finishAfter(async (names, { approve }) => {
    await writeFile(join(root, 'late.key'), 'k');
    for (const path of [...names, 'late.key']) {
      if (await approve(path)) await operations.move_to_confidential(root, { path });
    }
  });
  const ask = async card => {
    cards.push(card);
    return cards.length === 1 ? 'all' : false;
  };
  await runWith(addOneAndAskAboutAll, root, { ask });

  assert.deepEqual(
    cards.map(({ path, others }) => [path, others]),
    [
      ['.env', ['b.key', 'c.key']],
      ['late.key', []],
    ],
  );
  assert.deepEqual(await namesIn(root, 'Confidential'), ['.env', 'b.key', 'c.key']);
});

test(
  'one file that cannot be read or moved does not stop the rest, and is named at the end',
  { skip: process.getuid() === 0 && 'root may read everything' },
  async () => {
    const root = await createFolder('stuck', {
      'a.txt': 'a',
      'locked.txt': 'x',
      'shut/inside.txt': 'i',
      'b.txt': 'b',
    });
    await chmod(join(root, 'locked.txt'), 0);
    await chmod(join(root, 'shut'), 0o500);
    const given = [];

    const sort = finishAfter(async names => {
      given.push(...names);
      await moveAllTo('New', root)(names);
    });
    const { stuck } = await runWith(sort, root);

    assert.deepEqual(given, ['a.txt', 'b.txt']);
    assert.deepEqual(stuck.map(({ path }) => path).sort(), ['locked.txt', 'shut/inside.txt']);
    assert.match(stuck[0].reason, /permission/);

    // So that the temporary folder can be cleaned up.
    await chmod(join(root, 'shut'), 0o700);
  },
);

// Each number is an access setting that keeps the app out in its own way: no access at all, seeing the
// names but not the files, and reaching the files but not seeing their names.
for (const mode of [0o000, 0o400, 0o300]) {
  test(
    `a subfolder with access ${mode.toString(8)} does not stop the rest, and is named at the end`,
    { skip: process.getuid() === 0 && 'root may read everything' },
    async () => {
      const root = await createFolder(`shut-${mode}`, {
        'a.txt': 'a',
        'open/b.txt': 'b',
        'shut/inside.txt': 'i',
      });
      const shut = join(root, 'shut');
      await chmod(shut, mode);

      const preview = await look(root);
      const { stuck } = await runWith(finishAfter(moveAllTo('New', root)), root);

      await chmod(shut, 0o700);
      assert.deepEqual(preview.folders.sort(), ['open', 'shut']);
      assert.deepEqual(await namesIn(root, 'New'), ['a.txt', 'b.txt']);
      assert.deepEqual(await namesIn(shut), ['inside.txt']);
      assert.ok(stuck.length > 0);
      for (const { path, reason } of stuck) {
        assert.match(path, /^shut/);
        assert.match(reason, /permission/);
      }
    },
  );
}

test('a record that cannot be written ends the run before anything else moves', async () => {
  const root = await createFolder('norecord', { 'x/a.txt': 'a', 'x/b.txt': 'b' });
  const before = await snapshot(root);
  const failToWrite = async () => {
    throw Object.assign(Error('full'), { code: 'ENOSPC' });
  };

  const run = withRecord(failToWrite, () => runWith(finishAfter(), root));

  await assert.rejects(run, /could not be written \(the disk is full\)/);
  assert.deepEqual(await snapshot(root), before);
});
