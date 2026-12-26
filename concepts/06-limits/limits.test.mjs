import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { inRounds, withBudget } from './limits.mjs';

test('a spent budget stops the run, and it is not called finished', async () => {
  let asked = 0;
  const model = withBudget(async () => { asked++; return { stop_reason: 'tool_use', usage: { input_tokens: 40, output_tokens: 10 }, content: [{ type: 'tool_use', id: 'x', name: 'wait', input: {} }] }; }, 100);
  const { finished, reason } = await runAgent({ model, task: 'Go', tools: { wait: { run: () => 'ok' } }, maxSteps: 50 });
  assert.deepEqual([finished, reason, asked, model.used], [false, 'budget spent', 2, 100]);
});

test('what one round leaves behind goes into the next', async () => {
  const left = new Set([1, 2, 3, 4, 5]), given = [];
  const result = await inRounds({ left: () => [...left], size: 3, work: async items => { given.push(items); for (const item of items.slice(0, 2)) left.delete(item); } });
  assert.deepEqual(given, [[1, 2, 3], [3, 4, 5], [5]]);
  assert.deepEqual(result, { done: true, left: [], rounds: 3 });
});

test('a round without progress ends the job honestly instead of looping forever', async () => {
  const result = await inRounds({ left: () => ['stuck'], size: 3, work: async () => {} });
  assert.deepEqual(result, { done: false, left: ['stuck'], rounds: 1 });
});
