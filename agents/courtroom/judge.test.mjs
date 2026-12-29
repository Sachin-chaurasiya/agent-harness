// What the judge promises: it sees only accepted evidence, and a ruling has to hold in both orders.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scripted } from '../../concepts/model.mjs';
import {
  everythingSent,
  holdCase,
  INVENTED_QUOTE,
  point,
  REAL_QUOTE,
  rule,
  search,
  SIDE_WITH_ONE_POINT,
  sideReadFirst,
  SILENT_SIDE,
  toolReply,
} from './court-for-tests.mjs';
import { LIMITS } from './limits.mjs';

const BOTH_SIDES_WITH_A_POINT = {
  A: SIDE_WITH_ONE_POINT,
  B: [
    [search],
    [point('We tried it. Our releases became slower for a whole year')],
    'Done.',
    'Done.',
  ],
};

test('the judge gets no search and never sees what was thrown out', async () => {
  const { models } = await holdCase({
    A: [[search], [point(INVENTED_QUOTE), point()], 'Done.', 'Done.'],
  });

  const toolNames = models.judge.requests[0].tools.map(tool => tool.name);
  assert.deepEqual(toolNames, ['rule']);
  assert.ok(everythingSent(models.judge).includes(REAL_QUOTE));
  assert.ok(!everythingSent(models.judge).includes(INVENTED_QUOTE));
});

test('a ruling that names missing evidence is refused, and twice ends the case', async () => {
  const A = SIDE_WITH_ONE_POINT;

  const betterSecondTry = await holdCase({ A, judge: [[rule('A', 'A9')], [rule('A', 'A1')]] });
  assert.equal(betterSecondTry.outcome, 'ruled');

  const wrongTwice = await holdCase({ A, judge: [[rule('A', 'A9')], [rule('B', 'A1')]] });
  assert.equal(wrongTwice.outcome, 'no ruling');
});

test('the judge reads the evidence once in each order', async () => {
  const { ruling, models } = await holdCase({
    ...BOTH_SIDES_WITH_A_POINT,
    judge: [[rule('A', 'A1')]],
  });

  assert.equal(ruling.winner, 'A');
  assert.equal(ruling.readings, undefined);
  assert.deepEqual(models.judge.requests.map(sideReadFirst).sort(), ['A', 'B']);
});

test('two different rulings make it unclear', async () => {
  const readAFirst = [[rule('A', 'A1')]];

  const againstEachOther = await holdCase({
    ...BOTH_SIDES_WITH_A_POINT,
    judge: { A: readAFirst, B: [[rule('B', 'B1')]] },
  });
  assert.equal(againstEachOther.outcome, 'ruled');
  assert.equal(againstEachOther.ruling.winner, 'unclear');
  assert.equal(againstEachOther.ruling.would_change_it, undefined);
  assert.deepEqual(winnersByReading(againstEachOther.ruling), { A: 'A', B: 'B' });

  const oneIsUnsure = await holdCase({
    ...BOTH_SIDES_WITH_A_POINT,
    judge: { A: readAFirst, B: [[rule('unclear')]] },
  });
  assert.equal(oneIsUnsure.outcome, 'ruled');
  assert.equal(oneIsUnsure.ruling.winner, 'unclear');
  assert.equal(oneIsUnsure.ruling.would_change_it, '-');
  assert.deepEqual(winnersByReading(oneIsUnsure.ruling), { A: 'A', B: 'unclear' });
});

test('one valid reading is not enough for a ruling', async () => {
  const { outcome } = await holdCase({
    ...BOTH_SIDES_WITH_A_POINT,
    judge: { A: [[rule('A', 'A1')]], B: [[rule('A', 'A9')], [rule('A', 'A9')]] },
  });

  assert.equal(outcome, 'no ruling');
});

test('a judge who only talks is reminded once, then there is no ruling', async () => {
  const A = SIDE_WITH_ONE_POINT;

  const rulesWhenReminded = await holdCase({ A, judge: ['Side A, I think.', [rule('A', 'A1')]] });
  assert.equal(rulesWhenReminded.outcome, 'ruled');

  const onlyTalks = await holdCase({ A, judge: ['Side A, I think.', 'As I said.'] });
  assert.equal(onlyTalks.outcome, 'no ruling');
});

const winnersByReading = ({ readings }) =>
  Object.fromEntries(readings.map(({ first, winner }) => [first, winner]));

test('a judge that spends its budget is not asked again', async () => {
  let requests = 0;
  const judge = async () => {
    requests++;
    return toolReply([['think', {}]], { usedTokens: LIMITS.tokens });
  };
  const models = { A: scripted(SIDE_WITH_ONE_POINT), B: scripted(SILENT_SIDE), judge };

  const { outcome } = await holdCase({ models });

  assert.equal(outcome, 'no ruling');
  // Once for each of the two readings, which start at the same moment.
  assert.equal(requests, 2);
});
