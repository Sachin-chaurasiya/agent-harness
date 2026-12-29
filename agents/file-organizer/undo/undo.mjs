// Puts everything back the way it was before a run, using the run's record.
//
// Two rules: never lose or overwrite anything, and say which files were left alone and why. Undo
// notes its own moves as well, so an undo that is cut off can be started again.
//
// put-back.mjs finds a way back for every file. This file does what comes before and after it.

import { chmod, realpath, rename, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { removeIfEmpty } from '../files/moving.mjs';
import { statOrNull } from '../files/paths.mjs';
import { isSteppedAside, makeFolder, putFilesBack } from './put-back.mjs';

export async function undoRun(records, id) {
  await settle(records, id);

  const run = await records.read(id);
  const writeNote = note => records.append(id, note);

  const { unchanged, changed } = await compareWithRecord(run.moved);
  await respellFolders(run.existedBefore);
  const { restored, blocked } = await putFilesBack(unchanged, {
    id,
    root: run.root,
    writeNote,
    removeEmptyFolders: () => removeFoldersOfRun(run, writeNote),
  });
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
    if (reason) {
      changed.push({ path, reason });
      continue;
    }
    // If an earlier undo was cut off, a file may still be aside. The run left it in the place before.
    const start = isSteppedAside(path) ? note.last : path;
    unchanged.push({ start, at: path, from: note.from });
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

const foldersRemoved = existedBefore =>
  [...existedBefore].filter(([, existed]) => existed).map(([path]) => path);

const foldersMade = existedBefore =>
  [...existedBefore].filter(([, existed]) => !existed).map(([path]) => path);

// To a Mac, "invoices" and "Invoices" are one folder. If the run removed the first and made the
// second, every old place in it seems to be taken, and taken by the very file that belongs there.
async function respellFolders(existedBefore) {
  const made = new Set(foldersMade(existedBefore));

  for (const path of foldersRemoved(existedBefore)) {
    const onDisk = await realpath(path).catch(() => null);
    const wasMadeByRun = made.has(onDisk);
    if (!wasMadeByRun) continue;
    await rename(onDisk, join(dirname(onDisk), basename(path)));
  }
}

// Brings back the folders the run removed, also the empty ones, and removes the ones it made.
async function putFoldersBack(run, writeNote) {
  const { existedBefore, modes } = run;
  const removedByRun = foldersRemoved(existedBefore);

  for (const path of removedByRun) await makeFolder(path, writeNote).catch(() => {});

  // After all of them are made: a folder may be set so that nothing can be added to it.
  for (const path of removedByRun) {
    const isFolder = (await statOrNull(path))?.isDirectory();
    // Records from before we noted the settings get the usual ones.
    if (isFolder) await chmod(path, modes.get(path) ?? 0o755);
  }

  await removeFoldersOfRun(run, writeNote);
}

async function removeFoldersOfRun({ existedBefore }, writeNote) {
  // Last made, first removed, so that a folder is empty by the time it is its turn. One that still
  // holds something stays.
  for (const path of foldersMade(existedBefore).reverse()) {
    // Under this name a Mac may find a folder that is spelled differently, and was there before.
    const onDisk = await realpath(path).catch(() => null);
    if (onDisk === path) await removeIfEmpty(path, writeNote).catch(() => {});
  }
}
