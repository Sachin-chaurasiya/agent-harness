// Asks the app to undo a run, and shows the folder as it was before.

import { askApp, updateInfo } from './api.js';
import { showVersion } from './compare.js';
import { goHome } from './home.js';
import { createJob } from './job.js';
import { byId, mainButton, say } from './page.js';
import { topFolder } from './paths.js';
import { clearDesk, show, writeStatus } from './screens.js';
import { state } from './state.js';
import { plural } from './words.js';

export async function undoRun(pressed, runId, root) {
  pressed.textContent = 'Undoing';
  const { restored, skipped } = await askApp('undo', { id: runId });

  // The run on the desk can be undone, or an older one from the list. Only in the first case do the
  // papers lie in the right folders to fly back from.
  const isOnDesk = state.job?.run === runId && state.view === 'end';
  const before = isOnDesk ? state.job : null;
  byId('drawer').close();
  if (before) showVersion(before, 'after');
  else clearDesk();

  state.job = createUndoneJob(root, restored);
  if (before) startFromNewFolders(state.job, before, restored);
  byId('log-list').replaceChildren();
  byId('papers').replaceChildren();

  // The screen was 'end' and will be again. With another name in between, show() treats it as a new
  // screen, so it scrolls to the top and moves the focus.
  state.view = 'undone';
  show('end');
  writeUndone(restored, skipped);
  await updateInfo();
}

function createUndoneJob(root, restored) {
  const folders = new Set();
  const counts = {};
  for (const { to } of restored) {
    const name = topFolder(to);
    if (!name) continue;
    folders.add(name);
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return createJob({
    root,
    files: restored.length,
    folders: [...folders],
    items: restored.map(({ to }) => ({ path: to })),
    counts,
  });
}

function startFromNewFolders(job, before, restored) {
  for (const { from, to } of restored) {
    const { kind, lastOpening, lastFolder } = before.papers.get(from) ?? {};
    if (lastOpening) Object.assign(job.papers.get(to), { kind, lastOpening, lastFolder });
  }
}

function writeUndone(restored, skipped) {
  const putBack = `${plural(restored.length, 'file')} put back`;
  const oldFolders = state.job.folderCount > 0 ? ', and your old folders too' : '';
  const isComplete = skipped.length === 0;

  writeStatus({
    title: 'Undone',
    headline: isComplete
      ? 'Everything is back where it was'
      : `${putBack}, ${skipped.length} left alone`,
    detail: isComplete
      ? `${putBack}${oldFolders}.`
      : 'The files below changed after the run, so they were not touched.',
    facts: skipped.map(({ path, reason }) => ({ text: `${path}: ${reason}` })),
    actions: [mainButton('Organize another folder', goHome)],
  });
  say(`${byId('headline').textContent}. ${byId('detail').textContent}`);
}
