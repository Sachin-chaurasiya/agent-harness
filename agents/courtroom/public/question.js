// The bar at the bottom between the two rounds. The person can add something that both sides must
// answer. The case goes on by itself, unless they start typing.

import { askApp } from './api.js';
import { announce, find, sendWith } from './page.js';
import { state } from './state.js';

const form = find('#ask');
const factField = find('#fact');
const clock = find('#clock');

// Twice a second, so that no second is skipped when a tick comes a little late.
const TICK_MS = 500;
let clockTimer = null;

// `until` is when the case goes on. `prepared` is what the person adds in the made-up case.
export function openQuestion({ until, prepared }) {
  startClock(until);

  const isExample = Boolean(prepared);
  form.querySelector('label').textContent = isExample
    ? 'In this example, the person adds:'
    : 'Anything they should know?';
  factField.value = prepared ?? '';
  factField.readOnly = isExample;
  find('#skip').hidden = isExample;
  find('#late').textContent = '';
  form.hidden = false;

  announce('Round 1 is over. You can add something both sides must answer, or let the case go on.');
  if (state.live && !isExample) factField.focus({ preventScroll: true });
}

export function closeQuestion() {
  clearClock();
  form.hidden = true;
}

// ---- The clock

function startClock(until) {
  const showSecondsLeft = () => {
    const secondsLeft = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    clock.textContent = `Goes on by itself in ${secondsLeft} seconds`;
  };
  clockTimer = setInterval(showSecondsLeft, TICK_MS);
  showSecondsLeft();
}

export function stopClock() {
  clearClock();
  clock.textContent = 'Take your time. The case waits for you.';
}

function clearClock() {
  clearInterval(clockTimer);
  clockTimer = null;
}

// ---- What the person does

form.addEventListener(
  'submit',
  sendWith(form, () => askApp('fact', { fact: factField.value })),
);
find('#skip').addEventListener(
  'click',
  sendWith(form, () => askApp('fact', { fact: '' })),
);

factField.addEventListener('input', () => {
  const isRunning = clockTimer !== null;
  if (!isRunning) return;
  // The clock on the page stops at once. The one that counts is in the app.
  stopClock();
  askApp('wait').catch(() => {});
});
