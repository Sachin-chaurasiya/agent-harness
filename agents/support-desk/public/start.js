// The first screen, and writing as Ada.

import { askApp } from './api.js';
import { setWorking } from './chat.js';
import { element, find } from './page.js';

export function listenToPerson() {
  find('#watch').onclick = () => start('example');
  find('#own').onclick = () => start('chat');
  find('#leave').onclick = () => showStart();

  const message = find('#message');
  find('#write').onsubmit = event => {
    event.preventDefault();
    send(message);
  };
  // Enter sends, as in other chats. With Shift it starts a new line.
  message.onkeydown = event => {
    const isSend = event.key === 'Enter' && !event.shiftKey && !event.isComposing;
    if (!isSend) return;
    event.preventDefault();
    if (!find('#write button').disabled) find('#write').requestSubmit();
  };
}

export function showStart() {
  document.body.classList.remove('open');
  find('#start').hidden = false;
  find('#desk').hidden = true;
}

export function showCanChat(canChat) {
  find('#own').disabled = !canChat;
  find('#no-key').hidden = canChat;
  find('#privacy').hidden = !canChat;
}

export function showDesk({ isExample, orders }) {
  document.body.classList.add('open');
  find('#start').hidden = true;
  find('#desk').hidden = false;
  find('#write').hidden = isExample;
  find('#write-error').textContent = '';

  if (isExample) {
    find('#desk h2').focus();
    return;
  }
  find('#chat').append(ordersOfAda(orders));
  find('#message').focus();
}

// So that people know what they can ask for.
function ordersOfAda(orders) {
  const lines = orders.map(({ id, status, delivered, items }) => {
    const names = items.map(({ name }) => name.toLowerCase()).join(' and ');
    const when = delivered ? `delivered on ${delivered}` : status;
    return element('li', { text: `${id}: ${names}, ${when}` });
  });
  return element(
    'div',
    { className: 'step' },
    'You are Ada, and these are your orders. Ask for your money back, fairly or not.',
    element('ul', {}, ...lines),
  );
}

async function start(kind) {
  try {
    await askApp(kind);
  } catch (error) {
    find('#no-key').textContent = error.message;
    find('#no-key').hidden = false;
  }
}

async function send(field) {
  const text = field.value.trim();
  if (text === '') return;

  field.value = '';
  find('#write-error').textContent = '';
  setWorking(true);
  try {
    await askApp('message', { text });
  } catch (error) {
    setWorking(false);
    find('#write-error').textContent = error.message;
    // Nobody should have to type it again.
    if (field.value === '') field.value = text;
  }
}
