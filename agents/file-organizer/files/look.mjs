// What a run would touch, for the preview in the page. Changes nothing.
//
// Reads files on this computer only; nothing is sent to a model.

import { lstat, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { confidentialReason } from './confidential.mjs';
import { isNoAccess } from './explain.mjs';
import { hasPackageName, isFinderFile, isWhole } from './items.mjs';

// How long to search files for keys. After this the rest is only counted, so the page can answer.
const MAX_CHECK_MS = 4000;

/**
 * @returns {Promise<{ items: object[], folders: string[], bytes: number, checked: boolean, clashes: number }>}
 *   `checked` is false if there was no time to search every file for keys. `clashes` counts the files
 *   that will need a new name, because all of them come together in one folder first.
 */
export async function look(root) {
  const deadline = Date.now() + MAX_CHECK_MS;
  const found = { items: [], folders: [], bytes: 0, checked: true };

  const walk = async folder => {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      if (isFinderFile(entry.name)) continue;

      const path = join(folder, entry.name);
      if (entry.isDirectory() && !(await isWhole(join(root, path)))) {
        found.folders.push(path);
        // A locked folder is left behind by the run, so it should not stop the preview either.
        await walk(path).catch(ignoreNoAccess);
      } else {
        await addItem(found, root, path, entry, deadline);
      }
    }
  };
  await walk('');

  return { ...found, clashes: countClashes(found.items) };
}

function ignoreNoAccess(error) {
  if (!isNoAccess(error)) throw error;
}

async function addItem(found, root, path, entry, deadline) {
  const fullPath = join(root, path);
  const item = { path };

  if (entry.isDirectory()) item.whole = hasPackageName(entry.name) ? 'app' : 'project';
  else if (entry.isFile()) found.bytes += (await lstat(fullPath)).size;

  // Large folders get a partial check here. The run itself checks every file.
  if (Date.now() < deadline) {
    const reason = await confidentialReason(fullPath).catch(() => null);
    item.secret = reason ?? undefined;
  } else {
    found.checked = false;
  }
  found.items.push(item);
}

function countClashes(items) {
  // A Mac sees "A.txt" and "a.txt" as the same name.
  const names = items.map(item => basename(item.path).toLowerCase());
  return names.length - new Set(names).size;
}
