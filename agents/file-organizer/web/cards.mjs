// Cards are questions in the page that a run waits for: a choice, or a yes or no.

import { randomUUID } from 'node:crypto';

// The cards that are open now, by their id.
const openCards = new Map();

/**
 * Shows a card in the page and waits for one of its allowed answers.
 *
 * @param {object} card What the page shows.
 * @param {unknown[]} allowed The only answers that count.
 * @param {{ emit: Function, stop: AbortController }} run Stopping the run closes the card.
 */
export function showCard(card, allowed, { emit, stop }) {
  const { signal } = stop;

  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const id = randomUUID();

    const close = () => {
      openCards.delete(id);
      reject(signal.reason);
    };
    signal.addEventListener('abort', close, { once: true });

    openCards.set(id, {
      allowed,
      answer(answer) {
        openCards.delete(id);
        signal.removeEventListener('abort', close);
        emit({ ...card, id, status: 'answered', answer });
        resolve(answer);
      },
    });
    emit({ ...card, id, status: 'waiting' });
  });
}

export function answerCard(id, answer) {
  const card = openCards.get(id);
  // The answer comes from outside, so it is compared with what was offered.
  if (!card?.allowed.includes(answer)) throw Error('That question is no longer open.');
  card.answer(answer);
}
