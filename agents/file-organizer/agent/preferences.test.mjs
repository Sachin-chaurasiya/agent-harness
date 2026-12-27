// What is promised about questions: they are asked once, and only after looking for a saved answer.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreferences } from './preferences.mjs';

test('asks at most two multiple-choice questions, and none once preferences are saved', async () => {
  const shown = [];
  const chooseFirst = async card => {
    shown.push(card.question);
    return card.options[0];
  };

  // It has to look through everything that is saved before it may ask.
  const firstRun = createPreferences(chooseFirst);
  assert.equal(await firstRun.answer('Too early?', ['a', 'b']), null);
  firstRun.toolFinished('memory_search', { query: 'type' }, { memories: [] });
  assert.equal(await firstRun.answer('Partial look?', ['a', 'b']), null);
  firstRun.toolFinished('memory_search', { query: '' }, { memories: [] });

  // A question with one answer is not a question.
  assert.equal(await firstRun.answer('One option?', ['a', 'a']), null);
  assert.equal(firstRun.skipQuestions, false);
  assert.deepEqual(shown, []);

  // An answer counts as unsaved until the agent saves it.
  assert.equal(await firstRun.answer('Q1', ['a', 'b']), 'a');
  assert.deepEqual(firstRun.unsaved, [{ question: 'Q1', answer: 'a' }]);
  firstRun.toolFinished('memory_remember', {}, { memory: { id: 'm' } });
  assert.deepEqual(firstRun.unsaved, []);

  // Two questions is the most.
  assert.equal(await firstRun.answer('Q2', ['c', 'd']), 'c');
  assert.equal(await firstRun.answer('Q3', ['a', 'b']), null);
  assert.equal(firstRun.skipQuestions, true);

  // The next run finds the saved answer and asks nothing.
  const nextRun = createPreferences(chooseFirst);
  nextRun.toolFinished('memory_search', { query: '' }, { memories: [{}] });
  assert.equal(nextRun.skipQuestions, true);
  assert.equal(await nextRun.answer('Again?', ['a', 'b']), null);
  assert.deepEqual(shown, ['Q1', 'Q2']);
});
