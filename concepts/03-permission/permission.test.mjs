import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { scripted } from '../model.mjs';
import { withPermission } from './permission.mjs';

const setup = answer => {
  const deleted = [];
  const tool = { description: 'Delete', input: { type: 'object' }, run: ({ name }) => { deleted.push(name); return 'Deleted.'; } };
  return { deleted, tools: { delete_file: withPermission(tool, answer) } };
};

test('asks about each file, and a no stops only that one', async () => {
  const { deleted, tools } = setup(({ name }) => name === 'a');
  const model = scripted([[['delete_file', { name: 'a' }], ['delete_file', { name: 'b' }]], 'Done.']);
  const { finished } = await runAgent({ model, tools, task: 'Clean up' });
  assert.deepEqual([deleted, finished], [['a'], true]);
  assert.match(model.requests[1].messages.at(-1).content[1].content, /user said no/);
});

test('only a real yes counts', async () => {
  for (const answer of [false, undefined, null, 'no', 'yes', 1]) {
    const { deleted, tools } = setup(() => answer);
    await assert.rejects(tools.delete_file.run({ name: 'a' }), /said no/);
    assert.deepEqual(deleted, []);
  }
});
