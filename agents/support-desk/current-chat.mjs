// The one conversation that is open, and the pages that are watching it.
//
// It belongs to the app, not to a page. Reloading the page shows the same conversation again.

import { randomUUID } from 'node:crypto';
import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { createConversation } from './conversation.mjs';
import { createExampleModel, STEPS } from './example.mjs';
import { createShop } from './shop.mjs';
import { createStaffList } from './staff.mjs';

const CUSTOMER = 'ada';

// Some browsers and networks close a connection on which nothing happens.
const HEARTBEAT_MS = 15_000;

/**
 * @param {object} options
 * @param {Function} options.model Answers when a person chats. The example brings its own.
 * @param {boolean} options.canChat False without a key.
 */
export function createCurrentChat({ model, canChat }) {
  let current = null;
  const viewers = new Set();

  function open(chatModel, { isExample }) {
    const feed = createFeed();
    const staff = createStaffList({ onChange: lists => feed.add({ type: 'staff', ...lists }) });
    const shop = createShop({ today: new Date().toISOString().slice(0, 10) });
    const conversation = createConversation({
      model: chatModel,
      shop,
      staff,
      customer: CUSTOMER,
      feed,
    });
    const chat = { key: randomUUID(), feed, conversation, isExample };
    current = chat;

    feed.watch(() => {
      // The answer to a chat that was left can still arrive after the next one has opened.
      if (chat !== current) return;
      const newest = feed.events.length - 1;
      for (const viewer of viewers) viewer.write(asMessage(chat, newest));
    });
    feed.add({ type: 'opened', isExample, ...describeShop(shop) });
    return chat;
  }

  function openedByPerson() {
    if (!current || current.isExample) throw Error('Start a chat first.');
    return current.conversation;
  }

  return {
    startExample() {
      const chat = open(createExampleModel(), { isExample: true });
      // Not awaited. The page receives everything at once, and takes its time to show it.
      playExample(chat);
    },

    startChat() {
      if (!canChat) throw Error('ANTHROPIC_API_KEY is missing from .env in the main folder.');
      open(model, { isExample: false });
    },

    receive: text => openedByPerson().receive(text),
    decide: (item, decision) => openedByPerson().decide(item, decision),

    // Sends a page everything it has missed, and from then on everything that happens.
    watch(request, response) {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });

      if (current) {
        const from = firstMissed(request.headers['last-event-id'], current);
        for (let index = from; index < current.feed.events.length; index++) {
          response.write(asMessage(current, index));
        }
      }
      // Tells the page that what follows is new, so it should be shown step by step.
      const live = JSON.stringify({ hasChat: current !== null, canChat });
      response.write(`event: live\ndata: ${live}\n\n`);

      viewers.add(response);
      const heartbeat = setInterval(() => response.write(': still here\n\n'), HEARTBEAT_MS);
      response.on('close', () => {
        clearInterval(heartbeat);
        viewers.delete(response);
      });
    },
  };
}

async function playExample({ conversation, feed }) {
  for (const step of STEPS) {
    if (step.customer) await conversation.receive(step.customer);
    else await conversation.decide(step.staff, step.decision);
  }
  feed.add({ type: 'example over' });
}

// The orders, so the page can name things and tell you what to ask for, and what it shows as "in the dark". You also play the colleague,
// so you may see what the AI may not.
function describeShop(shop) {
  const orders = shop.ordersOf(CUSTOMER);
  return {
    orders: orders.map(({ id, status, delivered, items }) => ({
      id,
      status,
      delivered,
      items: items.map(({ id: item, name, price }) => ({ item, name, price })),
    })),
    hidden: {
      card: shop.customer(CUSTOMER).card,
      staffNotes: orders.map(({ staffNote }) => staffNote).filter(Boolean),
    },
  };
}

// One event in the format of server-sent events. The browser sends the last id back when it reconnects.
const asMessage = ({ key, feed }, index) =>
  `id: ${key}/${index}\ndata: ${JSON.stringify(feed.events[index])}\n\n`;

function firstMissed(lastEventId, { key }) {
  const [seenKey, seenIndex] = String(lastEventId ?? '').split('/');
  // The page may have watched an earlier chat. Then it has seen nothing of this one.
  return seenKey === key ? Number(seenIndex) + 1 : 0;
}
