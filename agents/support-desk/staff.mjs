// What waits for a colleague: refunds that need a yes, and chats that were handed over.

export function createStaffList() {
  const requests = [];
  const handovers = [];

  // An item has at most one request that is open. Older ones stay in the list with their outcome.
  const latest = itemId => requests.findLast(request => request.item === itemId);

  return {
    requests,
    handovers,
    handOver: summary => handovers.push({ summary }),
    requestRefund: request => requests.push({ ...request, status: 'waiting' }),
    isWaiting: itemId => latest(itemId)?.status === 'waiting',
    isDeclined: itemId => latest(itemId)?.status === 'declined',

    // The request a colleague is about to decide.
    openRequest(itemId) {
      const request = latest(itemId);
      if (request?.status !== 'waiting') throw Error('This request is no longer open.');
      return request;
    },
  };
}
