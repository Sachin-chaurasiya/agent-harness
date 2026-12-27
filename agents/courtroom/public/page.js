// Small tools for building the page, switching between its screens and sending its forms.

import { describeProblem } from './api.js';
import { state } from './state.js';

export const find = selector => document.querySelector(selector);

// Creates an element. Everything from the web or a model goes in as text, never as HTML. A child
// may be missing, which keeps "only show this if ..." short.
export function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  const isPresent = child => child !== null && child !== undefined && child !== false;
  node.append(...children.filter(isPresent));
  return node;
}

const SCREENS = ['start', 'case', 'ruling'];

export function showScreen(name) {
  for (const id of SCREENS) find(`#${id}`).hidden = id !== name;
  scrollTo(0, 0);
}

// Read out by a screen reader.
export function announce(text) {
  if (state.live) find('#news').textContent = text;
}

// Makes an event listener that runs `action` for a form. Its buttons are off until the app has
// answered, so nothing is sent twice, and a problem is shown inside the form.
export function sendWith(form, action) {
  return async event => {
    // Otherwise the browser would send the form itself and load the page again.
    event.preventDefault();
    const buttons = [...form.querySelectorAll('button')];
    const problem = form.querySelector('[role=alert]');

    for (const button of buttons) button.disabled = true;
    problem.textContent = '';
    try {
      await action();
    } catch (error) {
      problem.textContent = describeProblem(error);
    }
    for (const button of buttons) button.disabled = false;
  };
}
