// What the loop promises, checked with pretend models so that it is free and always the same.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scripted } from '../model.mjs';
import { runAgent } from './agent.mjs';

const tools = {
  add: {
    description: 'Add',
    input: { type: 'object' },
    run: ({ a, b }) => {
      if (a === undefined) throw Error('a is missing');
      return a + b;
    },
  },
};

// What the loop told the model about its tools, in the last message of a request.
const toolResultsIn = request => request.messages.at(-1).content;

test('feeds each tool result back until the model answers', async () => {
  const model = scripted([[['add', { a: 1, b: 2 }]], [['add', { a: 3, b: 3 }]], 'It is 6.']);

  const result = await runAgent({ model, tools, task: 'Add up' });

  assert.deepEqual([result.answer, result.steps, result.finished], ['It is 6.', 3, true]);
  const lastRequest = model.requests[2];
  assert.equal(toolResultsIn(lastRequest)[0].content, '6');
  // The task, then a request and a result for each of the two sums.
  assert.equal(lastRequest.messages.length, 5);
});

test('a failing or unknown tool is reported to the model instead of crashing', async () => {
  const model = scripted([
    [
      ['add', {}],
      ['fly', {}],
    ],
    'Sorry.',
  ]);

  await runAgent({ model, tools, task: 'Go' });

  const results = toolResultsIn(model.requests[1]);
  assert.deepEqual(
    results.map(({ content, is_error }) => [content, is_error]),
    [
      ['a is missing', true],
      ['There is no tool called fly.', true],
    ],
  );
});

test('running out of steps is never reported as finished', async () => {
  const neverStops = async () => ({
    stop_reason: 'tool_use',
    content: [{ type: 'tool_use', id: 'x', name: 'add', input: { a: 1, b: 1 } }],
  });

  const result = await runAgent({ model: neverStops, tools, task: 'Go', maxSteps: 4 });

  assert.deepEqual([result.finished, result.reason, result.steps], [false, 'step limit', 4]);
});

test('a reply that was cut short is not reported as finished', async () => {
  const cutShort = async () => ({
    stop_reason: 'max_tokens',
    content: [{ type: 'text', text: 'I was about to' }],
  });

  const result = await runAgent({ model: cutShort, task: 'Go' });

  assert.equal(result.finished, false);
});
