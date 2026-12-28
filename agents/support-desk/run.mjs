// The support desk in the terminal.
//
//   npm run terminal   you are the customer, and with a slash you become the colleague
//   npm run example    a made-up conversation, which needs no key
//
// The conversation itself is in conversation.mjs, and narrator.mjs shows what happens in it.

import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { claude } from '../../concepts/model.mjs';
import { createConversation } from './conversation.mjs';
import { createExampleModel, STEPS } from './example.mjs';
import { dollars } from './money-and-dates.mjs';
import { clean, say, tell } from './narrator.mjs';
import { createShop } from './shop.mjs';
import { createStaffList } from './staff.mjs';

const CUSTOMER = 'ada';

const HELP = `You are Ada, a customer with the orders 1001 to 1004. Write as you would to a shop.
  /staff            see what waits for a colleague
  /yes 1002-1       approve a refund
  /no 1002-1 why    decline it, with a reason the customer will read
  /context          see everything the AI was given for the last message
  /quit             leave`;

const { values: given } = parseArgs({ options: { example: { type: 'boolean' } } });
// Importing concepts/model.mjs has already read the .env file.
const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);

if (given.example || !hasKey) await playExample();
else await chat();

async function playExample() {
  say(
    'A made-up conversation. The replies are prepared. The checks and receipts are real.',
    'yellow',
  );
  if (!given.example) {
    say('To chat yourself, add ANTHROPIC_API_KEY to the .env file in the main folder.', 'yellow');
  }

  const { conversation, staff } = openShop(createExampleModel(), tell);
  for (const step of STEPS) {
    if (step.customer) {
      await conversation.receive(step.customer);
      continue;
    }
    showStaffList(staff);
    say(`\nColleague ${step.decision.isApproved ? 'Yes' : 'No'} to ${step.staff}`, 'bold');
    await conversation.decide(step.staff, step.decision);
  }
  showStaffList(staff);
}

async function chat() {
  say(
    'What you write goes to Anthropic. The shop is made up, so leave out real details.',
    'yellow',
  );
  say(HELP);

  // The person has just typed their own message, so it is not shown again.
  const tellTheRest = event => {
    if (event.type !== 'customer') tell(event);
  };
  const { conversation, staff, feed } = openShop(claude, tellTheRest);
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '\n> ',
  });

  let isOpen = true;
  terminal.on('close', () => {
    isOpen = false;
  });
  terminal.prompt();
  // Ends at /quit, at Ctrl+C, and at the end of a file that is piped in.
  for await (const line of terminal) {
    const text = line.trim();
    if (text === '/quit') break;
    try {
      if (text.startsWith('/')) await runCommand(text, { conversation, staff, feed });
      else if (text !== '') await conversation.receive(text);
    } catch (error) {
      // For example, a message that is too long, or a request that is already closed.
      say(clean(error.message), 'yellow');
    }
    // Lines that were already typed still arrive after it has closed.
    if (isOpen) terminal.prompt();
  }
  terminal.close();
}

function openShop(model, show) {
  const today = new Date().toISOString().slice(0, 10);
  const shop = createShop({ today });
  const staff = createStaffList();
  const feed = createFeed();
  feed.watch(show);
  return {
    staff,
    feed,
    conversation: createConversation({ model, shop, staff, customer: CUSTOMER, feed }),
  };
}

async function runCommand(text, { conversation, staff, feed }) {
  const [command, item, ...words] = text.split(/\s+/);

  if (command === '/staff') return showStaffList(staff);
  if (command === '/context') return showContext(feed);
  if (command === '/yes') return conversation.decide(item, { isApproved: true });
  if (command === '/no') {
    return conversation.decide(item, { isApproved: false, reason: words.join(' ') });
  }
  say(HELP);
}

function showStaffList({ requests, handovers }) {
  const waiting = requests.filter(({ status }) => status === 'waiting');
  say('\nWaiting for a colleague:', 'bold');
  if (waiting.length + handovers.length === 0) say('  nothing');

  for (const { item, name, price, reason } of waiting) {
    say(`  Refund ${item}: ${name}, ${dollars(price)}. Reason: ${clean(reason)}`);
  }
  for (const { summary } of handovers) say(`  Conversation: ${clean(summary)}`);
}

function showContext(feed) {
  const latest = feed.events.findLast(({ type }) => type === 'context');
  if (!latest) return say('Nothing has been sent yet.');
  for (const line of latest.text.split('\n')) say(`  ${clean(line)}`, 'dim');
}
