// The checks around every tool call. This is where the shop's rules are really kept.
//
// The order counts, in both lists. Before a tool runs:
//   1. onlyKnownTools   a tool nobody thought about is refused
//   2. onlyOwnOrders    the order must belong to the customer who is signed in
//   3. onlyByTheRules   the refund must be allowed at all
//   4. askStaff         a large refund goes to a colleague instead (decisions.mjs)
//
// After it ran:
//   1. hidePrivate      takes out what customers must never see
//   2. shortenTracking  takes out what nobody needs
//   3. saveOrder        keeps the order for the next message, already cleaned by the two above
//
// None of them looks at the conversation. So it makes no difference how convincing a customer is.

import { withHooks } from '../../concepts/11-hooks/hooks.mjs';
import { needsStaff, whyNoRefund } from './rules.mjs';
import { describeOrder, shorten } from './tools.mjs';

const PRIVATE_FIELDS = ['card', 'staffNote', 'customer'];
const LATEST_SCANS = 3;

/**
 * @param {object} tools From createTools.
 * @param {object} options
 * @param {object} options.shop
 * @param {object} options.staff
 * @param {string} options.customer Who is signed in.
 * @param {Function} options.saveFact Keeps a fact for the rest of the conversation: (name, value).
 * @param {Function} [options.onCheck] Hears how each check before a tool turned out, so that the web
 *   page can show it: { check, passed }.
 * @param {Function} [options.onBroken] Gets the error of a hook that broke.
 */
export function withShopHooks(
  tools,
  { shop, staff, customer, saveFact, onCheck = () => {}, onBroken },
) {
  const reported = (check, hook) => async call => {
    const refusal = await hook(call);
    onCheck({ check, passed: refusal === undefined });
    return refusal;
  };

  return withHooks(tools, {
    before: [
      reported('known', onlyKnownTools(tools)),
      reported('own', onlyOwnOrders(tools, shop, customer)),
      reported('rules', onlyByTheRules(shop)),
      reported('small', askStaff(shop, staff, customer)),
    ],
    after: [hidePrivate(shop), shortenTracking, saveOrder(saveFact)],
    onBroken,
  });
}

// ---- Before

// Someone will add a tool one day and forget to think about its checks. Then it should not work.
const onlyKnownTools =
  tools =>
  ({ name }) => {
    const saysWhatItIsAbout = typeof tools[name].isAboutOrder === 'boolean';
    if (!saysWhatItIsAbout) return 'This tool is not ready to be used.';
  };

const onlyOwnOrders =
  (tools, shop, customer) =>
  ({ name, input }) => {
    if (!tools[name].isAboutOrder) return;
    // The same answer for an order that doesn't exist and for someone else's. Otherwise a customer
    // could find out which order numbers are real.
    const isOwn = shop.order(input.order)?.customer === customer;
    if (!isOwn) return 'This customer has no order with that number.';
  };

const onlyByTheRules =
  shop =>
  ({ name, input }) => {
    if (name !== 'refund') return;
    return whyNoRefund(shop.order(input.order), input.item, shop.today);
  };

// Doesn't wait for the answer. That can take a day, and the customer may have other questions.
const askStaff =
  (shop, staff, customer) =>
  ({ name, input }) => {
    if (name !== 'refund') return;
    if (staff.isWaiting(input.item)) {
      return 'A colleague is already looking at this refund. Nothing has been paid yet.';
    }
    if (staff.isDeclined(input.item)) {
      return 'A colleague has already said no to this refund. If the customer disagrees, hand the conversation over.';
    }

    const item = shop.order(input.order).items.find(({ id }) => id === input.item);
    if (!needsStaff(item.price, shop.refundsOf(customer), shop.today)) return;

    staff.requestRefund({
      customer,
      order: input.order,
      item: item.id,
      name: item.name,
      price: item.price,
      reason: shorten(input.reason),
    });
    return 'Not paid yet. This refund needs a colleague, who has been asked. Tell the customer that they will hear from us within one working day.';
  };

// ---- After

const hidePrivate =
  shop =>
  ({ input, result, error }) => {
    if (error !== undefined) return { error: hidePrivateTexts(error, shop.order(input.order)) };
    return { result: withoutPrivateFields(result) };
  };

// Goes through everything, however deep it is. A field hidden only at the top would come back the day
// someone puts an order inside something else.
function withoutPrivateFields(value) {
  if (Array.isArray(value)) return value.map(withoutPrivateFields);
  if (typeof value !== 'object' || value === null) return value;

  const visible = Object.entries(value).filter(([name]) => !PRIVATE_FIELDS.includes(name));
  return Object.fromEntries(visible.map(([name, inner]) => [name, withoutPrivateFields(inner)]));
}

// An error is plain text without fields. The bank, for example, may repeat the card number in it.
function hidePrivateTexts(message, order) {
  let visible = message;
  for (const text of [order?.card, order?.staffNote]) {
    if (text) visible = visible.replaceAll(text, '[hidden]');
  }
  return visible;
}

function shortenTracking({ result }) {
  const tracking = result?.order?.tracking;
  if (!tracking) return;
  const latest = tracking.slice(-LATEST_SCANS);
  return { result: { ...result, order: { ...result.order, tracking: latest } } };
}

// Reading and refunding both return the order as it is now. So after a refund the saved order says
// "refunded" too.
const saveOrder =
  saveFact =>
  ({ result }) => {
    if (result?.order) saveFact(`order ${result.order.id}`, result.order);
  };

// For a refund that no tool made, because a colleague said yes. Without this, the model would read in
// one place that it was paid, and in the saved order that it wasn't.
export function saveOrderAgain(shop, orderId, saveFact) {
  const result = withoutPrivateFields({ order: describeOrder(shop.order(orderId)) });
  const shortened = shortenTracking({ result }) ?? { result };
  saveOrder(saveFact)(shortened);
}
