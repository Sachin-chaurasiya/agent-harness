// The page of the support desk: a chat with an AI, and the four checks that decide about the money.
//
// Start here. The app (server.mjs) does everything. This page only shows it: it follows one stream of
// events, and that is why a reload brings back the whole chat.
//
//   start.js   the first screen, and writing as Ada
//   lamps.js   the four checks
//   chat.js    the messages, and what the AI can still see of them
//   staff.js   the colleague's side: requests, receipts and handed-over chats
//
// Shared by all of them:
//   state.js   what the page knows right now
//   api.js     asks the app to do something
//   page.js    small tools for building the page and for taking time

import {
  addMessage,
  addStep,
  rememberPaid,
  rememberTool,
  resetChat,
  setWorking,
  showContext,
} from './chat.js';
import { endRequest, resetLamps, showCheck, startRequest } from './lamps.js';
import { announce, find } from './page.js';
import { resetStaff, showReceipt, showStaff } from './staff.js';
import { listenToPerson, showCanChat, showDesk, showStart } from './start.js';
import { state } from './state.js';

listenToPerson();
followApp();

function followApp() {
  const source = new EventSource('/api/events');
  source.onmessage = ({ data }) => addToQueue(JSON.parse(data));
  // The app first sends everything that already happened, and then this event.
  source.addEventListener('live', ({ data }) => addToQueue({ type: 'live', ...JSON.parse(data) }));

  // The browser reconnects by itself. The app then sends what this page has missed.
  source.onopen = () => {
    find('#offline').hidden = true;
  };
  source.onerror = () => {
    find('#offline').hidden = false;
  };
}

// The checks take no time at all, and people could not follow. So events wait here, and each one is
// shown before the next one begins.
const queue = [];
let isPlaying = false;

function addToQueue(event) {
  // Another chat has begun. Whatever was still to be shown belongs to the old one.
  if (event.type === 'opened') queue.length = 0;
  queue.push(event);
  playQueue();
}

async function playQueue() {
  if (isPlaying) return;
  isPlaying = true;
  while (queue.length > 0) {
    const event = queue.shift();
    await SHOW[event.type]?.(event);
  }
  isPlaying = false;
}

// One function for each type of event.
const SHOW = {
  opened: openChat,
  live({ hasChat, canChat }) {
    state.live = true;
    showCanChat(canChat);
    if (!hasChat) showStart();
  },

  customer({ text }) {
    // The lamps still show the last request, which may have nothing to do with this message.
    resetLamps();
    setWorking(true);
    return addMessage('customer', text);
  },
  context: showContext,
  tool: showTool,
  check: showCheck,
  staff: showStaff,
  receipt(refund) {
    showReceipt(refund);
    rememberPaid(refund);
  },
  problem: ({ reason }) => addStep(reason),
  agent({ text }) {
    setWorking(false);
    announce(`The agent writes: ${text}`);
    return addMessage('agent', text);
  },
  shop: ({ text }) => addMessage('shop', text),
  'example over': () =>
    addStep('That was the made-up chat. “Start again” takes you back to the start.'),
};

function openChat({ isExample, orders, hidden }) {
  state.isExample = isExample;
  const items = orders.flatMap(order => order.items);
  state.items = new Map(items.map(({ item, name, price }) => [item, { name, price }]));

  resetLamps();
  resetChat();
  resetStaff({ hidden });
  showDesk({ isExample, orders });
}

// What the AI does without the lamps. For the other tools they tell the story.
const STEPS = {
  list_orders: () => 'It looks at the list of orders.',
  read_page: ({ page }) => `It opens the page “${page}”.`,
  note: () => 'It writes a note for itself.',
  hand_over: () => 'It hands the chat over to a colleague.',
};

async function showTool(event) {
  const { name, input, status } = event;
  if (status === 'started') {
    if (STEPS[name]) addStep(STEPS[name](input));
    return startRequest(event);
  }
  if (status === 'done') rememberTool(event);
  await endRequest(event);
}
