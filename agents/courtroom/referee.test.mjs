import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkQuote, checkRuling } from './referee.mjs';

const page = `# Moving house
We were **unable to scale** the team’s work until we split it up.
Costs rose by 1.5 percent in the first year, then they fell.
The [full report](https://example.com/r) says that small teams should wait.`;

test('a quote that is on the page is accepted, whatever its spaces, quote marks and formatting', () => {
  for (const quote of [
    "unable to scale the team's work until we split it up",
    'We were unable  to scale the\nteam’s work until we split it up.',
    '"The full report says that small teams should wait."',
    'the full report says that small teams should...',
  ]) assert.ok(checkQuote(quote, page).quote, quote);
});

test('the page decides the wording, and the words around it come along', () => {
  const { quote, context } = checkQuote('COSTS ROSE BY 1.5 PERCENT in the first year', page);
  assert.equal(quote, 'Costs rose by 1.5 percent in the first year');
  assert.match(context, /then they fell/);
});

test('invented, stitched and changed quotes are thrown out', () => {
  assert.throws(() => checkQuote('Small teams always save money by splitting up', page), /not on the page/);
  assert.throws(() => checkQuote('We were unable to scale ... small teams should wait', page), /joins separate parts/);
  assert.throws(() => checkQuote('Costs rose by 15 percent in the first year', page), /not on the page/);
});

test('a quote cannot change the meaning by starting or ending inside a word or number', () => {
  assert.throws(() => checkQuote("able to scale the team's work until we split it up", page), /not on the page/);
  assert.throws(() => checkQuote('5 percent in the first year, then they fell', page), /not on the page/);
  assert.throws(() => checkQuote('until we split it up. Costs rose by 1', page), /not on the page/);
});

test('a quote too short to mean anything is thrown out', () => {
  assert.throws(() => checkQuote('we split it up', page), /6 to 60 words/);
});

test('a ruling must rest on accepted points, with at least one from the winner', () => {
  const evidence = [{ id: 'A1' }, { id: 'B1' }];
  const rule = (winner, ...points) => () => checkRuling({ winner, reasons: points.map(point => ({ point, why: '' })) }, evidence);
  assert.equal(rule('A', 'A1', 'B1')().winner, 'A');
  assert.equal(rule('unclear')().winner, 'unclear');
  assert.throws(rule('A', 'A1', 'A7'), /no accepted point called A7/);
  assert.throws(rule('A'), /at least one reason/);
  assert.throws(rule('A', 'B1'), /can't win without/);
  assert.throws(rule('both', 'A1'), /must be A, B or unclear/);
});
