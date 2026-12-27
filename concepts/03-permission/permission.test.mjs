// What the wrapper promises: nothing happens without a clear yes.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { scripted } from '../model.mjs';
import { withPermission } from './permission.mjs';

// A pretend tool that only writes down what it would have deleted.
function guardedDelete(ask) {
  const deleted = [];
  const deleteFile = {
    description: 'Delete',
    input: { type: 'object' },
    run: ({ name }) => {
      deleted.push(name);
      return 'Deleted.';
    },
  };
  return { deleted, tools: { delete_file: withPermission(deleteFile, ask) } };
}

test('asks about each file, and a no stops only that one', async () => {
  const { deleted, tools } = guardedDelete(({ name }) => name === 'a');
  const model = scripted([
    [
      ['delete_file', { name: 'a' }],
      ['delete_file', { name: 'b' }],
    ],
    'Done.',
  ]);

  const { finished } = await runAgent({ model, tools, task: 'Clean up' });

  assert.deepEqual([deleted, finished], [['a'], true]);
  const [, resultForB] = model.requests[1].messages.at(-1).content;
  assert.match(resultForB.content, /user said no/);
});

test('only a real yes counts', async () => {
  // Even the word "yes" is refused: turning words into a decision is the job of whoever asks.
  for (const answer of [false, undefined, null, 'no', 'yes', 1]) {
    const { deleted, tools } = guardedDelete(() => answer);

    await assert.rejects(tools.delete_file.run({ name: 'a' }), /said no/);

    assert.deepEqual(deleted, []);
  }
});
