// A lock, so that two runs, or a run and an undo, can never change files at the same time.

let busy = false;

export const isBusy = () => busy;

export function release() {
  busy = false;
}

/**
 * Does some work while holding the lock.
 *
 * @param {Function} work
 * @param {object} [options]
 * @param {boolean} [options.keepLock] For work that only starts something. If it succeeds, the lock
 *   stays on, and whatever it started must call release when it ends.
 */
export async function exclusive(work, { keepLock = false } = {}) {
  if (busy) throw Error('Another run is in progress.');
  busy = true;

  let hasStarted = false;
  try {
    const result = await work();
    hasStarted = true;
    return result;
  } finally {
    if (!hasStarted || !keepLock) release();
  }
}
