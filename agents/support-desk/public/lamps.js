// The four lamps. A request of the AI travels from lamp to lamp on a slip of paper. A lamp lights up
// for a yes. At the first no the slip stops, because the code stops there too.

import { announce, calm, element, find, pause } from './page.js';
import { dollars, state } from './state.js';

const TRAVEL_MS = 380;
const LOOK_MS = 420;
const READ_REASON_MS = 1500;

// Only these two are about an order. The others, such as reading a page, have nothing to check.
const TITLES = {
  read_order: ({ order }) => `Look up order ${order}`,
  refund: ({ order, item }) => {
    const known = state.items.get(item);
    return known
      ? `Refund ${known.name.toLowerCase()}, ${dollars(known.price)}`
      : `Refund order ${order}`;
  },
};

// The checks that decide about each of them.
const CHECKS = {
  read_order: ['known', 'own'],
  refund: ['known', 'own', 'rules', 'small'],
};

// The request that is on its way, or null.
let current = null;

export async function startRequest({ name, input }) {
  if (!TITLES[name]) return;
  current = { name, title: TITLES[name](input) };

  switchAllOff();
  const slip = find('#slip');
  slip.textContent = current.title;
  slip.hidden = false;
  placeUnder(lampOf('known'), { isFirst: true });
  await pause(LOOK_MS);
}

export async function showCheck({ check, passed }) {
  if (!current || !CHECKS[current.name].includes(check)) return;
  const lamp = lampOf(check);

  placeUnder(lamp);
  await pause(TRAVEL_MS);
  lamp.classList.add(passed ? 'yes' : 'no');
  lamp.querySelector('.answer').textContent = passed ? 'Yes' : 'No';
  await pause(LOOK_MS);
}

export async function endRequest({ status, error }) {
  if (!current) return;
  const { title } = current;
  current = null;

  if (status === 'done') {
    announce(`${title}: allowed.`);
    find('#slip').hidden = true;
    return;
  }
  // The very words the AI gets, so people can compare them with what it then says.
  find('#reason').replaceChildren(element('b', { text: 'The AI is told: ' }), error);
  announce(`${title}: refused. ${error}`);
  await pause(READ_REASON_MS);
}

export function resetLamps() {
  current = null;
  switchAllOff();
  find('#slip').hidden = true;
}

const lampOf = check => find(`#lamps [data-check="${check}"]`);

function switchAllOff() {
  find('#reason').replaceChildren();
  for (const lamp of document.querySelectorAll('#lamps li')) {
    lamp.classList.remove('yes', 'no');
    lamp.querySelector('.answer').textContent = '';
  }
}

function placeUnder(lamp, { isFirst = false } = {}) {
  const slip = find('#slip');
  const middle = lamp.offsetLeft + lamp.offsetWidth / 2;
  const furthest = slip.offsetParent.clientWidth - slip.offsetWidth;
  const left = Math.max(0, Math.min(middle - slip.offsetWidth / 2, furthest));

  // The first place is where it appears. Travelling there from the last request would look like the
  // same slip going back.
  const isStill = isFirst || calm.matches || !state.live;
  slip.style.transitionDuration = isStill ? '0s' : `${TRAVEL_MS}ms`;
  slip.style.translate = `${left}px 0`;
}
