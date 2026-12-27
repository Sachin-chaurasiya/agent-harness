// What a case promises: fair rounds, honest limits, and no ruling when one side had no fair chance.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { scripted } from '../../concepts/model.mjs';
import {
  everythingSent,
  holdCase,
  INVENTED_QUOTE,
  PAGE,
  point,
  REAL_QUOTE,
  search,
  SIDE_WITH_ONE_POINT,
  toolReply,
} from './court-for-tests.mjs';
import { runCase } from './court.mjs';
import { example } from './example.mjs';
import { LIMITS } from './limits.mjs';

const numberedQuote = number => `Finding number ${number} is that it took much longer`;

test('a case runs from evidence to a ruling', async () => {
  const { outcome, ruling, eventsOf } = await holdCase({ A: SIDE_WITH_ONE_POINT });

  assert.equal(outcome, 'ruled');
  assert.equal(ruling.winner, 'A');
  assert.equal(ruling.reasons[0].point, 'A1');
  assert.equal(eventsOf('accepted')[0].url, PAGE.url);
});

test('invented quotes and pages nobody was given never become evidence, and the side is told why', async () => {
  const pageNobodyGave = 7;
  const A = [
    [search],
    [point(INVENTED_QUOTE), point(REAL_QUOTE, pageNobodyGave)],
    'Done.',
    'Done.',
  ];

  const { outcome, models, eventsOf } = await holdCase({ A });

  assert.equal(outcome, 'no evidence');
  assert.equal(models.judge.requests.length, 0);
  assert.equal(eventsOf('thrown out').length, 2);
  assert.match(everythingSent(models.A), /not on the page.*never given a page 7/);
});

test('a side cannot use a page that only the other side found', async () => {
  const { eventsOf } = await holdCase({
    A: [[search], 'Done.', 'Done.'],
    B: [[point()], 'Done.', 'Done.'],
  });

  assert.match(eventsOf('thrown out')[0].reason, /never given/);
});

test('a side that keeps asking gets no extra searches or points', async () => {
  let requests = 0;
  const greedy = async () => {
    requests++;
    return toolReply([search, point(numberedQuote(requests))], { id: `call-${requests}` });
  };
  const text = Array.from({ length: 99 }, (_, number) => `${numberedQuote(number)}.`).join(' ');
  let searches = 0;

  const { eventsOf } = await holdCase({
    A: greedy,
    search: async () => {
      searches++;
      return [{ ...PAGE, text }];
    },
  });

  assert.equal(searches, LIMITS[1].searches + LIMITS[2].searches);
  assert.equal(eventsOf('accepted').length, LIMITS[1].points + LIMITS[2].points);
  assert.equal(eventsOf('cut short').length, 0);
});

test('a side with nothing left to do is not asked again', async () => {
  const quotes = Array.from({ length: 5 }, (_, number) => numberedQuote(number));
  const points = quotes.map(quote => point(quote));

  const { models, outcome } = await holdCase({
    A: [[search, search, search], points.slice(0, 3), [search, search], points.slice(3)],
    search: async () => [{ ...PAGE, text: quotes.join('. ') }],
  });

  assert.equal(outcome, 'ruled');
  assert.equal(models.A.requests.length, 4);
});

test('sides see the accepted points of the other side, not its searches or thrown-out quotes', async () => {
  const privateSearch = ['search', { query: 'my secret plan' }];
  const A = [[privateSearch], [point(INVENTED_QUOTE), point()], 'Done.', 'Done.'];

  const { models } = await holdCase({ A });

  const seenByB = everythingSent(models.B);
  assert.ok(seenByB.includes(REAL_QUOTE));
  assert.ok(!seenByB.includes(INVENTED_QUOTE));
  assert.ok(!seenByB.includes('my secret plan'));
});

test('if one side fails there is no ruling, and a single hiccup is forgiven', async () => {
  const failing = times => {
    const working = scripted(['Done.', 'Done.']);
    let failuresLeft = times;
    return async request => {
      if (failuresLeft-- > 0) throw Error('The model is down.');
      return working(request);
    };
  };

  const hiccup = await holdCase({ A: SIDE_WITH_ONE_POINT, B: failing(1) });
  assert.equal(hiccup.outcome, 'ruled');

  const down = await holdCase({ A: SIDE_WITH_ONE_POINT, B: failing(99) });
  assert.equal(down.outcome, 'failed');
  assert.equal(down.reason, 'The model is down.');
  assert.equal(down.models.judge.requests.length, 0);
});

test('what the person adds reaches both sides and the judge, and silence about it is reported', async () => {
  const fact = 'Nobody here has run servers';
  const answerToFact = ['answer', { to: 'fact', answer: 'You can learn.' }];

  const { models, ruling } = await holdCase({
    askPerson: async () => fact,
    A: [[search], [point()], 'Done.', [answerToFact], 'Done.'],
  });

  for (const model of Object.values(models)) assert.ok(everythingSent(model).includes(fact));
  assert.deepEqual(ruling.silent, ['B']);
});

test('a side whose searches all failed does not lose for it', async () => {
  let searches = 0;
  const onlyTheFirstWorks = async () => {
    searches++;
    if (searches > 1) throw Error('Down.');
    return [PAGE];
  };

  const { outcome, reason, models } = await holdCase({
    A: SIDE_WITH_ONE_POINT,
    B: [[search], 'Done.', 'Done.'],
    search: onlyTheFirstWorks,
  });

  assert.equal(outcome, 'failed');
  assert.equal(models.judge.requests.length, 0);
  assert.match(reason, /"Keep" could not search/);
});

test('a side that used up its budget before it had evidence does not lose for it', async () => {
  const costly = async () => toolReply([search], { usedTokens: LIMITS.tokens });

  const { outcome, reason } = await holdCase({ A: SIDE_WITH_ONE_POINT, B: costly });

  assert.equal(outcome, 'failed');
  assert.match(reason, /"Keep" reached its limit/);
});

test('a side that was cut short after bringing evidence is named to the judge and in the ruling', async () => {
  let requests = 0;
  const B = async () => {
    requests++;
    const isFirst = requests === 1;
    return toolReply([isFirst ? search : point()], {
      id: `call-${requests}`,
      usedTokens: isFirst ? 0 : LIMITS.tokens,
    });
  };

  const { ruling, models } = await holdCase({ A: SIDE_WITH_ONE_POINT, B });

  assert.deepEqual(ruling.cut, ['B']);
  assert.match(everythingSent(models.judge), /had to stop early.*B/);
});

test('stopping ends the case without asking the judge', async () => {
  const stop = new AbortController();

  const { outcome, models } = await holdCase({
    signal: stop.signal,
    askPerson: async () => {
      stop.abort();
      return '';
    },
  });

  assert.equal(outcome, 'stopped');
  assert.equal(models.judge.requests.length, 0);
});

test('the made-up case plays to a ruling, and shows one invented quote being thrown out', async () => {
  const feed = createFeed();

  const { outcome } = await runCase({
    ...example,
    models: example.models(),
    feed,
    askPerson: async () => example.fact,
  });

  const count = matches => feed.events.filter(matches).length;
  assert.equal(outcome, 'ruled');
  assert.equal(
    count(event => event.type === 'thrown out'),
    1,
  );
  assert.equal(
    count(event => event.type === 'accepted'),
    5,
  );
  assert.equal(
    count(event => event.status === 'failed'),
    0,
  );
});
