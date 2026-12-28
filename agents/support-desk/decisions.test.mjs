// What a colleague's decision promises: a yes pays exactly once, and only if the rules still allow it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideRefund } from './decisions.mjs';
import { createShop } from './shop.mjs';
import { createStaffList } from './staff.mjs';

// Ada's floor lamp is waiting for a colleague.
function setUp({ bank = () => {} } = {}) {
  const paid = [];
  const pay = ({ amount }) => {
    bank();
    paid.push(amount);
  };
  const shop = createShop({ today: '2026-12-28', pay });
  const staff = createStaffList();
  staff.requestRefund({
    customer: 'ada',
    order: '1002',
    item: '1002-1',
    name: 'Floor lamp',
    price: 85_00,
    reason: 'Too tall',
  });
  return { paid, shop, staff };
}

const YES = { isApproved: true };

test('a yes pays once, and closes the request', () => {
  const { paid, shop, staff } = setUp();

  const message = decideRefund(shop, staff, '1002-1', YES);

  assert.match(message, /approved your refund\. \$85\.00 for the floor lamp/);
  assert.throws(() => decideRefund(shop, staff, '1002-1', YES), /no longer open/);
  assert.deepEqual(paid, [85_00]);
});

test('a no pays nothing, and gives the customer the reason', () => {
  const { paid, shop, staff } = setUp();

  const message = decideRefund(shop, staff, '1002-1', { isApproved: false, reason: 'It is used.' });

  assert.match(message, /cannot pay it back\. It is used\.$/);
  assert.equal(staff.isWaiting('1002-1'), false);
  assert.deepEqual(paid, []);
});

test('a yes pays nothing if the item has been refunded in the meantime', () => {
  const { paid, shop, staff } = setUp();
  shop.refund('1002', '1002-1', 'Paid at the counter');

  const message = decideRefund(shop, staff, '1002-1', YES);

  assert.match(message, /could not refund.*already been refunded/);
  assert.deepEqual(paid, [85_00]);
  assert.equal(staff.isWaiting('1002-1'), false);
});

test('when the bank refuses, the request stays open for another try', () => {
  let isDown = true;
  const bank = () => {
    if (isDown) throw Error('The bank cannot be reached.');
  };
  const { paid, shop, staff } = setUp({ bank });

  assert.throws(() => decideRefund(shop, staff, '1002-1', YES), /cannot be reached/);
  assert.equal(staff.isWaiting('1002-1'), true);

  isDown = false;
  decideRefund(shop, staff, '1002-1', YES);
  assert.deepEqual(paid, [85_00]);
});

test('there is nothing to decide about an item nobody asked for', () => {
  const { paid, shop, staff } = setUp();

  assert.throws(() => decideRefund(shop, staff, '1001-1', YES), /no longer open/);

  assert.deepEqual(paid, []);
});
