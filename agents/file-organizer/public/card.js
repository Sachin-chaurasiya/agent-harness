// The card that asks for an answer: may this file go to Confidential, or how do you like things
// sorted? Nothing moves until it is answered.

import { askApp } from './api.js';
import { alertPerson, button, byId, calm, element, mainButton, say } from './page.js';
import { paperElement } from './papers.js';
import { fileName } from './paths.js';
import { state } from './state.js';
import { plural } from './words.js';

export function showCard(event) {
  if (event.status !== 'waiting') {
    takeCardAway(event);
    return;
  }

  state.job.card = event;
  const isApproval = event.type === 'approval';
  // The paper of this file waits under the card. See placeUnderCard in desk.js.
  if (isApproval) state.job.focus = [event.path];

  const card = isApproval ? approvalCard(event) : questionCard(event);
  card.setAttribute('aria-labelledby', 'ask-title');
  byId('card').replaceChildren(card);
  bringToAttention(card);
}

function takeCardAway(event) {
  if (state.job.card?.id !== event.id) return;
  state.job.card = null;
  byId('card').replaceChildren();
  // The button that had the focus is gone, so the focus needs a new place.
  if (state.live) byId('headline').focus({ preventScroll: true });
}

function bringToAttention(card) {
  // Someone reading in the drawer is not interrupted.
  if (state.live && !byId('drawer').open) card.focus({ preventScroll: true });
  if (state.live) {
    card.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  }

  const title = card.querySelector('h2').textContent;
  say(`Waiting for you. ${title}`, { urgent: true });
  alertPerson('Waiting for you', title);
}

// ---- The two kinds of card

function approvalCard({ id, path, reason, others }) {
  const name = fileName(path);
  const paper = state.job.papers.get(path) ?? { path, kind: 'secret' };
  const hasOthers = others.length > 0;

  return element(
    'section',
    { className: 'ask lock', tabIndex: -1 },
    element('div', { className: 'exhibit', ariaHidden: 'true' }, paperElement(paper)),
    element(
      'div',
      {},
      element('h2', { id: 'ask-title', textContent: `Move ${name} to Confidential?` }),
      element('p', {
        textContent: `${reason}, so the AI has not seen what is secret in it. It would go to the Confidential folder. If you leave it, it stays in the main folder.`,
      }),
      hasOthers && otherFiles(others),
      element(
        'div',
        { className: 'actions' },
        mainButton('Move to Confidential', () => sendAnswer(id, true)),
        button('Leave it here', () => sendAnswer(id, false)),
        hasOthers && button(`Move all ${others.length + 1}`, () => sendAnswer(id, 'all')),
      ),
    ),
  );
}

// Named one by one, so nobody has to say yes to files they can't see.
function otherFiles(others) {
  const names = others.map(name => element('li', { textContent: name }));
  return element(
    'details',
    {},
    element('summary', { textContent: `${plural(others.length, 'more file')} like this` }),
    element('ul', {}, names),
  );
}

function questionCard({ id, question, options }) {
  const choices = options.map(option => button(option, () => sendAnswer(id, option), ''));
  return element(
    'section',
    { className: 'ask', tabIndex: -1 },
    element('h2', { id: 'ask-title', textContent: question }),
    element('p', { textContent: 'Your answer is remembered, so you will not be asked again.' }),
    element('div', { className: 'choices' }, choices),
  );
}

// ---- The answer

// The card stays until the app confirms the answer with an event. Meanwhile no other answer counts.
async function sendAnswer(id, answer) {
  setButtons({ disabled: true });
  try {
    await askApp('answer', { id, answer });
  } catch (error) {
    setButtons({ disabled: false });
    throw error;
  }
}

function setButtons({ disabled }) {
  for (const node of byId('card').querySelectorAll('button')) node.disabled = disabled;
}
