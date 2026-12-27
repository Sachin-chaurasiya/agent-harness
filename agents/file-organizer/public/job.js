// What is on the desk: every file as a "paper", and the folders on the shelf below.
//
// Only the facts are kept here. desk.js and folders.js draw them.

import { fileName, topFolder } from './paths.js';

const FOLDER_COLORS = 5;
let colorsUsed = 0;

// The first match wins. Files of any other kind get a plain sheet of paper.
const KINDS = {
  image: /\.(png|jpe?g|gif|webp|heic|svg|tiff?|bmp|raw|psd|ai|sketch|fig)$/i,
  sheet: /\.(csv|xlsx?|numbers|tsv|ods)$/i,
  sound: /\.(mp3|m4a|wav|aac|flac|ogg|aiff?)$/i,
  video: /\.(mp4|mov|mkv|avi|webm|m4v)$/i,
  code: /\.(m?[jt]sx?|py|rb|go|rs|java|c|cpp|h|sh|css|html?|json|ya?ml|toml|sql|xml|php|swift)$/i,
  pack: /\.(zip|tar|gz|tgz|rar|7z|dmg|pkg|iso|xz)$/i,
};

// `found` is what the app saw in the folder. `kept` names the folders that an earlier part of the
// same run already made.
export function createJob({ root, files, folders, items, counts, kept = [], ...found }) {
  const job = {
    ...found,
    root,
    fileCount: files,
    folderCount: folders.length,
    papers: new Map(), // from each file's path to its paper
    shelf: new Map(), // from each folder's name to the folder
    focus: [], // the files the AI is looking at
    log: new Map(), // from each entry's key to its line on the page
    card: null, // the question that waits for an answer
    phase: null, // 'flatten' while old folders are emptied, then 'sort'
    doing: null, // what the AI is doing, in words
    secondsSorting: 0,
    sortedBefore: 0,
  };

  // Folders inside other folders are not drawn.
  for (const name of folders.filter(folder => !folder.includes('/'))) {
    job.shelf.set(name, kept.includes(name) ? newFolder(name) : oldFolder(counts[name]));
  }

  for (const item of items) {
    job.papers.set(item.path, { path: item.path, kind: kindOf(item), slot: -1 });
    job.shelf.get(topFolder(item.path))?.files.set(item.path, fileName(item.path));
  }

  // Only the first files of a huge folder are sent, so the rest are counted, not listed.
  for (const name of kept) {
    const folder = job.shelf.get(name);
    if (folder) folder.notListed = (counts[name] ?? 0) - folder.files.size;
  }
  return job;
}

function kindOf({ path, secret, whole }) {
  if (whole) return 'app';
  if (secret) return 'secret';
  return Object.keys(KINDS).find(name => KINDS[name].test(path)) ?? '';
}

// ---- Folders

// A folder that was there before the run. The run empties it, so only its size matters.
function oldFolder(size = 0) {
  return { isOld: true, size, files: new Map() };
}

function newFolder(name) {
  return { color: nextColor(name), files: new Map() };
}

function nextColor(name) {
  if (name === 'Confidential') return 'lock';
  const color = `c${colorsUsed % FOLDER_COLORS}`;
  colorsUsed++;
  return color;
}

export function restartColors() {
  colorsUsed = 0;
}

export function addFolder(job, name) {
  if (job.shelf.has(name)) return;
  job.shelf.set(name, { ...newFolder(name), isFresh: true });
}

export function folderSize(folder) {
  return folder.isOld ? folder.size : folder.files.size + (folder.notListed ?? 0);
}

export function countSorted(job) {
  let count = 0;
  for (const folder of job.shelf.values()) {
    if (!folder.isOld) count += folderSize(folder);
  }
  return count;
}

export function countUnsorted(job) {
  return Math.max(0, job.fileCount - countSorted(job));
}

// ---- Moving a file

export function moveFile(job, from, to) {
  if (from === to) return;

  const oldPlace = job.shelf.get(topFolder(from));
  if (oldPlace?.isOld) oldPlace.size--;
  oldPlace?.files.delete(from);

  const newPlace = topFolder(to);
  if (newPlace) {
    addFolder(job, newPlace);
    const folder = job.shelf.get(newPlace);
    folder.files.set(to, fileName(to));
    folder.justCaughtOne = true;
  }

  stopLookingAt(job, from);
  // In a huge folder, not every file has a paper.
  const paper = job.papers.get(from);
  if (paper) {
    job.papers.delete(from);
    paper.path = to;
    job.papers.set(to, paper);
  }
}

// ---- What the AI is looking at

const MOST_IN_FOCUS = 3;

export function lookAt(job, path) {
  if (!job.papers.has(path) || job.focus.includes(path)) return;
  job.focus = [...job.focus, path].slice(-MOST_IN_FOCUS);
}

export function stopLookingAt(job, path) {
  job.focus = job.focus.filter(other => other !== path);
}
