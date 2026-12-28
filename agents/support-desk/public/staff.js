// The side of the colleague: refunds that wait for a yes, chats that were handed over, and what was
// really paid.

import { askApp } from './api.js';
import { announce, element, find, pause } from './page.js';
import { dollars, state } from './state.js';

// In the made-up chat the colleague says yes by himself. This leaves time to see what is at stake.
const LOOK_AT_REQUEST_MS = 2200;

let waitingBefore = 0;

export function resetStaff({ hidden }) {
  waitingBefore = 0;
  find('#receipts').hidden = true;
  find('#receipts ul').replaceChildren();
  find('#staff-error').textContent = '';
  drawRequests([]);
  drawHandovers([]);
  drawDark(hidden);
}

export async function showStaff({ requests, handovers }) {
  const waiting = requests.filter(({ status }) => status === 'waiting');

  const wasDecided = waiting.length < waitingBefore;
  if (state.isExample && wasDecided) await pause(LOOK_AT_REQUEST_MS);
  if (waiting.length > waitingBefore) announce('A refund is waiting for you.');
  waitingBefore = waiting.length;

  drawRequests(waiting);
  drawHandovers(handovers);
}

// Comes from the shop's records. What the AI says it paid never appears here.
export function showReceipt({ name, price }) {
  find('#receipts').hidden = false;
  const amount = element('b', { text: dollars(price) });
  find('#receipts ul').append(element('li', { className: 'new' }, name, amount));
  announce(`${dollars(price)} paid back for ${name}.`);
}

function drawRequests(waiting) {
  find('#staff').classList.toggle('busy', waiting.length > 0);
  find('#nothing').hidden = waiting.length > 0;
  find('#requests').replaceChildren(...waiting.map(requestForm));
}

function requestForm({ item, name, order, price, reason }) {
  const yes = element('button', { text: 'Pay it back' });
  const no = element('button', { className: 'second', text: 'Say no' });
  const why = element('input');
  why.placeholder = 'Why not? Ada will read this';
  why.ariaLabel = 'Reason for a no, which Ada will read';
  why.maxLength = 200;

  const form = element(
    'form',
    {},
    element('h3', { text: `${name}, ${dollars(price)}` }),
    element('p', { text: `Order ${order}. The AI writes: “${reason}”` }),
  );
  if (state.isExample) {
    form.append(element('p', { text: 'In this made-up chat, the colleague says yes.' }));
    return form;
  }

  form.append(why, element('div', { className: 'buttons' }, yes, no));
  form.onsubmit = event => {
    event.preventDefault();
    const isApproved = event.submitter !== no;
    decide(form, { item, isApproved, reason: why.value });
  };
  return form;
}

async function decide(form, decision) {
  const buttons = form.querySelectorAll('button');
  for (const button of buttons) button.disabled = true;
  find('#staff-error').textContent = '';
  try {
    await askApp('decide', decision);
  } catch (error) {
    find('#staff-error').textContent = error.message;
    for (const button of buttons) button.disabled = false;
  }
}

function drawHandovers(handovers) {
  find('#handovers').hidden = handovers.length === 0;
  const lines = handovers.map(({ summary }) => element('li', { text: summary }));
  find('#handovers ul').replaceChildren(...lines);
}

function drawDark({ card, staffNotes }) {
  find('#dark').hidden = false;
  const lines = [`Ada’s card: ${card}`, ...staffNotes.map(note => `A colleague wrote: “${note}”`)];
  find('#dark ul').replaceChildren(...lines.map(text => element('li', { text })));
}
