// Two wrappers around a model. The agent loop doesn't know they are there, so it can stay the same.

import { setTimeout as delay } from 'node:timers/promises';

const MAX_TRIES = 2;

// Forgives one failure, counts what is used, and stops waiting the moment the case is stopped.
export function withRetry(model, { signal, usage, wait }) {
  const stopped = rejectWhenAborted(signal);

  return async request => {
    for (let attempt = 1; ; attempt++) {
      signal.throwIfAborted();
      try {
        // The request itself can't be cancelled. Racing it lets the case end now, not minutes later.
        const reply = await Promise.race([model(request), stopped]);
        usage.input += reply.usage?.input_tokens ?? 0;
        usage.output += reply.usage?.output_tokens ?? 0;
        return reply;
      } catch (error) {
        if (signal.aborted || attempt === MAX_TRIES) throw error;
        // Being stopped during the pause is not an error here. The check above deals with it.
        await delay(wait, undefined, { signal }).catch(() => {});
      }
    }
  };
}

// The loop runs until the model stops asking for tools, so the model would be asked once more just
// to say goodbye. That was nearly half of the text it read. When nothing is left to do, end it here.
export const endWhenDone = (model, isDone) => async request =>
  isDone() ? { stop_reason: 'end_turn', content: [] } : model(request);

function rejectWhenAborted(signal) {
  const stopped = new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  // Without this, Node ends the program if the case is stopped while no request is waiting.
  stopped.catch(() => {});
  return stopped;
}
