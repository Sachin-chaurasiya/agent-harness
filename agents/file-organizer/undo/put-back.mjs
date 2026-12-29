// Finds a way back for every file. Start reading at putFilesBack.
//
// Files can be in each other's way: one may lie in the place that another needs, or have the name of
// a folder that has to come back. So when nothing can move any more, all that still wait step aside
// once, and it tries again.

import { mkdir, realpath } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { moveToFreeName, noteThenMove } from '../files/moving.mjs';
import { statOrNull } from '../files/paths.mjs';

const ASIDE_PREFIX = '.undo-';

export const isSteppedAside = path => basename(path).startsWith(ASIDE_PREFIX);

/**
 * @param {{ start: string, at: string, from: string }[]} items Where the run left each file, where it
 *   is now, and where it belongs.
 * @param {object} options
 * @param {string} options.id The run.
 * @param {string} options.root The folder that was organized.
 * @param {Function} options.writeNote
 * @param {Function} options.removeEmptyFolders Removes the folders the run made that are empty now.
 */
export async function putFilesBack(items, { id, root, writeNote, removeEmptyFolders }) {
  const restored = [];
  let waiting = await putBackAllPossible(items, restored, writeNote);

  if (waiting.length > 0) {
    await stepAside(waiting, { id, root, writeNote });
    // One of these can have the name of a file that has to come back.
    await removeEmptyFolders();
    waiting = await putBackAllPossible(waiting, restored, writeNote);
  }

  const blocked = [];
  for (const item of waiting) {
    // The name it has aside is hidden and says nothing, so nobody would find the file again.
    if (isSteppedAside(item.at)) await returnToStart(item, root, writeNote);
    blocked.push(describeBlocked(item));
  }
  return { restored, blocked };
}

// Goes over them again and again, because each one that leaves may free the place of another.
async function putBackAllPossible(items, restored, writeNote) {
  let waiting = items;
  while (waiting.length > 0) {
    const stillWaiting = await putBackWherePossible(waiting, restored, writeNote);
    if (stillWaiting.length === waiting.length) break;
    waiting = stillWaiting;
  }
  return waiting;
}

// Returns the ones that could not be put back yet.
async function putBackWherePossible(items, restored, writeNote) {
  const stillWaiting = [];
  for (const item of items) {
    item.errorCode = undefined;
    try {
      const isBack = await isSamePlace(item.at, item.from);
      if (!isBack && (await statOrNull(item.from))) {
        stillWaiting.push(item);
        continue;
      }
      if (!isBack) {
        await makeFolder(dirname(item.from), writeNote);
        await moveItem(item, item.from, writeNote);
      }
      restored.push({ from: item.start, to: item.from });
    } catch (error) {
      item.errorCode = error.code;
      stillWaiting.push(item);
    }
  }
  return stillWaiting;
}

// Two paths can lead to one place, when a Mac ignores how a folder is spelled.
async function isSamePlace(pathA, pathB) {
  if (basename(pathA) !== basename(pathB)) return false;
  const [folderA, folderB] = await Promise.all(
    [pathA, pathB].map(path => realpath(dirname(path)).catch(() => null)),
  );
  return folderA !== null && folderA === folderB;
}

// Into the main folder, because the folder a file is in may have to go as well.
async function stepAside(items, { id, root, writeNote }) {
  let number = 0;
  for (const item of items) {
    if (isSteppedAside(item.at)) continue;

    const asidePath = () => join(root, `${ASIDE_PREFIX}${id.slice(0, 8)}-${number}`);
    // An undo that was cut off may have used some of these names.
    while (await statOrNull(asidePath())) number++;
    // One that can't be moved stays, and is named at the end.
    await moveItem(item, asidePath(), writeNote).catch(() => {});
  }
}

async function returnToStart(item, root, writeNote) {
  const name = basename(item.start);
  // If its folder can't be made again, the main folder is always there.
  for (const folder of [dirname(item.start), root]) {
    try {
      await makeFolder(folder, writeNote, USUAL_MODE);
      item.at = await moveToFreeName(item.at, join(folder, name), writeNote);
      return;
    } catch (error) {
      item.errorCode = error.code;
    }
  }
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

// Folders that come back are private until undo.mjs gives them their own settings again.
const PRIVATE_MODE = 0o700;
const USUAL_MODE = 0o777;

export async function makeFolder(path, writeNote, mode = PRIVATE_MODE) {
  if (await statOrNull(path)) return;
  await writeNote({ op: 'mkdir', path });
  await mkdir(path, { recursive: true, mode });
}
