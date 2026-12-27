// Puts everything back the way it was before a run, using the run's record.
//
// Two rules: never lose or overwrite anything, and say which files were left alone and why. Undo
// notes its own moves as well, so an undo that is cut off can be started again.

import { chmod, mkdir, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { noteThenMove, removeIfEmpty } from '../files/moving.mjs';
import { statOrNull } from '../files/paths.mjs';

export async function undoRun(records, id) {
  await settle(records, id);

  const run = await records.read(id);
  const writeNote = note => records.append(id, note);

  const { unchanged, changed } = await compareWithRecord(run.moved);
  const { restored, blocked } = await putFilesBack(unchanged, id, writeNote);
  const skipped = [...changed, ...blocked];
  await putFoldersBack(run, writeNote);

  await writeNote({ op: 'undone', restored: restored.length, skipped });
  return { root: run.root, restored, skipped };
}

// After a crash, a note may tell of a move that never happened, or only half did. This makes the
// notes true again.
export async function settle(records, id) {
  const { moved } = await records.read(id);

  for (const [path, note] of moved) {
    const [here, there] = await Promise.all([statOrNull(path), statOrNull(note.last)]);

    if (!here && isSameItem(there, note)) {
      const { last, size, mtime, ino, born } = note;
      await records.append(id, { op: 'move', from: path, to: last, size, mtime, ino, born });
    } else if (isOneFileWithTwoNames(here, there)) {
      // The move was cut off halfway: only its old name is still to be removed.
      await unlink(note.last);
    }
  }
}

function isSameItem(info, { size, mtime, ino, born }) {
  if (!info) return false;
  // Notes from before we stored `ino`, the number by which a disk knows an item.
  if (!ino) return info.isFile() && info.size === size && info.mtimeMs === mtime;

  if (info.ino !== ino) return false;
  // Linux gives the number (ino) of a deleted folder to the next new one, so a folder must be as old
  // as well.
  return info.isFile() || info.birthtimeMs === born;
}

function isOneFileWithTwoNames(here, there) {
  if (!here?.isFile() || !there) return false;
  // `nlink` counts the names. If there is only one, both paths lead to the same name, for example
  // through a link to its folder. Removing that would delete the file.
  return here.nlink > 1 && here.ino === there.ino && here.dev === there.dev;
}

// Splits the moved files into those that are still as the run left them and those that are not.
async function compareWithRecord(moved) {
  const unchanged = [];
  const changed = [];

  for (const [path, note] of moved) {
    // It is already back, for example because an earlier undo was cut off.
    if (path === note.from) continue;

    const reason = whatChanged(await statOrNull(path), note);
    if (reason) changed.push({ path, reason });
    else unchanged.push({ start: path, at: path, from: note.from });
  }
  return { unchanged, changed };
}

function whatChanged(info, { size, mtime, ino }) {
  if (!info) return 'It is no longer where the run left it.';
  if (info.isFile() && (info.size !== size || info.mtimeMs !== mtime)) {
    return 'It was edited after the run.';
  }
  if (info.isDirectory() && ino && info.ino !== ino) return 'It was replaced after the run.';
  return null;
}

/**
 * Goes over the files again and again, because one file may first have to leave the place that
 * another one needs. It ends when all are back, or when nothing can move any more.
 *
 * @param {{ start: string, at: string, from: string }[]} items Where each file was when undo
 *   started, where it is now, and where it belongs.
 */
async function putFilesBack(items, id, writeNote) {
  const restored = [];
  let waiting = items;
  let asideCount = 0;

  while (waiting.length > 0) {
    const stillWaiting = await putBackWherePossible(waiting, restored, writeNote);

    if (stillWaiting.length === waiting.length) {
      // Files can sit in each other's old places. Step one aside to free the rest.
      const blocker = findBlocker(stillWaiting);
      if (!blocker) return { restored, blocked: stillWaiting.map(describeBlocked) };

      blocker.steppedAside = true;
      const asideName = `.undo-${id.slice(0, 8)}-${asideCount++}`;
      await moveItem(blocker, join(dirname(blocker.at), asideName), writeNote);
    }
    waiting = stillWaiting;
  }
  return { restored, blocked: [] };
}

// Returns the ones that could not be put back yet.
async function putBackWherePossible(items, restored, writeNote) {
  const stillWaiting = [];
  for (const item of items) {
    try {
      if (await statOrNull(item.from)) {
        stillWaiting.push(item);
        continue;
      }
      await makeFolder(dirname(item.from), writeNote);
      await moveItem(item, item.from, writeNote);
      restored.push({ from: item.start, to: item.from });
    } catch (error) {
      item.errorCode = error.code;
      stillWaiting.push(item);
    }
  }
  return stillWaiting;
}

// An item in a place that another one needs. Each may step aside only once, or this could go on
// forever.
function findBlocker(items) {
  const neededPlaces = new Set(items.map(item => item.from));
  return items.find(item => neededPlaces.has(item.at) && !item.steppedAside);
}

function describeBlocked({ at, errorCode }) {
  const reason = errorCode
    ? `It could not be moved (${errorCode}).`
    : 'Something else is in its old place.';
  return { path: at, reason };
}

async function moveItem(item, target, writeNote) {
  await noteThenMove(item.at, target, writeNote);
  item.at = target;
}

async function makeFolder(path, writeNote) {
  if (await statOrNull(path)) return;
  await writeNote({ op: 'mkdir', path });
  // Private until putFoldersBack gives it its own settings back.
  await mkdir(path, { recursive: true, mode: 0o700 });
}

// Brings back the folders the run removed, also the empty ones, and removes the ones it made.
async function putFoldersBack({ existedBefore, modes }, writeNote) {
  const folders = [...existedBefore];
  const removedByRun = folders.filter(([, existed]) => existed).map(([path]) => path);
  const madeByRun = folders.filter(([, existed]) => !existed).map(([path]) => path);

  for (const path of removedByRun) await makeFolder(path, writeNote).catch(() => {});

  // After all of them are made: a folder may be set so that nothing can be added to it.
  for (const path of removedByRun) {
    const isFolder = (await statOrNull(path))?.isDirectory();
    // Records from before we noted the settings get the usual ones.
    if (isFolder) await chmod(path, modes.get(path) ?? 0o755);
  }

  // Last made, first removed, so that a folder is empty by the time it is its turn. One that still
  // holds something stays.
  for (const path of madeByRun.reverse()) await removeIfEmpty(path, writeNote).catch(() => {});
}
