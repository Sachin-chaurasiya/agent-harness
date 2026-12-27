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

const long = 'and nobody on the team was surprised by it';
test('numbers keep every sign that changes them', () => {
  for (const [text, wrong] of [['It took 10² ms', 'It took 102 ms'], ['We saw 5 × 10⁶ rows', 'We saw 5 × 106 rows'], ['It took 1½ years', 'It took 11⁄2 years'], ['The limit is 2**10', 'The limit is 210'], ['We moved 2 * 3 apps', 'We moved 2 3 apps']]) {
    assert.equal(checkQuote(`${text} ${long}`, `${text} ${long}.`).quote, `${text} ${long}`);
    assert.throws(() => checkQuote(`${wrong} ${long}`, `${text} ${long}.`), /not on the page/, wrong);
  }
  assert.equal(checkQuote(`.5 percent moved ${long}`, `Only .5 percent moved ${long}.`).quote, `.5 percent moved ${long}`);
});

test('a quote cannot drop a sign, half a word or part of a number at either end', () => {
  for (const [page, quote] of [
    [`We saw -5 percent more ${long}.`, `5 percent more ${long}`], [`Only .5 percent moved ${long}.`, `5 percent moved ${long}`],
    [`Over 12 000 people left ${long}.`, `000 people left ${long}`], [`About 1/2 of them left ${long}.`, `2 of them left ${long}`],
    [`It is non-profitable today ${long}.`, `profitable today ${long}`], [`Fewer than <5 percent left ${long}.`, `5 percent left ${long}`],
    [`${long} and they really can't split.`, `${long} and they really can`], [`${long} and the bill was 10'000 francs.`, `${long} and the bill was 10`],
    [`${long} and costs rose 5% in May.`, `${long} and costs rose 5`], [`${long} and it cost 12 000 euros.`, `${long} and it cost 12`],
  ]) assert.throws(() => checkQuote(quote, page), /not on the page/, quote);
});

test('dashes, links and brackets do not get a real quote refused', () => {
  assert.ok(checkQuote(`it was profitable ${long}`, `We tried—it was profitable ${long}—and stayed.`));
  assert.ok(checkQuote(`read about split apps today ${long}`, `We read about [split apps](https://en.wikipedia.org/wiki/App_(software)) today ${long}.`));
  assert.ok(checkQuote('The team was very happy with the split', 'İstanbul office. The team was very happy with the split.'));
  assert.equal(checkQuote('not say we were happy with it at all', 'İİİİ. We did not say we were happy with it at all, no.').quote, 'not say we were happy with it at all');
});

test('a link cannot hide words between two parts of a quote', () => {
  assert.throws(() => checkQuote('Our advice is to split the app now', 'Our advice is [to split](https://x.example/a We changed our mind. Do not) the app now'), /not on the page/);
});

test('an odd page cannot freeze the referee', () => {
  for (const page of ['[', '\n', '[a](', '#', '*', '> ', ' "'].map(part => part.repeat(200_000 / part.length))) {
    const started = performance.now();
    assert.throws(() => checkQuote('some words that are not on it', page));
    assert.ok(performance.now() - started < 1000, `${JSON.stringify(page.slice(0, 4))} took ${Math.round(performance.now() - started)} ms`);
  }
});

const full = { summary: 'Do it.', would_change_it: 'More data.', still_unclear: 'The cost.' };
test('a ruling with missing or odd parts is refused with a reason the model can use', () => {
  const evidence = [{ id: 'A1' }], reasons = [{ point: 'A1', why: 'It fits.' }];
  assert.throws(() => checkRuling({ ...full, winner: 'A', reasons: [null] }, evidence), /needs a point and a why/);
  assert.throws(() => checkRuling({ ...full, winner: 'A', reasons: [{ point: 'A1' }] }, evidence), /needs a point and a why/);
  assert.throws(() => checkRuling({ winner: 'A', reasons }, evidence), /needs a summary/);
  assert.deepEqual(checkRuling({ ...full, winner: 'A', reasons: [...reasons, ...reasons], readings: 'none' }, evidence), { ...full, winner: 'A', reasons });
});

test('a ruling must rest on accepted points, with at least one from the winner', () => {
  const evidence = [{ id: 'A1' }, { id: 'B1' }];
  const rule = (winner, ...points) => () => checkRuling({ ...full, winner, reasons: points.map(point => ({ point, why: 'It fits.' })) }, evidence);
  assert.equal(rule('A', 'A1', 'B1')().winner, 'A');
  assert.equal(rule('unclear')().winner, 'unclear');
  assert.throws(rule('A', 'A1', 'A7'), /no accepted point called A7/);
  assert.throws(rule('A'), /at least one reason/);
  assert.throws(rule('A', 'B1'), /can't win without/);
  assert.throws(rule('both', 'A1'), /must be A, B or unclear/);
});
