// Questions about paths, and the check that keeps the agent inside the folder it was given.

import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';

// Also true when both are the same folder.
export function inside(parent, child) {
  const path = relative(parent, child);
  if (path === '') return true;
  // Compared with the separator, because a file may really be called "..notes".
  const goesUp = path === '..' || path.startsWith('..' + sep);
  return !goesUp && !isAbsolute(path);
}

// What is at this path, or null if nothing is. A link is reported as a link and not followed.
export async function statOrNull(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    // A part of the path is a file, and nothing can be in a file.
    if (error.code === 'ENOTDIR') return null;
    throw error;
  }
}

/**
 * Turns a path from the model into a full path inside the main folder, or throws.
 *
 * It goes one part at a time so that every folder on the way can be checked. A link on the way is
 * refused, because it could lead anywhere on the disk. The last part may still be a link: whoever
 * calls this has to look at what is there.
 *
 * @param {string} root The folder that is being organized.
 * @param {unknown} value What the model gave. The last part does not have to exist yet.
 */
export async function pathInside(root, value) {
  const isUsable =
    typeof value === 'string' && value && !value.includes('\0') && !isAbsolute(value);
  if (!isUsable) throw Error('Use a relative path inside the folder.');

  const parts = value.split('/').filter(part => part && part !== '.');
  if (parts.includes('..')) throw Error('Use a relative path inside the folder.');

  let current = root;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const info = await statOrNull(current);

    const isLast = index === parts.length - 1;
    if (!isLast && !info?.isDirectory()) throw Error('Parent folder not found.');

    // A Mac finds "report.txt" under "Report.TXT" too. Notes need the one name that is really on disk.
    if (info && !info.isSymbolicLink()) current = await realpath(current);
  }
  return current;
}
