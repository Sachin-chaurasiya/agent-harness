// Decides which folders may be organized at all. Everything else trusts the path this returns.

import { lstat, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import { APP_DIR } from '../settings.mjs';
import { isAppOrRepository } from './items.mjs';
import { inside } from './paths.mjs';

const SYSTEM_OR_HIDDEN = /^(Library|\..*)$/;

/**
 * @param {unknown} input What the person typed: "Downloads", "~/Downloads" or a full path.
 * @returns {Promise<string>} The real, full path of the folder. The rest of the code calls it `root`.
 */
export async function resolveRoot(input) {
  if (typeof input !== 'string' || !input.trim() || input.includes('\0')) {
    throw Error('Enter a folder name.');
  }

  const home = await realpath(homedir());
  const typed = input.trim().replace(/^~(?=\/|$)/, home);
  // Links are followed first, so the checks below look at the folder that would really be changed.
  const root = await realpath(resolve(home, typed)).catch(() => {
    throw Error(`Folder not found: ${input}`);
  });

  if (!(await lstat(root)).isDirectory()) throw Error('That is a file, not a folder.');
  if (root === home || !inside(home, root)) throw Error('Choose a folder inside your home folder.');

  const [topFolder] = relative(home, root).split(sep);
  if (SYSTEM_OR_HIDDEN.test(topFolder)) {
    throw Error('System and hidden folders cannot be organized.');
  }
  if (inside(root, APP_DIR) || inside(APP_DIR, root)) {
    throw Error('That folder contains this app. Choose another one.');
  }
  await refuseAppsAndProjects(home, root);
  return root;
}

// The folders above it count too: "project/src" is as much a part of the project as "project" is.
// A project file such as "package.json" is no reason to refuse: one often lies around in Downloads.
async function refuseAppsAndProjects(home, root) {
  for (let folder = root; folder !== home; folder = dirname(folder)) {
    if (await isAppOrRepository(folder)) {
      throw Error(`${basename(folder)} is an app or a code project. Organizing it would break it.`);
    }
  }
}
