// The first screen: choose a folder, or carry on with a run that was cut off.

import { askApp } from './api.js';
import { createJob } from './job.js';
import { showLookInside } from './look-inside.js';
import { button, byId, element, mainButton } from './page.js';
import { clearDesk, show } from './screens.js';
import { continueRun } from './start-run.js';
import { state } from './state.js';
import { undoRun } from './undo.js';
import { plural } from './words.js';

export async function goHome() {
  // A run keeps the desk until it ends.
  if (state.view === 'run') return;
  // The run is over and seen, so a reload should not bring it back.
  if (state.view === 'end') askApp('dismiss').catch(() => {});
  show('home');
  await refreshHome();
}

export async function refreshHome() {
  state.info = await askApp('home');

  const places = state.info.places.map(name => {
    const choose = () => {
      byId('directory').value = name;
      return lookInside(name);
    };
    return button(name, choose, '');
  });
  byId('places').replaceChildren(...places);

  const note = homeNote();
  byId('home-note').replaceChildren(...(note ? [note] : []));
}

function homeNote() {
  const { model, runs, busy } = state.info;
  if (!model) return missingKeyNote();

  const lastRun = runs[0];
  const wasCutOff = lastRun?.status === 'interrupted' && !busy;
  if (wasCutOff && lastRun.canUndo) return cutOffNote(lastRun);
  return null;
}

function missingKeyNote() {
  return element(
    'div',
    { className: 'note' },
    element(
      'p',
      {},
      'No AI model is set up yet. Put your key in the ',
      element('code', { textContent: '.env' }),
      ' file in this app’s own folder (agents/file-organizer) as ',
      element('code', { textContent: 'ANTHROPIC_API_KEY' }),
      ', then restart the app. You can still look inside a folder.',
    ),
  );
}

function cutOffNote(run) {
  const moved = plural(run.changed, 'file');
  return element(
    'div',
    { className: 'note' },
    element('p', { textContent: `The last run on ${run.root} was cut off after moving ${moved}.` }),
    element(
      'div',
      { className: 'actions' },
      run.canContinue && mainButton('Continue', pressed => continueRun(pressed, run.id)),
      button('Undo it', pressed => undoRun(pressed, run.id, run.root)),
    ),
  );
}

// ---- The folder box

export async function lookInside(directory) {
  const lookButton = byId('look');
  // The Enter key and the folder buttons also lead here, so the button alone can't stop a second
  // try.
  if (lookButton.disabled) return;
  lookButton.disabled = true;
  lookButton.textContent = 'Looking';
  showFolderProblem('');

  try {
    const found = await askApp('look', { directory });
    clearDesk();
    state.job = createJob(found);
    showLookInside();
  } catch (error) {
    show('home');
    showFolderProblem(error.message);
    byId('directory').focus();
  } finally {
    lookButton.disabled = false;
    lookButton.textContent = 'Look inside';
  }
}

function showFolderProblem(message) {
  byId('directory-error').textContent = message;
  byId('directory').setAttribute('aria-invalid', String(Boolean(message)));
}

// Waits for a pause in the typing, instead of asking the app about every letter.
const SUGGEST_AFTER_MS = 120;
let suggestTimer;

export function suggestFolders() {
  showFolderProblem('');
  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(async () => {
    const names = await askApp('folders', { path: byId('directory').value }).catch(() => []);
    byId('folder-names').replaceChildren(...names.map(value => element('option', { value })));
  }, SUGGEST_AFTER_MS);
}
