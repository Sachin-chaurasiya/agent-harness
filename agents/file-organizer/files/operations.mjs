// What the tools do. The agent uses these, and so does the app itself for its own steps.
//
// Every rule is checked here and not left to the instructions, because a model can ignore a
// sentence. How the tools are described to the model is in agent/tools.mjs.

import { lstat, readdir } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import {
  CONFIDENTIAL_FOLDER,
  confidentialReason,
  cutOutKeys,
  isConfidentialFolder,
  isSecretsFile,
  readStart,
  SCAN_BYTES,
} from './confidential.mjs';
import { record } from './current-record.mjs';
import { explain } from './explain.mjs';
import { hasPackageName, isFinderFile, isWhole, refuseInsideWhole } from './items.mjs';
import { moveInto, noteThenMakeFolder, removeIfEmpty } from './moving.mjs';
import { pathInside, statOrNull } from './paths.mjs';

const MAX_LISTED = 200;
const MAX_FOLDER_NAME = 80;
const MAX_MOVES_PER_CALL = 100;
// How much of a text file the model sees: this many characters.
const MAX_SHOWN = 4096;

const KEYS_FOUND = {
  confidential: true,
  note: 'Contains API keys, redacted here. Use move_to_confidential.',
};

// Each one gets the main folder and what the model gave, and returns what the model is told.
export const operations = {
  async list_directory(root, { path }) {
    const directory = await pathInside(root, path);
    // Reading a link would follow it, and show the model the names in a folder nobody chose.
    if (!(await lstat(directory)).isDirectory()) throw Error('Not a folder.');

    const all = await readdir(directory, { withFileTypes: true });
    const entries = all.filter(entry => !isFinderFile(entry.name));
    entries.sort(foldersFirstThenByName);

    return {
      entries: entries
        .slice(0, MAX_LISTED)
        .map(entry => ({ name: entry.name, type: typeOf(entry) })),
      total: entries.length,
    };
  },

  async read_file(root, { path }) {
    const file = await pathInside(root, path);
    const info = await lstat(file);
    if (!info.isFile()) throw Error('Not a regular file.');
    if (await isSecretsFile(file, info)) {
      throw Error(
        'Reading this file is not allowed. It is confidential: use move_to_confidential.',
      );
    }

    // The whole file is searched for keys, also when only its first part is shown.
    const data = await readStart(file, info.size);
    const { text, count } = cutOutKeys(data);
    const warning = count > 0 ? KEYS_FOUND : {};

    if (isBinary(data)) return { size: info.size, binary: true, ...warning };
    return {
      size: info.size,
      truncated: text.length > MAX_SHOWN || info.size > SCAN_BYTES,
      ...warning,
      // Redaction runs before the cut, so a key that crosses it cannot leak in part.
      text: text.slice(0, MAX_SHOWN),
    };
  },

  async create_subdirectory(root, { name }) {
    const folderName = typeof name === 'string' ? name.trim() : '';
    if (!isPlainFolderName(folderName)) throw Error('Use a plain folder name.');

    const target = await pathInside(root, folderName);
    const existing = await statOrNull(target);
    if (existing && !existing.isDirectory()) throw Error('A file already has that name.');
    if (!existing) await noteThenMakeFolder(target);
    return { directory: folderName, existed: Boolean(existing) };
  },

  async remove_empty_subdirectory(root, { path }) {
    const target = await pathInside(root, path);
    if (target === root) throw Error('The main folder cannot be removed.');
    await refuseInsideWhole(root, target);
    if (!(await lstat(target)).isDirectory()) throw Error('Not a folder.');

    const removed = await removeIfEmpty(target, record);
    if (!removed) throw Error('That folder is not empty.');
    return { removed: path };
  },

  async move_file(root, { path, directory }) {
    const source = await pathInside(root, path);
    const target = await pathInside(root, directory);
    await refuseInsideWhole(root, dirname(source));
    await refuseInsideWhole(root, target);

    const isFolder = (await lstat(source)).isDirectory();
    if (isFolder && (source === root || !(await isWhole(source)))) {
      throw Error('Only files can be moved.');
    }
    const targetIsFolder = (await statOrNull(target))?.isDirectory();
    if (!targetIsFolder || (await isWhole(target))) throw Error('Create that subdirectory first.');
    if (dirname(source) === target) throw Error('The file is already there.');

    // Without this, the model could sort a file with secrets and skip the question to the person.
    // Moving into the main folder is fine: that is where every file goes before it is sorted.
    if (target !== root) {
      if (await isConfidentialFolder(root, target)) {
        throw Error('Use move_to_confidential for that folder.');
      }
      if (await confidentialReason(source)) {
        throw Error('This file is confidential. Use move_to_confidential.');
      }
    }
    return { moved: relative(root, await moveInto(source, target)) };
  },

  // Same rules as move_file for each one. A file that cannot move does not hold up the others.
  async move_files(root, { paths, directory }, signal) {
    if (!Array.isArray(paths) || paths.length === 0 || paths.length > MAX_MOVES_PER_CALL) {
      throw Error('Give 1 to 100 paths.');
    }

    const moved = {};
    const failed = {};
    for (const path of paths) {
      signal?.throwIfAborted();
      try {
        const result = await operations.move_file(root, { path, directory });
        moved[path] = result.moved;
      } catch (error) {
        // The record can't be written, so nothing may move any more. See current-record.mjs.
        if (error.fatal) throw error;
        failed[String(path)] = explain(error);
      }
    }

    const anyFailed = Object.keys(failed).length > 0;
    return anyFailed ? { moved, failed } : { moved };
  },

  // Callers must have the user's approval: the harness asks for the agent, organize() asks for the
  // app.
  async move_to_confidential(root, { path }) {
    const source = await pathInside(root, path);
    await refuseInsideWhole(root, dirname(source));
    if (!(await confidentialReason(source))) {
      throw Error('This file is not confidential. Use move_file.');
    }

    const target = join(root, CONFIDENTIAL_FOLDER);
    if (!(await statOrNull(target))) await noteThenMakeFolder(target);
    if (!(await lstat(target)).isDirectory()) {
      throw Error('A file named Confidential is in the way.');
    }
    if (dirname(source) === target) throw Error('The file is already there.');
    return { moved: relative(root, await moveInto(source, target)) };
  },
};

function foldersFirstThenByName(a, b) {
  if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
  return a.name.localeCompare(b.name);
}

function typeOf(entry) {
  if (entry.isDirectory()) return 'directory';
  if (entry.isSymbolicLink()) return 'link';
  return 'file';
}

// An empty byte never appears in ordinary text. A PDF can start without one, but it isn't readable
// as text either.
function isBinary(data) {
  const start = data.subarray(0, MAX_SHOWN);
  return start.includes(0) || start.subarray(0, 5).toString() === '%PDF-';
}

function isPlainFolderName(name) {
  if (!name || name.length > MAX_FOLDER_NAME) return false;
  // Slashes and colons separate folders, on Windows and on older Macs too.
  if (/[/\\:\0]/.test(name)) return false;
  // Finder hides a folder like ".x" and shows one like "x.app" as an app. Either way, the files in it
  // would seem to be gone.
  return !name.startsWith('.') && !hasPackageName(name);
}
