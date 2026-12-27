// The case, from the first search to the ruling. Everything here follows from events that the app
// sends, one after another. After a reload the same events come again, so the same code brings the
// page back to where it was.

import { askApp } from './api.js';
import { pointCard } from './card.js';
import { sendBack, slideIn } from './motion.js';
import { announce, element, find, showScreen } from './page.js';
import { closeQuestion, openQuestion, stopClock } from './question.js';
import { addToRoom, emptyRooms, setDoing, setDoingForBoth } from './rooms.js';
import { showRuling } from './ruling.js';
import { nameOf, state } from './state.js';

export function showEvent(event) {
  // The app also sends events that only the terminal shows. They have no entry here.
  EVENTS[event.type]?.(event);
}

// One function for each type of event, in the order in which they happen.
const EVENTS = {
  opened: openCase,
  round: startRound,
  search: showSearch,
  accepted: showAcceptedPoint,
  'thrown out': showThrownOut,
  answer: showAnswer,
  'cut short': showCutShort,
  'round over': ({ side }) => setDoing(side, 'Finished'),
  asking: askPerson,
  'clock stopped': stopClock,
  fact: ({ fact }) => {
    state.case.fact = fact;
  },
  judging: showJudging,
  ended: endCase,
};

const setStatus = text => {
  find('#status').textContent = text;
};

function openCase({ question, sides }) {
  state.case = { question, sides, points: new Map(), fact: '' };
  closeQuestion();

  find('#case h1').textContent = question;
  setStatus('');
  find('#evidence').replaceChildren();
  emptyRooms();

  find('#stop').hidden = false;
  find('#stop').disabled = false;
  find('#back').hidden = true;
  showScreen('case');
  if (state.live) find('#case h1').focus();
}

function startRound({ round }) {
  closeQuestion();
  setStatus(`Round ${round} of 2`);
  setDoingForBoth(
    round === 1 ? 'Working out what to look for' : 'Reading the other side’s evidence',
  );
  announce(`Round ${round} of 2.`);
}

function showSearch({ side, query, status, pages, reason }) {
  if (status === 'started') {
    setDoing(side, 'Searching the web');
    return;
  }
  if (status === 'done') setDoing(side, 'Reading what it found');

  const found = `${pages} ${pages === 1 ? 'page' : 'pages'} found`;
  const result = element('small', {}, status === 'failed' ? reason : found);
  addToRoom(side, 'searches', element('li', {}, query, result));
}

function showAcceptedPoint(point) {
  state.case.points.set(point.id, point);
  const card = pointCard(point, { title: point.claim });
  // The newest on top, where people see it without scrolling.
  find('#evidence').prepend(card);
  slideIn(card, point.side);
  announce(`Accepted for ${nameOf(point.side)}: ${point.claim}`);
}

function showThrownOut({ side, claim, quote, reason }) {
  const struckOut = element('s', {}, `“${quote}”`);
  addToRoom(side, 'bin', element('li', {}, claim, struckOut, reason));
  // Not awaited: the case goes on while the slip is on its way.
  sendBack(side, { claim, quote, reason });
  announce(`Thrown out for ${nameOf(side)}: ${claim} ${reason}`);
}

function showAnswer({ side, to, answer }) {
  const about =
    to === 'fact' ? 'On what you added' : `On ${to}: ${state.case.points.get(to)?.claim}`;
  addToRoom(side, 'answers', element('li', {}, element('small', {}, about), answer));
}

function showCutShort({ side }) {
  const text = 'It reached its limit and had to stop here.';
  addToRoom(side, 'searches', element('li', {}, text));
}

function askPerson(event) {
  setStatus('Round 1 of 2 is over');
  setDoingForBoth('Waiting for you');
  openQuestion(event);
}

function showJudging() {
  setStatus('The judge is reading the evidence, twice');
  setDoingForBoth('Finished');
  announce('Both sides are done. The judge is reading the evidence.');
}

function endCase(event) {
  closeQuestion();
  setStatus('');
  find('#stop').hidden = true;
  find('#back').hidden = false;
  setDoingForBoth('Finished');
  showRuling(event);
}

// The case ends with an event, like any other. Until then, one press is enough.
find('#stop').addEventListener('click', async () => {
  find('#stop').disabled = true;
  try {
    await askApp('stop');
  } catch {
    find('#stop').disabled = false;
  }
});
