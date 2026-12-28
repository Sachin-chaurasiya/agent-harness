// What the tools give the model, apart from the checks around them.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REFUND_DAYS } from './rules.mjs';
import { createShop } from './shop.mjs';
import { createStaffList } from './staff.mjs';
import { createTools } from './tools.mjs';

function setUp() {
  const shop = createShop({ today: '2026-12-28' });
  const staff = createStaffList();
  const notes = [];
  const saveNote = note => notes.push(note);
  return { staff, notes, tools: createTools({ shop, staff, customer: 'ada', saveNote }) };
}

test('the list has only the orders of the customer who is signed in', () => {
  const { tools } = setUp();

  const orders = tools.list_orders.run({}).map(({ order }) => order);

  assert.deepEqual(orders, ['1001', '1002', '1003', '1004']);
});

test('the refunds page promises exactly what the rules allow', () => {
  const { tools } = setUp();

  const page = tools.read_page.run({ page: 'refunds' });

  assert.match(page, new RegExp(`for ${REFUND_DAYS} days after delivery`));
  // The refund tool pays at once. When the page left this open, the agent made customers wait.
  assert.match(page, /We pay first/);
});

test('a page that does not exist is refused, also when its name means something in JavaScript', () => {
  const { tools } = setUp();

  for (const page of ['prices', 'toString']) {
    assert.throws(() => tools.read_page.run({ page }), /no such page/);
  }
});

test('notes and summaries reach the right place, and are kept short', () => {
  const { staff, notes, tools } = setUp();
  const longText = 'x'.repeat(5000);

  tools.note.run({ text: longText });
  tools.hand_over.run({ summary: longText });

  assert.equal(notes[0].length, 300);
  assert.equal(staff.handovers[0].summary.length, 1500);
});
