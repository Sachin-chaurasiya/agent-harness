// The last screen: how the run ended, and what can be done next.

import { askApp, updateInfo } from './api.js';
import { offerCompare } from './compare.js';
import { goHome } from './home.js';
import { countSorted, countUnsorted, folderSize } from './job.js';
import { rememberPace } from './pace.js';
import { alertPerson, button, byId, mainButton, say } from './page.js';
import { show, writeStatus } from './screens.js';
import { continueRun, startRun } from './start-run.js';
import { state } from './state.js';
import { undoRun } from './undo.js';
import { plural } from './words.js';

// `event` is the one that ended the run: 'done', 'stopped' or 'error'.
export function showEnd(event) {
  const { job } = state;
  job.card = null;
  job.focus = [];
  byId('card').replaceChildren();
  removeEmptyFolders(job);

  job.isDone = event.type === 'done';
  job.endWords = describeEnd(event, job);
  if (job.isDone && state.live) rememberPace();
  numberFolders(job);

  show('end');
  const { headline, detail, problem } = job.endWords;
  alertPerson(headline, problem ?? detail);
  writeEnd();
  say(`${headline}. ${detail}`, { urgent: true });
}

function removeEmptyFolders(job) {
  for (const [name, folder] of job.shelf) {
    if (folderSize(folder) === 0) job.shelf.delete(name);
  }
}

// In app.css, the folders close one after another in this order.
function numberFolders(job) {
  [...job.shelf.values()].forEach((folder, index) => {
    folder.element?.style.setProperty('--order', index);
  });
}

// ---- What the screen says

// The counts come from what the app moved, never from what the AI says about it.
function describeEnd(event, job) {
  if (event.type === 'done') return describeDone(event, job);
  if (event.type === 'stopped') return describeStopped(event, job);
  return describeProblem(event, job);
}

function describeDone({ declined, stuck }, job) {
  const files = plural(countSorted(job), 'file');
  const folders = plural(job.shelf.size, 'folder');
  const hasSorted = countSorted(job) > 0;

  let headline = hasSorted ? `${files}, ${folders}, all put away` : 'Nothing needed sorting';
  // "All put away" would not be true if anything was left behind.
  if (declined.length > 0 || stuck.length > 0) headline = `${files} put away in ${folders}`;

  const facts = [];
  if (declined.length > 0) {
    const text = `You kept ${declined.join(', ')} in the main folder.`;
    facts.push({ text, isAboutSecrets: true });
  }
  for (const { path, reason } of stuck) {
    facts.push({ text: `${path} was left where it is: ${reason}.` });
  }
  return {
    title: 'Done',
    headline,
    detail: hasSorted ? 'Open a folder to see what went in it.' : '',
    facts,
  };
}

function describeStopped({ moved }, job) {
  if (!moved) {
    return {
      title: 'Stopped',
      headline: 'Stopped before anything moved',
      detail: 'Your folder is just as it was.',
    };
  }
  const sorted = plural(countSorted(job), 'file');
  const unsorted = plural(countUnsorted(job), 'file');
  return {
    title: 'Stopped',
    headline: 'Stopped',
    detail: `${sorted} put away. ${unsorted} not sorted yet.`,
  };
}

function describeProblem({ moved, message }, job) {
  if (!moved) {
    return {
      title: 'Problem',
      headline: 'The run could not start',
      detail: 'No files were touched.',
      problem: message,
    };
  }
  const sorted = plural(countSorted(job), 'file');
  const unsorted = plural(countUnsorted(job), 'file');
  return {
    title: 'Problem',
    headline: 'The run stopped early',
    detail: `${sorted} put away, ${unsorted} not sorted yet.`,
    problem: message,
  };
}

// ---- What can be done next

// Called twice: when the run has ended, and again when the app has let go of the folder. The
// buttons come with the second call, because the app refuses to undo or continue before that.
export async function writeEnd() {
  const { job } = state;
  if (state.view !== 'end' || !job.endWords) return;

  let actions = [];
  if (job.isClosed) {
    await updateInfo();
    // Someone may have gone to another screen while we waited.
    if (state.job !== job || state.view !== 'end') return;
    actions = nextActions(job);
  }

  writeStatus({ ...job.endWords, actions });
  byId('action-error').textContent = job.endWords.problem ?? '';
  if (job.isDone && job.isClosed && hasMovedFiles(job)) await offerCompare(job);
}

function nextActions(job) {
  // A run that failed before it began is not on record.
  const record = state.info.runs.find(run => run.id === job.run);
  const actions = [];

  if (record?.canContinue) {
    actions.push(mainButton('Continue', pressed => continueRun(pressed, job.run)));
  } else if (!job.isDone) {
    actions.push(mainButton('Try again', startRun));
  }
  if (record && state.info.finder) {
    actions.push(button('Open in Finder', () => askApp('reveal', { id: job.run })));
  }
  if (record?.canUndo) {
    actions.push(button('Undo everything', pressed => undoRun(pressed, job.run, job.root)));
  }
  actions.push(button('Organize another folder', goHome));
  return actions;
}

function hasMovedFiles(job) {
  return state.info.runs.some(run => run.id === job.run && run.changed > 0);
}
