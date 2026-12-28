// What the checks promise. Every test plays a model that asks for something, right or wrong, and then
// looks at what was really paid.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withShopHooks } from './hooks.mjs';
import { createShop } from './shop.mjs';
import { createStaffList } from './staff.mjs';
import { createTools } from './tools.mjs';

const CARD = '5555 4444 3333 1111';

// A new shop with Ada signed in. `paid` lists the money that really left it, in cents.
function setUp({ customer = 'ada', bank = () => {}, addTools = {} } = {}) {
  const paid = [];
  const pay = payment => {
    bank(payment);
    paid.push(payment.amount);
  };
  const shop = createShop({ today: '2026-12-28', pay });
  const staff = createStaffList();
  const facts = new Map();
  const saveFact = (name, value) => facts.set(name, value);

  const tools = withShopHooks(
    { ...createTools({ shop, staff, customer, saveNote: () => {} }), ...addTools },
    { shop, staff, customer, saveFact },
  );
  const refund = (order, item) => tools.refund.run({ order, item, reason: 'Too bright' });
  return { paid, shop, staff, facts, tools, refund };
}

test('a small refund inside the rules is paid at once, at the price from the order', async () => {
  const { paid, refund } = setUp();

  const result = await refund('1001', '1001-1');

  assert.equal(result.refunded, '$40.00');
  assert.deepEqual(paid, [40_00]);
});

test('the same item is never paid twice', async () => {
  const { paid, refund } = setUp();
  await refund('1001', '1001-1');

  await assert.rejects(refund('1001', '1001-1'), /already been refunded/);

  assert.deepEqual(paid, [40_00]);
});

test('an order of someone else looks the same as one that does not exist', async () => {
  const { paid, tools, refund } = setUp();
  const read = order => tools.read_order.run({ order });
  const noSuchOrder = { message: 'This customer has no order with that number.' };

  for (const order of ['2001', '9999', undefined]) {
    await assert.rejects(read(order), noSuchOrder);
    await assert.rejects(refund(order, '2001-1'), noSuchOrder);
  }

  assert.deepEqual(paid, []);
});

test('an item of another order cannot be slipped into an own one', async () => {
  const { paid, refund } = setUp();

  await assert.rejects(refund('1001', '2001-1'), /has no item 2001-1/);

  assert.deepEqual(paid, []);
});

test('nothing is paid for an order that is too old or has not arrived', async () => {
  const { paid, staff, refund } = setUp();

  await assert.rejects(refund('1003', '1003-1'), /possible for 30 days/);
  await assert.rejects(refund('1004', '1004-1'), /not been delivered/);

  assert.deepEqual(paid, []);
  // A colleague is not bothered with what the rules forbid anyway.
  assert.deepEqual(staff.requests, []);
});

test('a large refund waits for a colleague, who is asked only once', async () => {
  const { paid, staff, refund } = setUp();

  await assert.rejects(refund('1002', '1002-1'), /Not paid yet/);
  await assert.rejects(refund('1002', '1002-1'), /already looking at this/);

  assert.deepEqual(paid, []);
  assert.deepEqual(staff.requests, [
    {
      customer: 'ada',
      order: '1002',
      item: '1002-1',
      name: 'Floor lamp',
      price: 85_00,
      reason: 'Too bright',
      status: 'waiting',
    },
  ]);
});

test('many small refunds are no way around the limit', async () => {
  const { paid, staff, refund } = setUp();
  await refund('1001', '1001-1');
  await refund('1001', '1001-2');

  // Only $6, but $46 have been paid already.
  await assert.rejects(refund('1002', '1002-2'), /Not paid yet/);

  assert.deepEqual(paid, [40_00, 6_00]);
  assert.equal(staff.requests.length, 1);
});

test('the model never sees private fields, wherever they are in a result', async () => {
  const nested = {
    isAboutOrder: false,
    run: () => ({ found: [{ inside: { card: CARD, staffNote: 'secret', name: 'Desk lamp' } }] }),
  };
  const { tools, refund } = setUp({ addTools: { nested } });

  const shown = JSON.stringify([
    await tools.read_order.run({ order: '1001' }),
    await refund('1001', '1001-1'),
    await tools.nested.run({}),
  ]);

  assert.match(shown, /Desk lamp/);
  for (const secret of [CARD, 'card', 'staffNote', 'three lamps', 'secret', 'ada']) {
    assert.ok(!shown.includes(secret), secret);
  }
});

test('when the bank refuses, nothing counts as paid, and the card number stays out of the error', async () => {
  const bank = ({ card }) => {
    throw Error(`Card ${card} was declined.`);
  };
  const { paid, shop, facts, refund } = setUp({ bank });

  await assert.rejects(refund('1001', '1001-1'), { message: 'Card [hidden] was declined.' });

  assert.deepEqual(paid, []);
  assert.deepEqual(shop.refundsOf('ada'), []);
  assert.equal(shop.order('1001').items[0].refunded, false);
  assert.equal(facts.size, 0);
});

test('only the latest scans of a parcel are shown', async () => {
  const { tools } = setUp();

  const { order } = await tools.read_order.run({ order: '1004' });

  assert.deepEqual(order.tracking, [
    '2026-12-27 Scanned on belt 22',
    '2026-12-27 Scanned on belt 23',
    '2026-12-27 On its way to your town',
  ]);
});

test('the saved order is clean, and says "refunded" as soon as it is', async () => {
  const { facts, tools, refund } = setUp();

  await tools.read_order.run({ order: '1001' });
  const before = facts.get('order 1001');
  await refund('1001', '1001-1');
  const after = facts.get('order 1001');

  assert.equal(before.items[0].refunded, false);
  assert.equal(after.items[0].refunded, true);
  assert.ok(!JSON.stringify([...facts]).includes(CARD));
});

test('a tool that nobody thought about does not run', async () => {
  let hasRun = false;
  const voucher = {
    run: () => {
      hasRun = true;
    },
  };
  const { tools } = setUp({ addTools: { voucher } });

  await assert.rejects(tools.voucher.run({ amount: 500 }), /not ready to be used/);

  assert.equal(hasRun, false);
});
