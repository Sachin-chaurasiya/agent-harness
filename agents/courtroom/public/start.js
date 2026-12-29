// The first screen: ask your own question, or watch the made-up case.

import { askApp } from './api.js';
import { find, sendWith, showScreen } from './page.js';
import { state } from './state.js';

const form = find('#start');
const exampleButton = find('#example');

export function showStart({ moveFocus = false } = {}) {
  const canAskOwnQuestion = state.setup.missing.length === 0;
  if (!canAskOwnQuestion) showOnlyExample();

  find('#refused').textContent = '';
  showScreen('start');
  if (moveFocus) (canAskOwnQuestion ? form.question : exampleButton).focus();
}

// Without keys only the example can run, so the form shows that one.
function showOnlyExample() {
  const { missing, example } = state.setup;
  form.question.value = example.question;
  form.a.value = example.sides[0];
  form.b.value = example.sides[1];
  form.situation.value = example.situation;
  for (const field of [form.question, form.a, form.b, form.situation]) field.readOnly = true;

  const keys = missing.join(' and ');
  find('#missing').textContent =
    `To bring your own question, add ${keys} to the .env file in the main folder, then start the app again.`;
  find('#missing').hidden = false;

  for (const id of ['#leaves', '#situation-help', '#start .go']) find(id).hidden = true;
  // It is the only button left, so it looks like the main one.
  exampleButton.className = 'go';
}

const openCase = () => askApp('open', Object.fromEntries(new FormData(form)));
form.addEventListener('submit', sendWith(form, openCase));

const openExample = () => askApp('example');
exampleButton.addEventListener('click', sendWith(form, openExample));

// The question and the answers can be long enough to wrap, so their fields are textareas. There, Enter
// would add a line. Here it opens the case.
for (const field of [form.question, form.a, form.b]) {
  field.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    form.requestSubmit();
  });
}
