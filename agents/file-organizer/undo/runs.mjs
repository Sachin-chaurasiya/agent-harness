// The history of runs: start one, list them, continue one or undo one.
//
//   run-record.mjs   what is written down, and how it is read back
//   undo.mjs         puts files and folders back

import { inside } from '../files/paths.mjs';
import { createRecords } from './run-record.mjs';
import { settle, undoRun } from './undo.mjs';

const MAX_LISTED = 50;

export function runStore(directory) {
  const records = createRecords(directory);
  const writerFor = id => note => records.append(id, note);

  // Newest first.
  async function list() {
    const ids = await records.ids();
    // One damaged record should not hide the others.
    const runs = await Promise.all(ids.map(id => records.read(id).catch(() => null)));
    const newestFirst = runs
      .filter(run => run?.root)
      .sort((a, b) => b.started - a.started)
      .slice(0, MAX_LISTED);

    return newestFirst.map((run, index) => summarize(run, newestFirst.slice(0, index)));
  }

  const find = async id => (await list()).find(run => run.id === id);

  return {
    list,

    // Returns the function that writes a note to the record of this run.
    async start(id, root) {
      await records.create(id, root);
      return writerFor(id);
    },

    async resume(id) {
      const run = await find(id);
      if (!run?.canContinue) throw Error('This run can no longer be continued.');

      await settle(records, id);
      const { keep, declined } = await records.read(id);
      return { keep, declined, write: writerFor(id) };
    },

    async undo(id) {
      const run = await find(id);
      if (!run?.canUndo) throw Error('This run can no longer be undone.');
      return undoRun(records, id);
    },

    // Where each file came from and went to, as paths inside the main folder.
    async moves(id) {
      const { root, moved } = await records.read(id);
      const shorten = path => path.slice(root.length + 1);
      return filesElsewhere(moved).map(({ from, to }) => ({
        from: shorten(from),
        to: shorten(to),
      }));
    },

    root: async id => (await records.read(id)).root,
  };
}

function summarize(run, laterRuns) {
  const { id, root, started, seconds, moved, end, undone } = run;

  // Undoing an older run first would look for files where a later one no longer left them.
  const isBlocked = laterRuns.some(later => isStillInPlace(later) && overlap(root, later.root));
  const canUndo = isStillInPlace(run) && !isBlocked;

  return {
    id,
    root,
    started,
    status: end?.status ?? 'interrupted',
    seconds,
    folders: end?.folders ?? [],
    changed: filesElsewhere(moved).length,
    undone: Boolean(undone),
    skipped: undone?.skipped?.length ?? 0,
    canUndo,
    canContinue: canUndo && end?.status !== 'done',
    blocked: isStillInPlace(run) && isBlocked,
  };
}

// Whether this run changed anything that hasn't been undone. It doesn't ask if any file is still away
// from its old place: an undo cut off at its last step has every file back, but folders still to tidy.
function isStillInPlace({ undone, moved, existedBefore }) {
  // A run can break off after it removed empty folders and before it moved a file.
  const removedFolder = [...existedBefore.values()].includes(true);
  return !undone && (moved.size > 0 || removedFolder);
}

const overlap = (folderA, folderB) => inside(folderA, folderB) || inside(folderB, folderA);

// Leaves out the files that ended up where they began.
const filesElsewhere = moved =>
  [...moved].map(([to, { from }]) => ({ from, to })).filter(({ from, to }) => from !== to);
