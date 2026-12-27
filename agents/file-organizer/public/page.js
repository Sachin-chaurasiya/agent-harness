// Small tools for building the page, and for telling people what happened when they can't see it.

import { state } from './state.js';

export const byId = id => document.getElementById(id);

// Matches when the person has asked their computer for less motion.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Creates an element. File names and the AI's words can't be trusted, so everything goes in as
// text, never as HTML. A child may be missing, which keeps "only show this if ..." short.
export function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  const isPresent = child => child !== null && child !== undefined && child !== false;
  node.append(...children.flat().filter(isPresent));
  return node;
}

// ---- Buttons

// Every action shows that it is working, blocks double clicks and reports its own failure.
export function button(text, action, className = 'plain') {
  const node = element('button', { type: 'button', className, textContent: text });
  node.onclick = async () => {
    if (node.disabled) return;
    node.disabled = true;
    byId('action-error').textContent = '';

    try {
      await action(node);
    } catch (error) {
      problemLine(node).textContent = error.message;
      // The action may have changed it, to "Starting" for example.
      node.textContent = text;
    } finally {
      node.disabled = false;
    }
  };
  return node;
}

export function mainButton(text, action) {
  return button(text, action, 'primary');
}

// Where a problem with this button is shown: close to it, so people see it where they are looking.
function problemLine(node) {
  const container = node.closest('dialog, .ask, #home');
  if (!container) return byId('action-error');

  const existing = container.querySelector('.problem');
  if (existing) return existing;
  const line = element('p', { className: 'field-error problem', role: 'alert' });
  return container.appendChild(line);
}

// ---- Telling people

// Several things can happen at almost the same moment. Only the last one is read out.
const SAY_AFTER_MS = 150;
let sayTimer;

// Read out by a screen reader. An urgent message interrupts what it is reading.
export function say(text, { urgent = false } = {}) {
  if (!state.live) return;
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => {
    byId(urgent ? 'say-now' : 'say').textContent = text;
  }, SAY_AFTER_MS);
}

export function canOfferAlerts() {
  return 'Notification' in window && Notification.permission === 'default';
}

// An alert from the browser, for when this page is in the background.
export function alertPerson(title, body) {
  if (!state.live || !document.hidden) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  // With the same tag, a new alert replaces the last one instead of piling up.
  const notification = new Notification(title, { body, tag: 'file-organizer' });
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}
