// What the agent can do. The tools only act. Whether they may is decided before, in hooks.mjs.
//
// Every tool says whether it is about one order. The hooks need that to check whose order it is, and
// they refuse a tool that doesn't say.

import { dollars } from './money-and-dates.mjs';
import { PAGES } from './pages.mjs';

// Reasons and notes are one sentence.
const MAX_TEXT_CHARACTERS = 300;
// A colleague knows only what is in the summary. With real customers it was often over 300 characters,
// and what was cut off was gone.
const MAX_SUMMARY_CHARACTERS = 1500;

const input = properties => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
});
const text = description => ({ type: 'string', description });

/**
 * @param {object} options
 * @param {object} options.shop
 * @param {object} options.staff
 * @param {string} options.customer Who is signed in. The model can't choose this.
 * @param {Function} options.saveNote Keeps a note for the rest of the conversation.
 */
export function createTools({ shop, staff, customer, saveNote }) {
  return {
    list_orders: {
      description: 'List the orders of this customer.',
      isAboutOrder: false,
      input: input({}),
      run: () =>
        shop.ordersOf(customer).map(({ id, status, items }) => ({
          order: id,
          status,
          items: items.map(({ name }) => name),
        })),
    },

    read_order: {
      description:
        'Look up one order: its status, when it was delivered, and its items with prices.',
      isAboutOrder: true,
      input: input({ order: text('The number of the order, such as 1001.') }),
      run: ({ order }) => ({ order: describeOrder(shop.order(order)) }),
    },

    read_page: {
      description: `Read one page of the shop's rules: ${Object.keys(PAGES).join(', ')}.`,
      isAboutOrder: false,
      input: input({ page: text('The title of the page.') }),
      run: ({ page }) => {
        if (!Object.hasOwn(PAGES, page)) throw Error('There is no such page.');
        return PAGES[page];
      },
    },

    refund: {
      // There is no amount to fill in. The price comes from the order, so nobody can talk the model
      // into another one.
      description:
        'Pay back the full price of one item. Some refunds have to wait for a colleague. The answer tells you which.',
      isAboutOrder: true,
      input: input({
        order: text('The number of the order.'),
        item: text('The id of the item, such as 1001-1.'),
        reason: text('Why, in a few words.'),
      }),
      run: ({ order, item, reason }) => {
        const refund = shop.refund(order, item, shorten(reason));
        return { refunded: dollars(refund.price), order: describeOrder(shop.order(order)) };
      },
    },

    note: {
      description:
        'Write down something the customer said that may matter later, such as a wish or a problem. You will not see older messages again, so do it right away. Only you see these notes. Colleagues do not.',
      isAboutOrder: false,
      input: input({ text: text('One short sentence.') }),
      run: note => {
        saveNote(shorten(note.text));
        return 'Noted.';
      },
    },

    hand_over: {
      description:
        'Hand this conversation to a colleague, when you cannot solve it or the customer asks for a person. The summary is all the colleague gets to see. If the customer adds something later, hand it over again.',
      isAboutOrder: false,
      input: input({ summary: text('What the customer needs and what has been tried.') }),
      run: ({ summary }) => {
        staff.handOver(shorten(summary, MAX_SUMMARY_CHARACTERS));
        return 'A colleague will write to the customer within one working day.';
      },
    },
  };
}

// The whole record, as a shop system would return it. Only the prices are made readable.
export const describeOrder = order => ({
  ...order,
  items: order.items.map(item => ({ ...item, price: dollars(item.price) })),
});

// The model writes these texts, and colleagues have to read them.
export const shorten = (value, maxCharacters = MAX_TEXT_CHARACTERS) =>
  String(value).slice(0, maxCharacters);
