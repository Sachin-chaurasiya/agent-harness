// What the two limits promise: they stop in time, and they never call unfinished work done.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { inRounds, withBudget } from './limits.mjs';

test('a spent budget stops the run, and it is not called finished', async () => {
  let timesAsked = 0;
  const neverStops = async () => {
    timesAsked++;
    return {
      stop_reason: 'tool_use',
      usage: { input_tokens: 40, output_tokens: 10 },
      content: [{ type: 'tool_use', id: 'x', name: 'wait', input: {} }],
    };
  };
  const tools = { wait: { run: () => 'ok' } };
  const model = withBudget(neverStops, 100);

  const { finished, reason } = await runAgent({ model, task: 'Go', tools, maxSteps: 50 });

  // Each reply costs 50, so two of them spend the 100.
  assert.deepEqual([finished, reason, timesAsked, model.used], [false, 'budget spent', 2, 100]);
});

test('what one round leaves behind goes into the next', async () => {
  const unfinished = new Set([1, 2, 3, 4, 5]);
  const given = [];
  // Gets three items each time, but only manages two.
  const work = async items => {
    given.push(items);
    for (const item of items.slice(0, 2)) unfinished.delete(item);
  };

  const result = await inRounds({ left: () => [...unfinished], work, size: 3 });

  assert.deepEqual(given, [[1, 2, 3], [3, 4, 5], [5]]);
  assert.deepEqual(result, { done: true, left: [], rounds: 3 });
});

test('a round without progress ends the job honestly instead of looping forever', async () => {
  const doesNothing = async () => {};

  const result = await inRounds({ left: () => ['stuck'], work: doesNothing, size: 3 });

  assert.deepEqual(result, { done: false, left: ['stuck'], rounds: 1 });
});
