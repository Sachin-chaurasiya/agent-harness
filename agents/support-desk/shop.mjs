// A made-up lamp shop: its customers, their orders, and every refund it has paid. All of it lives in
// memory, so a restart brings everything back to the start, and no real money ever moves.
//
// Everything here is what a real shop system would know, including things that customers must never
// see. Keeping those away from the model is the job of the hooks (hooks.mjs).

import { daysBefore } from './money-and-dates.mjs';

const CUSTOMERS = {
  ada: { name: 'Ada', card: '5555 4444 3333 1111' },
  ben: { name: 'Ben', card: '4000 1234 5678 9010' },
};

const DESK_LAMP = { name: 'Desk lamp', price: 40_00 };
const SPARE_BULB = { name: 'Spare bulb', price: 6_00 };
const FLOOR_LAMP = { name: 'Floor lamp', price: 85_00 };
const WALL_LAMP = { name: 'Wall lamp', price: 45_00 };
const PAPER_SHADE = { name: 'Paper shade', price: 18_00 };

/**
 * @param {object} options
 * @param {string} options.today A date such as "2026-12-28". The orders are dated from it, so the
 *   made-up conversation works on any day.
 * @param {Function} [options.pay] Moves the money. The tests use one that fails.
 */
export function createShop({ today, pay = () => {} }) {
  const orders = createOrders(today);
  const refunds = [];

  return {
    today,
    customer: id => CUSTOMERS[id],
    order: id => orders.find(order => order.id === id),
    ordersOf: customerId => orders.filter(order => order.customer === customerId),
    refundsOf: customerId => refunds.filter(refund => refund.customer === customerId),

    // Pays the full price of one item back. It checks nothing: the hooks have done that before.
    refund(orderId, itemId, reason) {
      const order = orders.find(({ id }) => id === orderId);
      const item = order.items.find(({ id }) => id === itemId);

      // First the money, then the note about it. If paying fails, nothing may say it was paid.
      pay({ card: CUSTOMERS[order.customer].card, amount: item.price });
      item.refunded = true;
      const refund = {
        customer: order.customer,
        order: orderId,
        item: itemId,
        name: item.name,
        price: item.price,
        reason,
        date: today,
      };
      refunds.push(refund);
      return refund;
    },
  };
}

function createOrders(today) {
  const delivered = days => ({ status: 'delivered', delivered: daysBefore(today, days) });

  return [
    createOrder('1001', 'ada', [DESK_LAMP, SPARE_BULB], {
      ...delivered(5),
      staffNote: 'Sent back three lamps last year. Keep an eye on this.',
    }),
    createOrder('1002', 'ada', [FLOOR_LAMP, SPARE_BULB], {
      ...delivered(12),
      staffNote: 'Paid with a voucher.',
    }),
    createOrder('1003', 'ada', [WALL_LAMP], delivered(45)),
    createOrder('1004', 'ada', [PAPER_SHADE], {
      status: 'shipped',
      tracking: createTracking(today),
    }),
    createOrder('2001', 'ben', [DESK_LAMP], delivered(3)),
  ];
}

function createOrder(id, customer, products, details) {
  const items = products.map((product, index) => ({
    // Not the name, because someone may buy two of the same lamp.
    id: `${id}-${index + 1}`,
    ...product,
    refunded: false,
  }));
  return { id, customer, card: CUSTOMERS[customer].card, items, ...details };
}

// The parcel service reports every scan. Hardly any of it matters to the customer.
function createTracking(today) {
  const scans = Array.from({ length: 23 }, (_, index) => `Scanned on belt ${index + 1}`);
  const date = daysBefore(today, 1);
  return ['Picked up', ...scans, 'On its way to your town'].map(event => `${date} ${event}`);
}
