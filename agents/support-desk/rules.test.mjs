// The refund rules by themselves: the last day, the exact limit, and what counts toward it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysBefore, dollars } from './money-and-dates.mjs';
import {
  LIMIT_PERIOD_DAYS,
  LIMIT_WITHOUT_STAFF,
  needsStaff,
  REFUND_DAYS,
  whyNoRefund,
} from './rules.mjs';

const TODAY = '2026-12-28';

const orderDelivered = delivered => ({
  id: '1',
  delivered,
  items: [{ id: '1-1', refunded: false }],
});

test('the last day for a refund still counts, and the day after does not', () => {
  const onLastDay = orderDelivered(daysBefore(TODAY, REFUND_DAYS));
  const dayAfter = orderDelivered(daysBefore(TODAY, REFUND_DAYS + 1));

  assert.equal(whyNoRefund(onLastDay, '1-1', TODAY), undefined);
  assert.match(whyNoRefund(dayAfter, '1-1', TODAY), /Refunds are possible for 30 days/);
});

test('exactly the limit goes through, and one cent more needs a colleague', () => {
  assert.equal(needsStaff(LIMIT_WITHOUT_STAFF, [], TODAY), false);
  assert.equal(needsStaff(LIMIT_WITHOUT_STAFF + 1, [], TODAY), true);
});

test('earlier refunds count toward the limit until they are old enough', () => {
  const paid = daysAgo => [{ price: LIMIT_WITHOUT_STAFF, date: daysBefore(TODAY, daysAgo) }];

  assert.equal(needsStaff(1, paid(0), TODAY), true);
  assert.equal(needsStaff(1, paid(LIMIT_PERIOD_DAYS), TODAY), true);
  assert.equal(needsStaff(1, paid(LIMIT_PERIOD_DAYS + 1), TODAY), false);
});

test('days are counted right across months, years and the change to summer time', () => {
  assert.equal(daysBefore('2027-01-05', 10), '2026-12-26');
  assert.equal(daysBefore('2027-04-02', 10), '2027-03-23');
});

test('amounts are shown in dollars and cents', () => {
  assert.equal(dollars(40_00), '$40.00');
  assert.equal(dollars(5), '$0.05');
});
