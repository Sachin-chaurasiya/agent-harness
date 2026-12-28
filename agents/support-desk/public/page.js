// Small tools for building the page and for taking time.

import { state } from './state.js';

export const find = selector => document.querySelector(selector);

// People can ask their system for less motion. Then things appear in place instead of travelling.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

// Text goes in as text and never as HTML, because customers and the AI write some of it.
export function element(tag, { className = '', text = '' } = {}, ...children) {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  made.append(...children);
  return made;
}

// Gives people time to follow. Not while catching up, or a reload would play everything again.
export function pause(milliseconds) {
  if (!state.live) return Promise.resolve();
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

// For screen readers, about things that others see move.
export function announce(text) {
  if (state.live) find('#announcer').textContent = text;
}
