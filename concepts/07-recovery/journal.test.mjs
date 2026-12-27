import assert from 'node:assert/strict';
import { appendFile, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createJournal } from './journal.mjs';

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'journal-test-'));
  const at = name => join(root, name);
  await writeFile(at('a'), 'A');
  await writeFile(at('b'), 'B');
  return { at, file: at('journal'), journal: createJournal(at('journal')) };
}

test('moves that depend on each other are undone in the right order', async () => {
  const { at, journal } = await setup();
  await journal.move(at('a'), at('x/a'));
  await journal.move(at('b'), at('a'));
  await journal.move(at('x/a'), at('b'));
  assert.deepEqual((await journal.undo()).skipped, []);
  assert.deepEqual([await readFile(at('a'), 'utf8'), await readFile(at('b'), 'utf8')], ['A', 'B']);
});

test('a crash after the note but before the move does no harm', async () => {
  const { at, file, journal } = await setup();
  await journal.move(at('a'), at('x/a'));
  await appendFile(file, `\n${JSON.stringify({ from: at('b'), to: at('x/b') })}\n{"from":"half a li`);
  const { restored, skipped } = await createJournal(file).undo();
  assert.deepEqual([restored, skipped], [[at('a')], []]);
  assert.equal(await readFile(at('b'), 'utf8'), 'B');
});

test('a note that was cut in half does not swallow the ones after it', async () => {
  const { at, file, journal } = await setup();
  await appendFile(file, '\n{"from":"half a li');
  await journal.move(at('a'), at('x/a'));
  await journal.move(at('b'), at('x/b'));
  assert.deepEqual((await journal.undo()).restored, [at('b'), at('a')]);
});

test('undo never overwrites newer work, and says what it left alone', async () => {
  const { at, journal } = await setup();
  await journal.move(at('a'), at('x/a'));
  await journal.move(at('b'), at('x/b'));
  await writeFile(at('a'), 'newer');
  await rm(at('x/b'));
  const { restored, skipped } = await journal.undo();
  assert.deepEqual(restored, []);
  assert.deepEqual(skipped.map(item => item.file), [at('x/b'), at('x/a')]);
  assert.equal(await readFile(at('a'), 'utf8'), 'newer');
  assert.deepEqual(await readdir(at('x')), ['a']);
});

test('a move never overwrites', async () => {
  const { at, journal } = await setup();
  await assert.rejects(journal.move(at('a'), at('b')), /taken/);
  assert.equal(await readFile(at('b'), 'utf8'), 'B');
});
