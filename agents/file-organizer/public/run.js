// A run in progress. Everything here follows from events that the app sends, one after another.
// After a reload the same events come again, so the same code brings the page back to where it was.

import { showCard } from './card.js';
import { showVersion } from './compare.js';
import { draw } from './desk.js';
import { addFolder, countSorted, createJob, lookAt, moveFile, stopLookingAt } from './job.js';
import { describeTool, writeLog } from './log.js';
import { countTime } from './pace.js';
import { byId, say } from './page.js';
import { cleanPath, fileName } from './paths.js';
import { writeProgress } from './progress.js';
import { showEnd, writeEnd } from './result.js';
import { clearDesk, show } from './screens.js';
import { state } from './state.js';

// Lets the last papers land before the pile closes up.
const LAST_PAPERS_LAND_MS = 750;

export function onEvent(event) {
  if (event.type === 'start') onStart(event);
  else if (state.job) countTime(event);

  // Events of a run that is not on this page.
  if (!state.job || (state.view !== 'run' && event.type !== 'end')) return;

  // These lead away from this screen.
  if (event.type === 'done') return onDone(event);
  if (event.type === 'stopped' || event.type === 'error') return showEnd(event);
  // The app has let go of the folder. Only now can the run be undone or continued.
  if (event.type === 'end') {
    state.job.isClosed = true;
    return writeEnd();
  }

  if (event.type === 'phase') onPhase(event);
  if (event.type === 'tool') onTool(event);
  if (event.type === 'text') onText(event);
  if (event.type === 'approval' || event.type === 'question') onCard(event);
  writeProgress();
  draw();
}

// ---- The start

function onStart(event) {
  // Keeps the papers already on the desk when this is the folder being looked at.
  const isLookedAt = state.view === 'look';
  const isContinued = state.view === 'end' && event.kept.length > 0;
  const isSameFolder = state.job?.root === event.root;
  const before = (isLookedAt || isContinued) && isSameFolder ? state.job : null;

  if (before) {
    byId('log-list').replaceChildren();
    showVersion(before, 'after');
  } else {
    clearDesk();
  }

  state.job = createJob(event);
  if (before) keepWhatIsOnTheDesk(before, state.job);
  state.job.sortedBefore = countSorted(state.job);

  byId('action-error').textContent = '';
  show('run');
  say('Started. Checking the AI is ready.');
}

function keepWhatIsOnTheDesk(before, job) {
  for (const [path, paper] of job.papers) {
    Object.assign(paper, before.papers.get(path));
  }
  for (const [name, folder] of job.shelf) {
    const folderBefore = before.shelf.get(name);
    if (!folderBefore?.element) continue;
    folder.element = folderBefore.element;
    folder.countElement = folderBefore.countElement;
    folder.color = folderBefore.color ?? folder.color;
    folder.element.folder = folder;
  }
}

// ---- What happens in between

function onPhase({ name }) {
  const { job } = state;
  job.phase = name;
  job.doing = null;
  const text = name === 'flatten' ? 'Emptying the old folders' : 'Sorting into new folders';
  writeLog(`phase-${name}`, { text, look: 'phase' });

  if (name === 'sort') {
    for (const [folderName, folder] of job.shelf) {
      if (folder.isOld) job.shelf.delete(folderName);
    }
    say('All files are out. Sorting into new folders.');
  }
}

function onText({ text }) {
  if (!text) return;
  // The AI likes to write Markdown. Its marks for bold, code and headings would show here.
  const plainText = text.replace(/\*\*|`|^#+ /gm, '').trim();
  writeLog(`text-${state.job.log.size}`, { text: plainText, look: 'said' });
}

function onCard(event) {
  showCard(event);
  if (event.status === 'answered') {
    writeLog(event.id, { text: describeAnswer(event), look: 'said' });
  }
}

function describeAnswer({ type, path, answer }) {
  if (type === 'question') return `You chose: ${answer}`;
  if (answer === 'all') return 'You said to move all of these to Confidential';
  if (answer) return `You approved ${fileName(path)}`;
  return `You kept ${fileName(path)} where it is`;
}

function onDone(event) {
  if (!state.live) return showEnd(event);
  const { job } = state;
  setTimeout(() => {
    if (state.job === job) showEnd(event);
  }, LAST_PAPERS_LAND_MS);
}

// ---- The AI used a tool

function onTool(event) {
  const { job } = state;
  const { name, args = {}, status, moved } = event;
  const path = cleanPath(args.path);
  // Counts as a no from the person, not as an error.
  const wasDeclined = name === 'move_to_confidential' && status === 'failed';

  if (status === 'running') job.doing = describeTool(name, args).doing;
  logTool(event, { path, wasDeclined });

  if (name === 'read_file' && status === 'running') lookAt(job, path);
  if (name === 'create_subdirectory' && status === 'done') addFolder(job, String(args.name).trim());
  if (name === 'remove_empty_subdirectory' && status === 'done') job.shelf.delete(path);

  // One moved file comes as its new path, several as a list of old and new paths.
  if (typeof moved === 'string') {
    moveFile(job, path, moved);
  } else {
    for (const [from, to] of Object.entries(moved ?? {})) moveFile(job, cleanPath(from), to);
  }
  if (wasDeclined) stopLookingAt(job, path);
}

function logTool(event, { path, wasDeclined }) {
  const { id, name, args, status, error, note } = event;

  if (wasDeclined) {
    writeLog(id, { text: `Left ${fileName(path)} in the main folder` });
    return;
  }
  if (name === 'move_files' && status === 'done') {
    logManyMoved(event);
    return;
  }

  const { doing, did } = describeTool(name, args);
  let detail = '';
  if (status === 'failed') detail = error ?? 'That did not work.';
  else if (name === 'memory_search' && note) detail = `Following: ${note}`;
  writeLog(id, { text: status === 'done' ? did : doing, detail, look: status });
}

// Says what really moved, which can be less than what the AI asked for.
function logManyMoved({ id, args, moved, skipped, status }) {
  const movedPaths = Object.keys(moved ?? {});
  const { did } = describeTool('move_files', { ...args, paths: movedPaths });

  const movedNames = movedPaths.map(path => fileName(cleanPath(path))).join(', ');
  const stayed = Object.entries(skipped ?? {}).map(
    ([path, reason]) => `${fileName(cleanPath(path))} stayed: ${reason}`,
  );
  const detail = [movedNames, ...stayed].filter(Boolean).join('. ');
  writeLog(id, { text: did, detail, look: status });
}
