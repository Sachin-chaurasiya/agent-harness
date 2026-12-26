import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { scripted } from '../model.mjs';
import { createMemory } from './memory.mjs';

const newFile = async () => join(await mkdtemp(join(tmpdir(), 'memory-test-')), 'notes', 'memory.json');

test('a note from one run reaches the model in the next', async () => {
  const file = await newFile();
  await runAgent({ model: scripted([[['remember', { note: 'By purpose' }]], 'Ok']), task: 'Go', tools: { remember: createMemory(file).tool } });
  const second = scripted(['Ok']);
  await runAgent({ model: second, task: 'Go', system: await createMemory(file).system('Help.') });
  assert.match(second.requests[0].system, /^Help\.[^]*- By purpose$/);
});

test('with nothing remembered, the instructions stay as they are', async () => {
  assert.equal(await createMemory(await newFile()).system('Help.'), 'Help.');
});

test('the user can remove a note, and repeats are stored once', async () => {
  const memory = createMemory(await newFile());
  for (const note of ['a', 'b', 'a ']) await memory.tool.run({ note });
  assert.deepEqual(await memory.list(), ['a', 'b']);
  await memory.forget('a');
  assert.deepEqual(await memory.list(), ['b']);
});

test('a full memory and a bad note are refused', async () => {
  const memory = createMemory(await newFile());
  for (let i = 0; i < 20; i++) await memory.tool.run({ note: `note ${i}` });
  await assert.rejects(memory.tool.run({ note: 'one more' }), /full/);
  await assert.rejects(memory.tool.run({ note: ' ' }), /1 to 200/);
  assert.equal((await memory.list()).length, 20);
});

test('a damaged file is reported, never silently replaced', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'memory-test-')), 'memory.json');
  await writeFile(file, '["half a no');
  await assert.rejects(createMemory(file).tool.run({ note: 'x' }), /could not be read/);
});
