// One conversation between a customer and the support agent. Start reading at answerCustomer.
//
//   the customer writes  ->  build the context  ->  the agent works  ->  receipts and an answer
//
// Who does what:
//   context.mjs    what the model sees for each message
//   tools.mjs      what it can do
//   hooks.mjs      what it may do, checked around every tool call
//   rules.mjs      the rules for refunds that the hooks ask about
//   decisions.mjs  a colleague's yes or no
//   shop.mjs       the made-up shop, and staff.mjs what waits for a colleague

import { runAgent } from '../../concepts/01-agent-loop/agent.mjs';
import { withBudget } from '../../concepts/06-limits/limits.mjs';
import { withFeed } from '../../concepts/08-showing-work/feed.mjs';
import { createNotes } from '../../concepts/12-long-conversations/notes.mjs';
import { buildTask } from './context.mjs';
import { decideRefund } from './decisions.mjs';
import { saveOrderAgain, withShopHooks } from './hooks.mjs';
import { INSTRUCTIONS } from './prompts.mjs';
import { createTools } from './tools.mjs';

export const LIMITS = {
  // How often the agent may go around the loop for one message.
  steps: 10,
  // What it may read and write in the whole conversation. This caps the bill.
  tokens: 200_000,
  // How much of the latest messages it sees. Older ones live on only as facts. It has to be more than
  // the longest message, or that one would be gone as soon as it is answered.
  recentCharacters: 5000,
  // Every note is sent along with every message, so there can't be too many.
  notes: 10,
  // Longer than any honest question, and short enough to read.
  messageCharacters: 2000,
};

/**
 * @param {object} options
 * @param {Function} options.model
 * @param {object} options.shop From createShop.
 * @param {object} options.staff From createStaffList.
 * @param {string} options.customer The id of who is signed in.
 * @param {object} options.feed Receives everything that happens, for the screen.
 */
export function createConversation({ model, shop, staff, customer, feed }) {
  const notes = createNotes({ maxRecentCharacters: LIMITS.recentCharacters });
  const conversation = {
    model: withBudget(model, LIMITS.tokens),
    tools: createSafeTools({ shop, staff, customer, notes, feed }),
    shop,
    staff,
    customer,
    notes,
    feed,
  };

  const oneAtATime = createQueue();
  return {
    receive: message => oneAtATime(() => answerCustomer(conversation, message)),
    decide: (itemId, decision) => oneAtATime(() => tellDecision(conversation, itemId, decision)),
  };
}

async function answerCustomer(conversation, message) {
  const { shop, staff, customer, notes, feed } = conversation;
  checkMessage(message);
  feed.add({ type: 'customer', text: message });

  const task = buildTask({ shop, staff, customer, notes, message });
  feed.add({ type: 'context', text: task });

  const paidBefore = shop.refundsOf(customer).length;
  const answer = await askAgent(conversation, task);

  showReceipts(conversation, paidBefore);

  notes.addExchange(message, answer);
  feed.add({ type: 'agent', text: answer });
}

function checkMessage(message) {
  if (typeof message !== 'string' || message.trim() === '') throw Error('Write a message first.');
  if (message.length > LIMITS.messageCharacters) {
    throw Error(`Please keep a message under ${LIMITS.messageCharacters} characters.`);
  }
}

// Always returns something to say. A customer must never be left without an answer.
async function askAgent({ model, tools, staff, feed }, task) {
  let result;
  try {
    result = await runAgent({
      model,
      system: INSTRUCTIONS,
      task,
      tools,
      maxSteps: LIMITS.steps,
    });
  } catch (error) {
    // For example, the internet is down. The next try may work, so nobody else is bothered yet.
    feed.add({ type: 'problem', reason: error.message });
    return 'Something went wrong on our side. Please send your message again.';
  }

  if (result.finished && result.answer.trim() !== '') return result.answer;

  // Cut off by a limit. The same would most likely happen again, so a person takes over.
  feed.add({ type: 'problem', reason: `The agent did not finish (${result.reason}).` });
  staff.handOver('The agent could not finish this conversation. Please read it and take over.');
  return 'I could not finish this, so I have asked a colleague to take over. They will write to you within one working day.';
}

// Receipts come from the shop's records. What the model says it did is not proof of anything.
function showReceipts({ shop, customer, feed }, paidBefore) {
  const newRefunds = shop.refundsOf(customer).slice(paidBefore);
  for (const refund of newRefunds) feed.add({ type: 'receipt', ...refund });
}

function tellDecision(conversation, itemId, decision) {
  const { shop, staff, customer, notes, feed } = conversation;
  const paidBefore = shop.refundsOf(customer).length;
  const { order } = staff.openRequest(itemId);
  const text = decideRefund(shop, staff, itemId, decision);
  saveOrderAgain(shop, order, notes.saveFact);
  showReceipts(conversation, paidBefore);
  // The model doesn't need this message. It finds the outcome in the case, the next time it is asked.
  feed.add({ type: 'shop', text });
}

function createSafeTools({ shop, staff, customer, notes, feed }) {
  let noteCount = 0;
  const saveNote = text => {
    if (noteCount >= LIMITS.notes) throw Error('There is no room for more notes.');
    noteCount++;
    notes.saveFact(`note ${noteCount}`, text);
  };

  const tools = createTools({ shop, staff, customer, saveNote });
  const checkedTools = withShopHooks(tools, {
    shop,
    staff,
    customer,
    saveFact: notes.saveFact,
    onCheck: event => feed.add({ type: 'check', ...event }),
  });

  // Outside the hooks, so that the screen also shows what was refused, and why.
  const toolFeed = {
    events: feed.events,
    add: event => feed.add({ type: 'tool', ...event }),
  };
  return withFeed(checkedTools, toolFeed);
}

// Does one thing after the other. Otherwise the agent and a colleague could work on the same refund
// at the same moment, or a second message could overtake the answer to the first.
function createQueue() {
  let last = Promise.resolve();
  return work => {
    const current = last.then(work);
    // The next one only waits for this one. It should not fail because this one did.
    last = current.catch(() => {});
    return current;
  };
}
