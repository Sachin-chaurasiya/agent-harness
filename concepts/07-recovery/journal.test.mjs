// What the journal promises: undo works even after a crash, and nothing is ever overwritten.
// A crash is played by writing to the journal exactly what it would have left behind.

import assert from 'node:assert/strict';
import {
  appendFile,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createJournal } from './journal.mjs';

// A folder with two files, "a" and "b". The text in each tells which one it is after a move.
async function setUp() {
  const root = await mkdtemp(join(tmpdir(), 'journal-test-'));
  const at = name => join(root, name);
  await writeFile(at('a'), 'A');
  await writeFile(at('b'), 'B');
  const journalFile = at('journal');
  return { at, journalFile, journal: createJournal(journalFile) };
}

const read = path => readFile(path, 'utf8');

test('moves that depend on each other are undone in the right order', async () => {
  const { at, journal } = await setUp();
  // "a" and "b" trade places, by way of a third one.
  await journal.move(at('a'), at('x/a'));
  await journal.move(at('b'), at('a'));
  await journal.move(at('x/a'), at('b'));

  const { skipped } = await journal.undo();

  assert.deepEqual(skipped, []);
  assert.deepEqual([await read(at('a')), await read(at('b'))], ['A', 'B']);
});

test('a crash after the note but before the move does no harm', async () => {
  const { at, journalFile, journal } = await setUp();
  await journal.move(at('a'), at('x/a'));
  const noteWithoutMove = JSON.stringify({ from: at('b'), to: at('x/b') });
  const halfANote = '{"from":"half a li';
  await appendFile(journalFile, `\n${noteWithoutMove}\n${halfANote}`);

  // A new journal on the same file, as after a restart.
  const { restored, skipped } = await createJournal(journalFile).undo();

  assert.deepEqual([restored, skipped], [[at('a')], []]);
  assert.equal(await read(at('b')), 'B');
});

test('a note that was cut in half does not swallow the ones after it', async () => {
  const { at, journalFile, journal } = await setUp();
  await appendFile(journalFile, '\n{"from":"half a li');
  await journal.move(at('a'), at('x/a'));
  await journal.move(at('b'), at('x/b'));

  const { restored } = await journal.undo();

  assert.deepEqual(restored, [at('b'), at('a')]);
});

test('undo never overwrites newer work, and says what it left alone', async () => {
  const { at, journal } = await setUp();
  await journal.move(at('a'), at('x/a'));
  await journal.move(at('b'), at('x/b'));
  await writeFile(at('a'), 'newer');
  await rm(at('x/b'));

  const { restored, skipped } = await journal.undo();

  assert.deepEqual(restored, []);
  assert.deepEqual(
    skipped.map(item => item.file),
    [at('x/b'), at('x/a')],
  );
  assert.equal(await read(at('a')), 'newer');
  assert.deepEqual(await readdir(at('x')), ['a']);
});

test('a move never overwrites', async () => {
  const { at, journal } = await setUp();

  await assert.rejects(journal.move(at('a'), at('b')), /taken/);

  assert.equal(await read(at('b')), 'B');
});

test('a move never overwrites a link either, even if it leads nowhere', async () => {
  const { at, journal } = await setUp();
  await symlink('nowhere', at('link'));

  await assert.rejects(journal.move(at('a'), at('link')), /taken/);

  assert.equal(await readlink(at('link')), 'nowhere');
});
