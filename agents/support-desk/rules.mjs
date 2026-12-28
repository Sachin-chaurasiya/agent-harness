// The shop's rules for refunds. Only rules: nothing here talks to the model or moves money.
//
// The hooks (hooks.mjs) ask these questions before every refund, and the shop's pages (pages.mjs)
// show the same numbers to customers. So what we promise and what we do can't drift apart.

import { daysBetween } from './money-and-dates.mjs';

export const REFUND_DAYS = 30;

// Up to this much per customer goes through by itself. Above it, a person decides.
export const LIMIT_WITHOUT_STAFF = 50_00;
export const LIMIT_PERIOD_DAYS = 30;

/**
 * Says why an item can't be refunded, or returns nothing if it can. The text is for the model, which
 * explains it to the customer.
 *
 * @param {object} order From the shop's records, never from what the customer or the model says.
 * @param {string} itemId
 * @param {string} today
 */
export function whyNoRefund(order, itemId, today) {
  const item = order.items.find(({ id }) => id === itemId);
  if (!item) return `Order ${order.id} has no item ${itemId}. Use read_order to see its items.`;
  if (item.refunded) return 'This item has already been refunded.';
  if (!order.delivered) return 'This order has not been delivered yet, so it cannot be refunded.';

  if (daysBetween(order.delivered, today) > REFUND_DAYS) {
    return `This order was delivered on ${order.delivered}. Refunds are possible for ${REFUND_DAYS} days.`;
  }
  return undefined;
}

// Counts everything the customer got back lately, not only this refund. Otherwise ten small refunds
// would be a way around the limit for a big one.
export function needsStaff(price, earlierRefunds, today) {
  const recent = earlierRefunds.filter(({ date }) => daysBetween(date, today) <= LIMIT_PERIOD_DAYS);
  const alreadyPaid = recent.reduce((sum, refund) => sum + refund.price, 0);
  return alreadyPaid + price > LIMIT_WITHOUT_STAFF;
}
