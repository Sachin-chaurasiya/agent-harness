// What waits for a colleague: refunds that need a yes, and chats that were handed over.

/**
 * @param {object} [options]
 * @param {Function} [options.onChange] Gets a copy of both lists whenever something changes. The web
 *   page draws the staff's side from it.
 */
export function createStaffList({ onChange = () => {} } = {}) {
  const requests = [];
  const handovers = [];

  // An item has at most one request that is open. Older ones stay in the list with their outcome.
  const latest = itemId => requests.findLast(request => request.item === itemId);

  const announce = () => onChange(structuredClone({ requests, handovers }));

  return {
    requests,
    handovers,

    handOver(summary) {
      handovers.push({ summary });
      announce();
    },

    requestRefund(request) {
      requests.push({ ...request, status: 'waiting' });
      announce();
    },

    isWaiting: itemId => latest(itemId)?.status === 'waiting',
    isDeclined: itemId => latest(itemId)?.status === 'declined',

    // The request a colleague is about to decide.
    openRequest(itemId) {
      const request = latest(itemId);
      if (request?.status !== 'waiting') throw Error('This request is no longer open.');
      return request;
    },

    // `answer` is the reason that the customer was given, if there was one.
    close(request, status, answer) {
      request.status = status;
      request.answer = answer;
      announce();
    },
  };
}
