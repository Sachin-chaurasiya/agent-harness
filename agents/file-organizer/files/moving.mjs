// The only place that moves files and removes folders.
//
// Two promises are kept here. Nothing is ever overwritten, and every change is written down before
// it is made, so a crash can't leave a change that nobody knows about.

import { link, lstat, mkdir, readdir, rename, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { record } from './current-record.mjs';
import { hasPackageName, isFinderFile } from './items.mjs';
import { statOrNull } from './paths.mjs';

// Disks allow 255 bytes for a name.
const MAX_NAME_BYTES = 255;

// The disk, or this file, can't have two names at once. Then the file is renamed instead.
const CANNOT_LINK = ['ENOTSUP', 'EPERM', 'EOPNOTSUPP', 'EMLINK'];

// One move at a time, so two files never reach for the same free name.
let lastMove = Promise.resolve();

// Moves an item into a folder and returns its new path.
export function moveInto(source, directory) {
  const wanted = join(directory, basename(source));
  const move = lastMove.then(() => moveToFreeName(source, wanted, record));
  // The next one only waits for this one. It should not fail because this one did.
  lastMove = move.catch(() => {});
  return move;
}

// Moves an item to the wanted path and returns its new path. A taken name becomes "name (2).ext".
export async function moveToFreeName(source, wanted, writeNote) {
  const directory = dirname(wanted);
  const [stem, ending] = splitName(wanted, await lstat(source));

  for (let number = 1; ; number++) {
    const name = number === 1 ? stem + ending : shorten(stem, ` (${number})${ending}`);
    const target = join(directory, name);
    if (await statOrNull(target)) continue;

    try {
      await noteThenMove(source, target, writeNote);
      return target;
    } catch (error) {
      // Another program took the name in the meantime. Try the next number.
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

function splitName(path, info) {
  // The dot in a folder called "Version 1.2" does not start an ending. An app keeps its ending, or it
  // would no longer count as one.
  const hasNoEnding = info.isDirectory() && !hasPackageName(path);
  const ending = hasNoEnding ? '' : extname(path);
  return [basename(path, ending), ending];
}

function shorten(stem, end) {
  // Cut by whole characters. Cutting by bytes could leave half a letter.
  const letters = [...stem];
  while (Buffer.byteLength(letters.join('') + end) > MAX_NAME_BYTES) letters.pop();
  return letters.join('') + end;
}

/**
 * Notes a move before making it, so a crash can't leave a move that nobody knows about.
 *
 * @param {string} source
 * @param {string} target Must be free. If it is not, this fails with the code EEXIST.
 * @param {Function} writeNote Undo passes its own, because it writes to the record of an older run.
 */
export async function noteThenMove(source, target, writeNote) {
  const { size, mtimeMs: mtime, ino, birthtimeMs: born } = await lstat(source);
  // These tell later whether the file at the new place is still the same one, and unchanged.
  const identity = { size, mtime, ino, born };

  await writeNote({ op: 'move', from: source, to: target, ...identity });
  try {
    await moveExact(source, target);
  } catch (error) {
    // It didn't happen. A note in the other direction cancels the first one.
    await writeNote({ op: 'move', from: target, to: source, ...identity });
    throw error;
  }
}

// Fails with EEXIST rather than overwrite.
async function moveExact(source, target) {
  if (await statOrNull(target)) {
    throw Object.assign(Error('That name is taken.'), { code: 'EEXIST' });
  }

  const isFile = (await lstat(source)).isFile();
  if (isFile && (await moveByLinking(source, target))) return;

  // Known limit: relative symlinks are not rewritten and may dangle.
  await rename(source, target);
}

// Gives the file its new name first and takes the old one away after. Renaming would silently replace
// a file that appeared under the new name just now, and giving a file a second name never does.
// Returns false if this disk or file does not allow it.
async function moveByLinking(source, target) {
  try {
    await link(source, target);
    await removeOldName(source, target);
    return true;
  } catch (error) {
    const canRename = CANNOT_LINK.includes(error.code) && !(await statOrNull(target));
    if (canRename) return false;
    throw error;
  }
}

async function removeOldName(source, target) {
  try {
    await unlink(source);
  } catch (error) {
    // Already gone, so the new name is the only one left. Removing that too would lose the file.
    if (!(await statOrNull(source))) return;
    await unlink(target);
    throw error;
  }
}

export async function noteThenMakeFolder(path) {
  await record({ op: 'mkdir', path });
  // `recursive` also accepts a folder that exists: another call may have just made it.
  await mkdir(path, { recursive: true });
}

// Returns false when the folder is missing or still holds something.
export async function removeIfEmpty(path, writeNote) {
  const info = await statOrNull(path);
  if (!info?.isDirectory()) return false;

  const names = await readdir(path);
  const holdsFiles = names.some(name => !isFinderFile(name));
  if (holdsFiles) return false;

  // The access settings are noted too, so that undo can give them back.
  await writeNote({ op: 'rmdir', path, mode: info.mode & 0o777 });
  for (const name of names) await unlink(join(path, name));
  await rmdir(path);
  return true;
}
