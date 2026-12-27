// Earlier runs, shown in the drawer: what each one did, with a way to undo or continue it.

import { askApp } from './api.js';
import { openDrawer } from './drawer.js';
import { button, element } from './page.js';
import { continueRun } from './start-run.js';
import { state } from './state.js';
import { undoRun } from './undo.js';
import { duration, plural, timeAgo } from './words.js';

// Folder colors in the same order as on the shelf, where the sixth folder starts again at the
// first.
const FOLDER_COLORS = 5;

const HOW_IT_ENDED = {
  done: '',
  stopped: 'You stopped it.',
  error: 'It stopped early because of a problem.',
  interrupted: 'It was cut off.',
};

export function showPastRuns() {
  // The run that is going on right now is on the desk, not in the past.
  const isGoingOn = run => state.info.busy && run.id === state.job?.run;
  const runs = state.info.runs.filter(run => !isGoingOn(run));

  if (runs.length === 0) {
    const explanation =
      'No runs yet. Each folder you organize is listed here, and you can undo it from here.';
    openDrawer('Past runs', element('p', { textContent: explanation }));
    return;
  }
  openDrawer('Past runs', element('ul', { className: 'rows' }, runs.map(runRow)));
}

function runRow(run) {
  return element(
    'li',
    {},
    element('h3', { textContent: run.root }),
    element('p', { textContent: describeRun(run) }),
    run.folders.length > 0 && !run.undone && folderLabels(run.folders),
    run.changed > 0 && listOfMoves(run),
    run.canUndo && !state.info.busy && runActions(run),
    run.blocked && element('p', { textContent: 'Undo the newer run on this folder first.' }),
  );
}

function describeRun(run) {
  const moved = `${plural(run.changed, 'file')} moved ${timeAgo(run.started)}`;
  const time = run.seconds ? `, in ${duration(run.seconds)}` : '';
  return `${moved}${time}. ${describeOutcome(run)}`;
}

function describeOutcome({ undone, skipped, status }) {
  if (!undone) return HOW_IT_ENDED[status];
  return skipped > 0 ? `Undone, except ${plural(skipped, 'file')}.` : 'Undone.';
}

function folderLabels(folders) {
  const labels = folders.map(({ name, count }, index) => {
    const color = name === 'Confidential' ? 'lock' : `c${index % FOLDER_COLORS}`;
    return element(
      'li',
      { className: color },
      element('strong', { textContent: name }),
      ` ${count}`,
    );
  });
  return element('ul', { className: 'stack' }, labels);
}

// The list can be long, so the app is only asked for it when someone opens it, and only once.
function listOfMoves(run) {
  const details = element('details', {}, element('summary', { textContent: 'What moved where' }));
  let isLoaded = false;

  details.ontoggle = async () => {
    if (!details.open || isLoaded) return;
    isLoaded = true;
    const moves = await askApp('moves', { id: run.id }).catch(() => []);
    const lines = moves.map(({ from, to }) =>
      element('li', { textContent: `${from} is now ${to}` }),
    );
    details.append(element('ul', {}, lines));
  };
  return details;
}

function runActions(run) {
  const canContinue = run.canContinue && state.info.model;
  return element(
    'div',
    { className: 'actions' },
    canContinue && button('Continue', pressed => continueRun(pressed, run.id)),
    button('Undo everything', pressed => undoRun(pressed, run.id, run.root)),
  );
}
