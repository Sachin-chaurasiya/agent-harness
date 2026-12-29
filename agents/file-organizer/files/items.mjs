// What counts as one thing to put away: a file, a link, an app or a code project.
//
// An app and a code project are really folders, but they only work in one piece. So they are moved
// like a file and never opened up.

import { readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { isNoAccess } from './explain.mjs';
import { inside, statOrNull } from './paths.mjs';

// Finder metadata, not user files.
const FINDER_FILES = new Set(['.DS_Store', '.localized']);

export const isFinderFile = name => FINDER_FILES.has(name);

// macOS shows these folders as single files; splitting one destroys it.
const PACKAGE_ENDINGS = [
  // Apps, and parts of apps
  ['app', 'appex', 'bundle', 'framework', 'plugin', 'kext', 'pkg', 'mpkg', 'workflow', 'scptd'],
  // Libraries of photos, music and films, and the projects of apps that edit them
  ['photoslibrary', 'musiclibrary', 'tvlibrary', 'imovielibrary', 'theater', 'dvdmedia'],
  ['fcpbundle', 'logicx', 'band', 'garageband', 'lrdata'],
  // Documents
  ['rtfd', 'pages', 'numbers', 'key', 'scriv', 'oo3', 'graffle'],
  // Xcode
  ['xcodeproj', 'xcworkspace', 'xcarchive', 'xcdatamodeld', 'playground'],
  // Disks, virtual machines and unfinished downloads
  ['sparsebundle', 'pvm', 'utm', 'vmwarevm', 'download'],
].flat();
const PACKAGE_NAME = new RegExp(`\\.(${PACKAGE_ENDINGS.join('|')})$`, 'i');

// Only looks at the name, so ask this about folders. A plain file may have one of these endings too.
export const hasPackageName = path => PACKAGE_NAME.test(path);

// Every code project has a file like one of these, also when it was downloaded without its `.git`.
const PROJECT_FILES = new Set([
  'package.json',
  'pyproject.toml',
  'Cargo.toml',
  'go.mod',
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'Gemfile',
  'composer.json',
]);

// True for a folder that has to stay in one piece: an app or anything like it, or a code project.
export async function isWhole(path) {
  return (await isAppOrRepository(path)) || (await looksLikeProject(path));
}

export async function isAppOrRepository(path) {
  if (hasPackageName(path)) return true;
  return falseIfLocked(async () => (await statOrNull(join(path, '.git'))) !== null);
}

// A project file alone is not enough. The agent may put a single "package.json" into a folder with
// other files, and would then be locked out of it. Its own folders hold no other plain folders.
async function looksLikeProject(path) {
  return falseIfLocked(async () => {
    if (!(await statOrNull(path))?.isDirectory()) return false;

    const entries = await readdir(path, { withFileTypes: true });
    if (!entries.some(entry => PROJECT_FILES.has(entry.name))) return false;

    for (const entry of entries) {
      if (entry.isDirectory() && !(await isWhole(join(path, entry.name)))) return true;
    }
    return false;
  });
}

// Nobody can tell what is in a locked folder. Calling it a plain one is safe, because nothing can be
// taken out of it either. Whoever tries gets this same error, and leaves it behind.
async function falseIfLocked(check) {
  try {
    return await check();
  } catch (error) {
    if (isNoAccess(error)) return false;
    throw error;
  }
}

// An app or a code project only works in one piece, so nothing goes in or out of one.
export async function refuseInsideWhole(root, folder) {
  let current = folder;
  while (current !== root && inside(root, current)) {
    if (await isWhole(current)) {
      throw Error(`This is inside ${basename(current)}, which has to stay in one piece.`);
    }
    current = dirname(current);
  }
}

// The names of everything that lies loose in the main folder, not yet in a subfolder.
export async function looseItems(root) {
  const names = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (isFinderFile(entry.name)) continue;
    const isPlainFolder = entry.isDirectory() && !(await isWhole(join(root, entry.name)));
    if (!isPlainFolder) names.push(entry.name);
  }
  return names.sort();
}
