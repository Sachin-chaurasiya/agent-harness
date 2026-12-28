// What the model gets to see for each new message. Nothing else reaches it.
//
//   1. the case so far   read fresh from the shop's records every time, never from memory
//   2. saved facts       orders it has looked up, and notes about the customer
//   3. latest messages   as many as fit
//   4. the new message
//
// Parts 2 to 4 come from lesson 12. Part 1 is new: money is too important for a saved copy, which may
// be out of date.

import { dollars } from './money-and-dates.mjs';

export function buildTask({ shop, staff, customer, notes, message }) {
  return `${describeCase(shop, staff, customer)}\n\n${notes.taskFor(message)}`;
}

function describeCase(shop, staff, customer) {
  const requestsWith = status => staff.requests.filter(request => request.status === status);

  const parts = [
    `Today is ${shop.today}. You are talking to ${shop.customer(customer).name}.`,
    describeList('Refunds already paid', shop.refundsOf(customer)),
    describeList('Refunds that wait for a colleague, not paid', requestsWith('waiting')),
    describeList('Refunds that a colleague declined', requestsWith('declined')),
    describeList('Refunds that turned out not to be possible', requestsWith('not possible')),
    describeHandovers(staff.handovers),
  ];
  return parts.filter(part => part !== '').join('\n\n');
}

function describeList(title, refunds) {
  if (refunds.length === 0) return '';
  const lines = refunds.map(({ name, item, price, answer }) => {
    const why = answer ? ` Reason: ${JSON.stringify(answer)}` : '';
    return `- ${name} (${item}), ${dollars(price)}.${why}`;
  });
  return `${title}:\n${lines.join('\n')}`;
}

function describeHandovers(handovers) {
  const latest = handovers.at(-1);
  if (!latest) return '';
  // Only the latest, because each one repeats the ones before. As JSON, so that it stays on one line
  // and can't pass for a heading of ours.
  return `Handed over to a colleague, who will write within one working day:\n- ${JSON.stringify(latest.summary)}`;
}
