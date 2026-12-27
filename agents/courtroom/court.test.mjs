import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { scripted } from '../../concepts/model.mjs';
import { LIMITS, runCase } from './court.mjs';
import { exa } from './exa.mjs';
import { example } from './example.mjs';

const REAL = 'Our releases became slower for a whole year after the change';
const page = { url: 'https://example.com/a', title: 'A year later', passages: [REAL], text: `We tried it. ${REAL}. Then it got better.` };
const look = ['search', { query: 'teams that did it' }];
const point = (quote = REAL, number = 1) => ['hand_in_point', { claim: 'It is slow at first', page: number, quote }];
const rule = (winner, ...points) => ['rule', { winner, summary: 'Do it.', reasons: points.map(id => ({ point: id, why: 'It fits.' })), would_change_it: '-', still_unclear: '-' }];

// The judge reads the evidence twice, at the same time. Each reading gets the same replies, or its own under A and B.
function bothReadings(script) {
  const readings = {};
  const model = request => {
    const task = request.messages[0].content;
    const first = task.indexOf('Side A argues') < task.indexOf('Side B argues') ? 'A' : 'B';
    readings[first] ??= scripted(Array.isArray(script) ? script : script[first]);
    model.requests.push(structuredClone(request));
    return readings[first](request);
  };
  model.requests = [];
  return model;
}

async function hold({ A = ['Nothing.', 'Nothing.'], B = ['Nothing.', 'Nothing.'], judge = [[rule('A', 'A1')]], ...more } = {}) {
  const make = replies => typeof replies === 'function' ? replies : scripted(replies);
  const models = { A: make(A), B: make(B), judge: bothReadings(judge) };
  const feed = createFeed();
  const result = await runCase({ question: 'Split it?', sides: ['Split', 'Keep'], models, feed, search: async () => [page], wait: 0, ...more });
  return { ...result, models, events: feed.events, of: type => feed.events.filter(event => event.type === type) };
}
const everythingSent = model => JSON.stringify(model.requests);

test('a case runs from evidence to a ruling', async () => {
  const { outcome, ruling, of } = await hold({ A: [[look], [point()], 'Done.', 'Done.'] });
  assert.equal(outcome, 'ruled');
  assert.deepEqual([ruling.winner, ruling.reasons[0].point], ['A', 'A1']);
  assert.equal(of('accepted')[0].url, page.url);
});

test('invented quotes and pages nobody was given never become evidence, and the side is told why', async () => {
  const { outcome, models, of } = await hold({ A: [[look], [point('Everyone who tried this was happier within a week'), point(REAL, 7)], 'Done.', 'Done.'] });
  assert.equal(outcome, 'no evidence');
  assert.equal(models.judge.requests.length, 0);
  assert.equal(of('thrown out').length, 2);
  assert.match(everythingSent(models.A), /not on the page.*never given a page 7/);
});

test('a side cannot use a page that only the other side found', async () => {
  const { of } = await hold({ A: [[look], 'Done.', 'Done.'], B: [[point()], 'Done.', 'Done.'] });
  assert.match(of('thrown out')[0].reason, /never given/);
});

test('a side that keeps asking gets no extra searches or points', async () => {
  let n = 0;
  const greedy = async () => ({ stop_reason: 'tool_use', content: [look, ['hand_in_point', { claim: 'More', page: 1, quote: `Finding number ${++n} is that it took much longer` }]]
    .map(([name, input], i) => ({ type: 'tool_use', id: `${n}-${i}`, name, input })) });
  const text = Array.from({ length: 99 }, (_, i) => `Finding number ${i} is that it took much longer.`).join(' ');
  let searches = 0;
  const { of } = await hold({ A: greedy, search: async () => { searches++; return [{ ...page, text }]; } });
  assert.equal(searches, LIMITS[1].searches + LIMITS[2].searches);
  assert.equal(of('accepted').length, LIMITS[1].points + LIMITS[2].points);
  assert.equal(of('cut short').length, 0);
});

test('a side with nothing left to do is not asked again', async () => {
  const quotes = Array.from({ length: 5 }, (_, i) => `Finding number ${i} is that it took much longer`);
  const { models, outcome } = await hold({
    A: [[look, look, look], quotes.slice(0, 3).map(quote => point(quote)), [look, look], quotes.slice(3).map(quote => point(quote))],
    search: async () => [{ ...page, text: quotes.join('. ') }],
  });
  assert.deepEqual([outcome, models.A.requests.length], ['ruled', 4]);
});

test('the judge gets no search and never sees what was thrown out', async () => {
  const fake = 'Everyone who tried this was happier within a week';
  const { models } = await hold({ A: [[look], [point(fake), point()], 'Done.', 'Done.'] });
  assert.deepEqual(models.judge.requests[0].tools.map(({ name }) => name), ['rule']);
  assert.ok(everythingSent(models.judge).includes(REAL));
  assert.ok(!everythingSent(models.judge).includes(fake));
});

test('sides see the accepted points of the other side, not its searches or thrown-out quotes', async () => {
  const fake = 'Everyone who tried this was happier within a week';
  const { models } = await hold({ A: [[['search', { query: 'my secret plan' }]], [point(fake), point()], 'Done.', 'Done.'] });
  const seen = everythingSent(models.B);
  assert.ok(seen.includes(REAL));
  assert.ok(!seen.includes(fake) && !seen.includes('my secret plan'));
});

test('a ruling that names missing evidence is refused, and twice ends the case', async () => {
  const A = [[look], [point()], 'Done.', 'Done.'];
  assert.equal((await hold({ A, judge: [[rule('A', 'A9')], [rule('A', 'A1')]] })).outcome, 'ruled');
  assert.equal((await hold({ A, judge: [[rule('A', 'A9')], [rule('B', 'A1')]] })).outcome, 'no ruling');
});

test('the judge reads the evidence in both orders, and two different rulings make it unclear', async () => {
  const both = { A: [[look], [point()], 'Done.', 'Done.'], B: [[look], [point('We tried it. Our releases became slower for a whole year')], 'Done.', 'Done.'] };
  const agreed = await hold({ ...both, judge: [[rule('A', 'A1')]] });
  assert.equal(agreed.ruling.winner, 'A');
  assert.equal(agreed.ruling.readings, undefined);
  const first = agreed.models.judge.requests.map(({ messages: [{ content }] }) => content.indexOf('Side A argues') < content.indexOf('Side B argues'));
  assert.deepEqual(first.sort(), [false, true]);

  for (const other of [rule('B', 'B1'), rule('unclear')]) {
    const { outcome, ruling } = await hold({ ...both, judge: { A: [[rule('A', 'A1')]], B: [[other]] } });
    assert.deepEqual([outcome, ruling.winner], ['ruled', 'unclear']);
    assert.equal(ruling.would_change_it, other[1].winner === 'unclear' ? '-' : undefined);
    assert.deepEqual(ruling.readings.map(({ first, winner }) => [first, winner]), [['A', 'A'], ['B', other[1].winner]]);
  }
  assert.equal((await hold({ ...both, judge: { A: [[rule('A', 'A1')]], B: [[rule('A', 'A9')], [rule('A', 'A9')]] } })).outcome, 'no ruling');
});

test('a judge who only talks is reminded once, then there is no ruling', async () => {
  const A = [[look], [point()], 'Done.', 'Done.'];
  assert.equal((await hold({ A, judge: ['Side A, I think.', [rule('A', 'A1')]] })).outcome, 'ruled');
  assert.equal((await hold({ A, judge: ['Side A, I think.', 'As I said.'] })).outcome, 'no ruling');
});

test('if one side fails there is no ruling, and a single hiccup is forgiven', async () => {
  const failing = times => { const good = scripted(['Done.', 'Done.']); return async request => { if (times-- > 0) throw Error('The model is down.'); return good(request); }; };
  const A = [[look], [point()], 'Done.', 'Done.'];
  assert.equal((await hold({ A, B: failing(1) })).outcome, 'ruled');
  const { outcome, reason, models } = await hold({ A, B: failing(99) });
  assert.deepEqual([outcome, reason], ['failed', 'The model is down.']);
  assert.equal(models.judge.requests.length, 0);
});

test('what the person adds reaches both sides and the judge, and silence about it is reported', async () => {
  const fact = 'Nobody here has run servers';
  const { models, ruling } = await hold({ askPerson: async () => fact, A: [[look], [point()], 'Done.', [['answer', { to: 'fact', answer: 'You can learn.' }]], 'Done.'] });
  for (const model of Object.values(models)) assert.ok(everythingSent(model).includes(fact));
  assert.deepEqual(ruling.silent, ['B']);
});

test('a side that could not take part does not lose for it', async () => {
  const A = [[look], [point()], 'Done.', 'Done.'];
  let searches = 0;
  const onlyA = await hold({ A, B: [[look], 'Done.', 'Done.'], search: async () => { if (searches++) throw Error('Down.'); return [page]; } });
  assert.deepEqual([onlyA.outcome, onlyA.models.judge.requests.length], ['failed', 0]);
  assert.match(onlyA.reason, /"Keep" could not search/);

  const costly = async () => ({ stop_reason: 'tool_use', usage: { input_tokens: LIMITS.tokens }, content: [{ type: 'tool_use', id: '1', name: 'search', input: { query: 'q' } }] });
  const { outcome, reason } = await hold({ A, B: costly });
  assert.equal(outcome, 'failed');
  assert.match(reason, /"Keep" reached its limit/);
});

test('a side that was cut short after bringing evidence is named to the judge and in the ruling', async () => {
  let n = 0;
  const B = async () => {
    const [name, input] = n++ ? point() : look;
    return { stop_reason: 'tool_use', usage: { input_tokens: n > 1 ? LIMITS.tokens : 0 }, content: [{ type: 'tool_use', id: String(n), name, input }] };
  };
  const { ruling, models } = await hold({ A: [[look], [point()], 'Done.', 'Done.'], B });
  assert.deepEqual(ruling.cut, ['B']);
  assert.match(everythingSent(models.judge), /had to stop early.*B/);
});

test('stopping ends the case without asking the judge', async () => {
  const stop = new AbortController();
  const { outcome, models } = await hold({ signal: stop.signal, askPerson: async () => { stop.abort(); return ''; } });
  assert.equal(outcome, 'stopped');
  assert.equal(models.judge.requests.length, 0);
});

test('a failed search is news for the side, but a refused key ends the case', async () => {
  const answering = status => exa({ key: 'k', fetch: async () => new Response('{}', { status }) });
  const A = [[look], 'Done.', 'Done.'];
  assert.equal((await hold({ A, search: answering(500) })).outcome, 'no evidence');
  const { outcome, reason } = await hold({ A, search: answering(401) });
  assert.equal(outcome, 'failed');
  assert.match(reason, /Exa key was not accepted/);
});

test('the model reads short passages while the full page stays with the referee', async () => {
  const body = { results: [{ url: 'https://example.com/a', title: null, publishedDate: '2026-01-02T00:00:00Z', highlights: ['We tried it.'], text: page.text }, { url: 'javascript:alert(1)', text: 'x' }] };
  let sent;
  const { models, of } = await hold({ A: [[['search', { query: 'teams', objective: 'first-hand accounts' }]], [point()], 'Done.', 'Done.'], search: exa({ key: 'k', fetch: async (url, options) => { sent = JSON.parse(options.body); return Response.json(body); } }) });
  assert.deepEqual([sent.query, sent.objective], ['teams', 'first-hand accounts']);
  const given = JSON.parse(models.A.requests[1].messages.at(-1).content[0].content).pages;
  assert.deepEqual(given, [{ page: 1, url: 'https://example.com/a', title: 'https://example.com/a', published: '2026-01-02', passages: ['We tried it.'] }]);
  assert.equal(of('accepted').length, 1);
});

test('the made-up case plays to a ruling, and shows one invented quote being thrown out', async () => {
  const feed = createFeed();
  const { outcome } = await runCase({ ...example, models: example.models(), feed, askPerson: async () => example.fact });
  assert.equal(outcome, 'ruled');
  assert.equal(feed.events.filter(({ type }) => type === 'thrown out').length, 1);
  assert.equal(feed.events.filter(({ type }) => type === 'accepted').length, 5);
  assert.equal(feed.events.filter(({ status }) => status === 'failed').length, 0);
});
