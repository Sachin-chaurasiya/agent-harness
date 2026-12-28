// A colleague says yes or no to a refund that was waiting.
//
// No AI takes part. The code pays, and the code tells the customer, in words that are always the
// same. A model could soften a no until it sounds like a yes.

import { dollars } from './money-and-dates.mjs';
import { whyNoRefund } from './rules.mjs';

/**
 * @param {object} shop
 * @param {object} staff
 * @param {string} itemId
 * @param {object} decision
 * @param {boolean} decision.isApproved
 * @param {string} [decision.reason] For a no. The customer gets to read it.
 * @returns {string} What the customer is told.
 */
export function decideRefund(shop, staff, itemId, { isApproved, reason = '' }) {
  const request = staff.openRequest(itemId);

  if (!isApproved) {
    request.status = 'declined';
    request.answer = reason;
    return `A colleague has looked at your refund for the ${nameOf(request)}. We cannot pay it back. ${reason}`.trim();
  }

  // The rules once more. Days may have passed since the request, and things may have changed.
  const problem = whyNoRefund(shop.order(request.order), itemId, shop.today);
  if (problem) {
    request.status = 'not possible';
    request.answer = problem;
    return `We could not refund your ${nameOf(request)}. ${problem}`;
  }

  // If the bank refuses, this line throws, and the request stays open for another try.
  shop.refund(request.order, itemId, request.reason);
  request.status = 'paid';
  return `Good news: a colleague has approved your refund. ${dollars(request.price)} for the ${nameOf(request)} is on its way.`;
}

const nameOf = request => `${request.name.toLowerCase()} (order ${request.order})`;
