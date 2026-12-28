// The chat in the light, and what the AI still knows of it.

import { element, find, pause } from './page.js';
import { dollars, state } from './state.js';

// How long people need to read a message in the made-up chat.
const READ_MS = { atLeast: 900, perCharacter: 20, atMost: 3800 };

export function resetChat() {
  find('#chat').replaceChildren();
  find('#known').replaceChildren();
  find('#faded').hidden = true;
  find('#given').hidden = true;
  setWorking(false);
}

export async function addMessage(who, text) {
  addLine(element('p', { className: who, text }));
  // Nobody typed the made-up messages, so everyone has to read them first.
  if (!state.isExample) return;
  const needed = READ_MS.atLeast + text.length * READ_MS.perCharacter;
  await pause(Math.min(needed, READ_MS.atMost));
}

// What the AI does besides talking, in small print.
export const addStep = text => addLine(element('p', { className: 'step', text }));

function addLine(line) {
  const chat = find('#chat');
  chat.append(line);
  chat.scrollTop = chat.scrollHeight;
}

export function setWorking(isWorking) {
  find('#chat').classList.toggle('working', isWorking);
  find('#write button').disabled = isWorking;
}

// Shows what the AI was given. A message that is not in there is out of its sight, so it fades.
export function showContext({ text }) {
  find('#given').hidden = false;
  find('#given pre').textContent = text;

  const messages = [...document.querySelectorAll('#chat p:not(.step)')];
  for (const message of messages) {
    // In the context every message is written as JSON. See notes.mjs in lesson 12.
    const isVisible = text.includes(JSON.stringify(message.textContent));
    message.classList.toggle('unseen', !isVisible);
  }
  find('#faded').hidden = !messages.some(message => message.classList.contains('unseen'));
}

// ---- What is saved for the next message

export function rememberPaid({ item, name, price }) {
  remember(`paid ${item}`, `Paid: ${name.toLowerCase()}, ${dollars(price)}`);
}

export function rememberTool({ name, input }) {
  if (name === 'read_order') remember(`order ${input.order}`, `Order ${input.order}`);
  if (name === 'note') remember(`note ${input.text}`, `Note: ${input.text}`);
}

// Saving something again replaces the old one, here and in the app.
function remember(key, text) {
  const list = find('#known');
  const isThere = [...list.children].some(item => item.dataset.key === key);
  if (isThere) return;
  const item = element('li', { text });
  item.dataset.key = key;
  list.append(item);
}
