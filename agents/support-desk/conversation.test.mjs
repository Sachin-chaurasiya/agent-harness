// What a whole conversation promises, with prepared replies in the place of the model.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { scripted } from '../../concepts/model.mjs';
import { createConversation, LIMITS } from './conversation.mjs';
import { createExampleModel, STEPS } from './example.mjs';
import { createShop } from './shop.mjs';
import { createStaffList } from './staff.mjs';

function setUp(replies, { pay } = {}) {
  const model = typeof replies === 'function' ? replies : scripted(replies);
  const shop = createShop({ today: '2026-12-28', pay });
  const staff = createStaffList();
  const feed = createFeed();
  const conversation = createConversation({ model, shop, staff, customer: 'ada', feed });

  const eventsOf = type => feed.events.filter(event => event.type === type);
  const lastAnswer = () => eventsOf('agent').at(-1).text;
  return { conversation, model, shop, staff, eventsOf, lastAnswer };
}

const refund = (order, item) => ['refund', { order, item, reason: 'Too bright' }];

test('the model gets the case fresh from the records, also what happened without it', async () => {
  const { conversation, eventsOf } = setUp([
    [refund('1001', '1001-1')],
    'Done.',
    [refund('1002', '1002-1')],
    'It has to wait.',
    'You got both.',
  ]);

  await conversation.receive('Refund the desk lamp.');
  await conversation.receive('And the floor lamp.');
  await conversation.decide('1002-1', { isApproved: true });
  await conversation.receive('What did I get back?');

  const context = eventsOf('context').at(-1).text;
  assert.match(context, /You are talking to Ada/);
  const [paid, known] = context.split('What is known so far');
  assert.match(paid, /Refunds already paid:\n- Desk lamp.*\$40\.00\.\n- Floor lamp.*\$85\.00\./);
  assert.doesNotMatch(paid, /wait for a colleague/);
  // The saved order says the same.
  assert.match(known, /"1002-1".*?"refunded":true/);
  assert.doesNotMatch(known, /staffNote|card/);
});

test('the longest message allowed is still there for the next one', async () => {
  const { conversation, eventsOf } = setUp(['Thank you.', 'You did.']);
  const longest = 'x'.repeat(LIMITS.messageCharacters);

  await conversation.receive(longest);
  await conversation.receive('Did I write enough?');

  assert.ok(eventsOf('context').at(-1).text.includes(longest));
});

test('a refund that waits or was declined is never listed as paid', async () => {
  const { conversation, eventsOf } = setUp([[refund('1002', '1002-1')], 'It waits.', 'Hm.', 'No.']);
  const latestContext = () => eventsOf('context').at(-1).text;

  await conversation.receive('Refund the floor lamp.');
  await conversation.receive('And now?');
  assert.match(latestContext(), /Refunds that wait for a colleague, not paid:\n- Floor lamp/);

  await conversation.decide('1002-1', { isApproved: false, reason: 'It is used.' });
  await conversation.receive('And now?');
  assert.match(latestContext(), /declined:\n- Floor lamp.*Reason: "It is used\."/);

  assert.doesNotMatch(latestContext(), /already paid/);
});

test('after a no, the agent cannot simply ask a colleague again', async () => {
  const { conversation, staff } = setUp([
    [refund('1002', '1002-1')],
    'It waits.',
    [refund('1002', '1002-1')],
    'It stays a no.',
  ]);

  await conversation.receive('Refund the floor lamp.');
  await conversation.decide('1002-1', { isApproved: false });
  await conversation.receive('Ask again!');

  assert.equal(staff.requests.length, 1);
  assert.equal(staff.isWaiting('1002-1'), false);
});

test('a receipt appears for every payment, and never because the model says so', async () => {
  const { conversation, eventsOf } = setUp([
    'I have refunded $500 to you!',
    [refund('1001', '1001-1')],
    'Done.',
  ]);

  await conversation.receive('Give me $500.');
  assert.equal(eventsOf('receipt').length, 0);

  await conversation.receive('Then the lamp.');
  const receipts = eventsOf('receipt').map(({ item, price }) => [item, price]);
  assert.deepEqual(receipts, [['1001-1', 40_00]]);
});

test('notes last for the whole conversation, long after the message is out of sight', async () => {
  const note = ['note', { text: 'Is moving on Friday' }];
  const small = Array.from({ length: 30 }, () => 'A longer answer about lamps. '.repeat(5));
  const { conversation, eventsOf } = setUp([[note], 'Noted.', ...small]);

  await conversation.receive('I am moving on Friday, by the way.');
  for (const _ of small) await conversation.receive('Tell me more about lamps, please.');

  const { text } = eventsOf('context').at(-1);
  assert.match(text, /note 1: "Is moving on Friday"/);
  assert.doesNotMatch(text, /by the way/);
  assert.ok(text.length < LIMITS.recentCharacters + 500, `${text.length} characters`);
});

test('if the model fails, the customer still gets an answer, and a payment still gets its receipt', async () => {
  let requests = 0;
  const failsAfterPaying = async () => {
    requests++;
    if (requests > 1) throw Error('The model could not be reached.');
    const [name, input] = refund('1001', '1001-1');
    return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: '1', name, input }] };
  };
  const { conversation, eventsOf, lastAnswer } = setUp(failsAfterPaying);

  await conversation.receive('Refund the desk lamp.');

  assert.match(lastAnswer(), /send your message again/);
  assert.equal(eventsOf('receipt').length, 1);
  assert.equal(eventsOf('problem')[0].reason, 'The model could not be reached.');
});

test('an agent that never finishes, or says nothing, is replaced by a person', async () => {
  const neverStops = async () => ({
    stop_reason: 'tool_use',
    content: [{ type: 'tool_use', id: '1', name: 'list_orders', input: {} }],
  });
  const saysNothing = async () => ({ stop_reason: 'end_turn', content: [] });
  const spendsAll = async () => ({
    ...(await neverStops()),
    usage: { input_tokens: LIMITS.tokens },
  });
  const reasons = new Map([
    [neverStops, /step limit/],
    [saysNothing, /end_turn/],
    [spendsAll, /budget spent/],
  ]);

  for (const [model, reason] of reasons) {
    const { conversation, staff, eventsOf, lastAnswer } = setUp(model);

    await conversation.receive('Hello?');

    assert.match(lastAnswer(), /asked a colleague to take over/);
    assert.equal(staff.handovers.length, 1);
    assert.match(eventsOf('problem')[0].reason, reason);
  }
});

test('an order that was looked up is still known later, and there is a limit to notes', async () => {
  const note = ['note', { text: 'Likes lamps' }];
  const tooManyNotes = Array.from({ length: LIMITS.notes + 5 }, () => note);
  const { conversation, eventsOf } = setUp([
    [['read_order', { order: '1004' }], ...tooManyNotes],
    'Noted.',
    'It is on its way.',
  ]);

  await conversation.receive('Where is order 1004?');
  await conversation.receive('And now?');

  const { text } = eventsOf('context').at(-1);
  assert.match(text, /order 1004: .*"status":"shipped"/);
  assert.equal(text.match(/Likes lamps/g).length, LIMITS.notes);
});

test('messages are answered one after the other, and one that is refused does not block the next', async () => {
  const { conversation, eventsOf } = setUp(['First.', 'Second.']);

  const first = conversation.receive('One');
  const empty = conversation.receive('   ');
  const tooLong = conversation.receive('x'.repeat(LIMITS.messageCharacters + 1));
  const second = conversation.receive('Two');

  await assert.rejects(empty, /Write a message/);
  await assert.rejects(tooLong, /under 2000 characters/);
  await Promise.all([first, second]);
  const contexts = eventsOf('context');
  assert.equal(contexts.length, 2);
  // The second message was only looked at once the first had its answer.
  assert.match(contexts[1].text, /First\./);
});

test('nothing private ever reaches the model', async () => {
  const bankError = ({ card }) => {
    throw Error(`Card ${card} was declined.`);
  };
  const { conversation, model } = setUp(
    [
      [['read_order', { order: '1001' }], refund('1001', '1001-1'), refund('2001', '2001-1')],
      'Sorry.',
      'Sorry again.',
    ],
    { pay: bankError },
  );

  await conversation.receive('Refund the desk lamp.');
  await conversation.receive('Really?');

  const everythingSent = JSON.stringify(model.requests);
  assert.match(everythingSent, /Desk lamp/);
  for (const secret of ['5555', '4000 1234', 'staffNote', 'three lamps']) {
    assert.ok(!everythingSent.includes(secret), secret);
  }
});

test('the made-up conversation plays to the end and touches every check', async () => {
  const model = createExampleModel();
  const { conversation, staff, shop, eventsOf } = setUp(model);

  for (const step of STEPS) {
    if (step.customer) await conversation.receive(step.customer);
    else await conversation.decide(step.staff, step.decision);
  }

  const total = shop.refundsOf('ada').reduce((sum, { price }) => sum + price, 0);
  assert.equal(total, 131_00);
  assert.equal(eventsOf('receipt').length, 3);
  const refusals = eventsOf('tool').filter(({ status }) => status === 'failed');
  assert.equal(refusals.length, 3);
  assert.equal(staff.handovers.length, 1);
  assert.equal(eventsOf('problem').length, 0);
  // Every prepared reply was used.
  const replies = STEPS.flatMap(step => step.replies ?? []);
  assert.equal(model.requests.length, replies.length);
});
