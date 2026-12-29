// What the referee promises: nothing invented or changed gets through, and nothing real is refused.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkQuote, checkRuling } from './referee.mjs';

const PAGE = `# Moving house
We were **unable to scale** the team’s work until we split it up.
Costs rose by 1.5 percent in the first year, then they fell.
The [full report](https://example.com/r) says that small teams should wait.`;

// Makes a short example long enough to count as a quote.
const FILLER = 'and nobody on the team was surprised by it';

const assertNotOnPage = (quote, page) =>
  assert.throws(() => checkQuote(quote, page), /not on the page/, quote);

test('a quote that is on the page is accepted, whatever its spaces, quote marks and formatting', () => {
  const sameWords = [
    "unable to scale the team's work until we split it up",
    'We were unable  to scale the\nteam’s work until we split it up.',
    '"The full report says that small teams should wait."',
    'the full report says that small teams should...',
  ];

  for (const quote of sameWords) assert.ok(checkQuote(quote, PAGE).quote, quote);
});

test('the page decides the wording, and the words around it come along', () => {
  const { quote, context } = checkQuote('COSTS ROSE BY 1.5 PERCENT in the first year', PAGE);

  assert.equal(quote, 'Costs rose by 1.5 percent in the first year');
  assert.match(context, /then they fell/);
});

test('invented, stitched and changed quotes are thrown out', () => {
  assertNotOnPage('Small teams always save money by splitting up', PAGE);
  assertNotOnPage('Costs rose by 15 percent in the first year', PAGE);

  const stitched = 'We were unable to scale ... small teams should wait';
  assert.throws(() => checkQuote(stitched, PAGE), /joins separate parts/);
});

test('a quote cannot change the meaning by starting or ending inside a word or number', () => {
  assertNotOnPage("able to scale the team's work until we split it up", PAGE);
  assertNotOnPage('5 percent in the first year, then they fell', PAGE);
  assertNotOnPage('until we split it up. Costs rose by 1', PAGE);
});

test('a quote too short to mean anything is thrown out', () => {
  assert.throws(() => checkQuote('we split it up', PAGE), /6 to 60 words/);
});

test('numbers keep every sign that changes them', () => {
  const examples = [
    { onPage: 'It took 10² ms', changed: 'It took 102 ms' },
    { onPage: 'We saw 5 × 10⁶ rows', changed: 'We saw 5 × 106 rows' },
    { onPage: 'It took 1½ years', changed: 'It took 11⁄2 years' },
    { onPage: 'The limit is 2**10', changed: 'The limit is 210' },
    { onPage: 'We moved 2 * 3 apps', changed: 'We moved 2 3 apps' },
  ];

  for (const { onPage, changed } of examples) {
    const page = `${onPage} ${FILLER}.`;
    assert.equal(checkQuote(`${onPage} ${FILLER}`, page).quote, `${onPage} ${FILLER}`);
    assertNotOnPage(`${changed} ${FILLER}`, page);
  }

  const startsWithDot = `.5 percent moved ${FILLER}`;
  assert.equal(checkQuote(startsWithDot, `Only ${startsWithDot}.`).quote, startsWithDot);
});

test('a quote cannot drop a sign, half a word or part of a number at its start', () => {
  assertNotOnPage(`5 percent more ${FILLER}`, `We saw -5 percent more ${FILLER}.`);
  assertNotOnPage(`5 percent moved ${FILLER}`, `Only .5 percent moved ${FILLER}.`);
  assertNotOnPage(`000 people left ${FILLER}`, `Over 12 000 people left ${FILLER}.`);
  assertNotOnPage(`2 of them left ${FILLER}`, `About 1/2 of them left ${FILLER}.`);
  assertNotOnPage(`profitable today ${FILLER}`, `It is non-profitable today ${FILLER}.`);
  assertNotOnPage(`5 percent left ${FILLER}`, `Fewer than <5 percent left ${FILLER}.`);
});

test('a quote cannot drop a sign, half a word or part of a number at its end', () => {
  assertNotOnPage(`${FILLER} and they really can`, `${FILLER} and they really can't split.`);
  assertNotOnPage(`${FILLER} and the bill was 10`, `${FILLER} and the bill was 10'000 francs.`);
  assertNotOnPage(`${FILLER} and costs rose 5`, `${FILLER} and costs rose 5% in May.`);
  assertNotOnPage(`${FILLER} and it cost 12`, `${FILLER} and it cost 12 000 euros.`);
});

test('a quote cannot drop what makes a number larger, or "more than" in front of it', () => {
  const quote = `${FILLER} and it cost about 5`;
  for (const rest of [' million', '-thousand', '€', ' $', ' percent', '^10', '**10']) {
    assertNotOnPage(quote, `${quote}${rest} in all.`);
  }
  assert.ok(checkQuote(quote, `${quote} in all.`));

  const users = `100 users are too many ${FILLER}`;
  assertNotOnPage(users, `Limits\n> ${users}.`);
});

test('dashes, links and brackets do not get a real quote refused', () => {
  const betweenDashes = `We tried—it was profitable ${FILLER}—and stayed.`;
  assert.ok(checkQuote(`it was profitable ${FILLER}`, betweenDashes));

  const link = '[split apps](https://en.wikipedia.org/wiki/App_(software))';
  const withLink = `We read about ${link} today ${FILLER}.`;
  assert.ok(checkQuote(`read about split apps today ${FILLER}`, withLink));
});

test('a letter that grows in lowercase does not shift the quote', () => {
  const quoteAfterIt = 'The team was very happy with the split';
  assert.ok(checkQuote(quoteAfterIt, `İstanbul office. ${quoteAfterIt}.`));

  const quote = 'not say we were happy with it at all';
  const page = 'İİİİ. We did not say we were happy with it at all, no.';
  assert.equal(checkQuote(quote, page).quote, quote);
});

test('a link cannot hide words between two parts of a quote', () => {
  const address = 'https://x.example/a We changed our mind. Do not';

  assertNotOnPage(
    'Our advice is to split the app now',
    `Our advice is [to split](${address}) the app now`,
  );
});

test('an odd page cannot freeze the referee', () => {
  const pageLength = 200_000;

  for (const part of ['[', '\n', '[a](', '#', '*', '> ', ' "']) {
    const page = part.repeat(pageLength / part.length);
    const started = performance.now();

    assert.throws(() => checkQuote('some words that are not on it', page));

    const took = Math.round(performance.now() - started);
    assert.ok(took < 1000, `${JSON.stringify(part)} took ${took} ms`);
  }
});

const REST_OF_RULING = {
  summary: 'Do it.',
  would_change_it: 'More data.',
  still_unclear: 'The cost.',
};

test('a ruling with missing or odd parts is refused with a reason the model can use', () => {
  const evidence = [{ id: 'A1' }];
  const goodReason = { point: 'A1', why: 'It fits.' };
  const check = changes =>
    checkRuling({ ...REST_OF_RULING, winner: 'A', reasons: [goodReason], ...changes }, evidence);

  assert.throws(() => check({ reasons: [null] }), /needs a point and a why/);
  assert.throws(() => check({ reasons: [{ point: 'A1' }] }), /needs a point and a why/);

  const withoutTexts = { winner: 'A', reasons: [goodReason] };
  assert.throws(() => checkRuling(withoutTexts, evidence), /needs a summary/);

  // A repeated reason counts once, and anything we didn't ask for is left out.
  const cleaned = check({ reasons: [goodReason, goodReason], readings: 'none' });
  assert.deepEqual(cleaned, { ...REST_OF_RULING, winner: 'A', reasons: [goodReason] });
});

test('a ruling must rest on accepted points, with at least one from the winner', () => {
  const evidence = [{ id: 'A1' }, { id: 'B1' }];
  const rule = (winner, ...pointIds) => {
    const reasons = pointIds.map(point => ({ point, why: 'It fits.' }));
    return checkRuling({ ...REST_OF_RULING, winner, reasons }, evidence);
  };

  assert.equal(rule('A', 'A1', 'B1').winner, 'A');
  assert.equal(rule('unclear').winner, 'unclear');
  assert.throws(() => rule('A', 'A1', 'A7'), /no accepted point called A7/);
  assert.throws(() => rule('A'), /at least one reason/);
  assert.throws(() => rule('A', 'B1'), /can't win without/);
  assert.throws(() => rule('both', 'A1'), /must be A, B or unclear/);
});
