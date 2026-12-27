// What the memory promises: notes last, the person stays in charge, and none is lost quietly.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { scripted } from '../model.mjs';
import { createMemory } from './memory.mjs';

const newFolder = () => mkdtemp(join(tmpdir(), 'memory-test-'));

// A file that does not exist yet, in a folder that does not exist either.
const newFile = async () => join(await newFolder(), 'notes', 'memory.json');

test('a note from one run reaches the model in the next', async () => {
  const file = await newFile();
  const firstModel = scripted([[['remember', { note: 'By purpose' }]], 'Ok']);
  const secondModel = scripted(['Ok']);

  // The memory is created anew each time, so the file is all that connects the two runs.
  await runAgent({ model: firstModel, task: 'Go', tools: { remember: createMemory(file).tool } });
  const system = await createMemory(file).system('Help.');
  await runAgent({ model: secondModel, task: 'Go', system });

  assert.match(secondModel.requests[0].system, /^Help\.[^]*- By purpose$/);
});

test('with nothing remembered, the instructions stay as they are', async () => {
  const memory = createMemory(await newFile());

  assert.equal(await memory.system('Help.'), 'Help.');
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
  for (let number = 0; number < 20; number++) await memory.tool.run({ note: `note ${number}` });

  await assert.rejects(memory.tool.run({ note: 'one more' }), /full/);
  await assert.rejects(memory.tool.run({ note: ' ' }), /1 to 200/);

  assert.equal((await memory.list()).length, 20);
});

test('a damaged file is reported, never silently replaced', async () => {
  const file = join(await newFolder(), 'memory.json');
  await writeFile(file, '["half a no');
  const memory = createMemory(file);

  await assert.rejects(memory.tool.run({ note: 'x' }), /could not be read/);
});
