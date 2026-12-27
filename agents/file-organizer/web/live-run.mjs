// The run that the page shows, and the live stream of events that keeps every open page up to date.
//
// The current run belongs to the app, not to a page: a reload replays its events and carries on.

import { randomUUID } from 'node:crypto';

// How often to send a sign of life. A connection that stays silent for too long may be dropped.
const HEARTBEAT_MS = 15_000;

let current = null;
// The open connections, one for each page.
const viewers = new Set();

export const currentRun = () => current;

// Pass null to clear the page.
export function setCurrentRun(run) {
  current = run;
}

export function createRun(id, root) {
  const run = {
    id,
    root,
    // New each time, also when an earlier run is continued. It tells a page that events it has seen
    // under the same id are from before.
    key: randomUUID(),
    events: [],
    stop: new AbortController(),
    emit(event) {
      run.events.push({ ...event, at: Date.now() });
      if (run !== current) return;
      for (const viewer of viewers) viewer.write(eventMessage(run, run.events.length - 1));
    },
  };
  return run;
}

// Keeps the connection open and sends everything that happens, in the format browsers call
// "server-sent events".
export function watch(request, response) {
  response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });

  if (current) {
    for (let index = firstUnseen(request); index < current.events.length; index++) {
      response.write(eventMessage(current, index));
    }
  }
  // Tells the page that what follows is happening now, and is not a replay.
  response.write(`event: live\ndata: ${JSON.stringify({ run: current?.id ?? null })}\n\n`);

  viewers.add(response);
  const heartbeat = setInterval(() => response.write(': still here\n\n'), HEARTBEAT_MS);
  response.on('close', () => {
    clearInterval(heartbeat);
    viewers.delete(response);
  });
}

const eventMessage = (run, index) =>
  `id: ${run.key}/${index}\ndata: ${JSON.stringify(run.events[index])}\n\n`;

// After a lost connection the browser reconnects by itself, and says which event it saw last.
function firstUnseen(request) {
  const [key, index] = String(request.headers['last-event-id'] ?? '').split('/');
  return key === current.key ? Number(index) + 1 : 0;
}
