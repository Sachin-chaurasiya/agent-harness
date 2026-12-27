// The one case that is open, and the pages that are watching it.
//
// The case belongs to the app, not to a page. Reloading the page replays the case and carries on.

import { randomUUID } from 'node:crypto';
import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { runCase } from './court.mjs';

// Some browsers and networks close a connection on which nothing happens.
const HEARTBEAT_MS = 15_000;

export function createCurrentCase({ waitSeconds, setup }) {
  let current = null;
  const viewers = new Set();

  function open(details) {
    if (current?.running) throw Error('A case is already open. Stop it first.');

    const thisCase = {
      key: randomUUID(),
      feed: createFeed(),
      stop: new AbortController(),
      running: true,
      // Set while the person may add a fact.
      question: null,
    };
    current = thisCase;

    thisCase.feed.watch(() => {
      // A stopped case can still report something after the next one has opened.
      if (thisCase !== current) return;
      const newest = thisCase.feed.events.length - 1;
      for (const viewer of viewers) viewer.write(asMessage(thisCase, newest));
    });

    // Not awaited, because a case takes a while. The page follows along through the event stream.
    runCase({
      ...details,
      feed: thisCase.feed,
      askPerson: signal => askPerson(thisCase, { signal, waitSeconds, prepared: details.fact }),
      signal: thisCase.stop.signal,
    }).finally(() => {
      thisCase.running = false;
    });
  }

  // Sends a page everything it has missed, and from then on everything that happens.
  function watch(request, response) {
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });

    if (current) {
      const from = firstMissed(request.headers['last-event-id'], current);
      for (let index = from; index < current.feed.events.length; index++) {
        response.write(asMessage(current, index));
      }
    }
    // Tells the page that what follows is new, so it can stop replaying and start animating.
    const live = JSON.stringify({ key: current?.key ?? null, ...setup });
    response.write(`event: live\ndata: ${live}\n\n`);

    viewers.add(response);
    const heartbeat = setInterval(() => response.write(': still here\n\n'), HEARTBEAT_MS);
    response.on('close', () => {
      clearInterval(heartbeat);
      viewers.delete(response);
    });
  }

  return {
    open,
    watch,
    // The question the person can still answer, between the two rounds.
    openQuestion() {
      if (!current?.question) throw Error('The case has already gone on.');
      return current.question;
    },
    stopClock: () => current?.question?.stopClock(),
    stop: () => current?.stop.abort(),
  };
}

// The case goes on by itself after a while, unless the person has started typing.
function askPerson(thisCase, { signal, waitSeconds, prepared }) {
  return new Promise(resolve => {
    const answer = fact => {
      clearTimeout(timer);
      thisCase.question = null;
      resolve(fact);
    };
    const timer = setTimeout(() => answer(prepared ?? ''), waitSeconds * 1000);
    signal.addEventListener('abort', () => answer(''), { once: true });

    thisCase.question = {
      answer,
      stopClock() {
        clearTimeout(timer);
        thisCase.feed.add({ type: 'clock stopped' });
      },
    };
    thisCase.feed.add({
      type: 'asking',
      until: Date.now() + waitSeconds * 1000,
      ...(prepared && { prepared }),
    });
  });
}

// One event in the format of server-sent events. The browser sends the last id back when it reconnects.
const asMessage = ({ key, feed }, index) =>
  `id: ${key}/${index}\ndata: ${JSON.stringify(feed.events[index])}\n\n`;

function firstMissed(lastEventId, { key }) {
  const [seenKey, seenIndex] = String(lastEventId ?? '').split('/');
  // The page may have watched an earlier case. Then it has seen nothing of this one.
  return seenKey === key ? Number(seenIndex) + 1 : 0;
}
