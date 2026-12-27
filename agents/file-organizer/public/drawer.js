// The drawer that opens at the side, and the lists of files it can show.

import { byId, element } from './page.js';
import { topFolder } from './paths.js';
import { state } from './state.js';
import { plural } from './words.js';

export function openDrawer(title, ...content) {
  byId('drawer-title').textContent = title;
  byId('drawer-body').replaceChildren(...content.filter(Boolean));
  if (!byId('drawer').open) byId('drawer').showModal();
}

// A click on anything inside the drawer has that thing as its target. Only the dark area around it
// counts as the drawer itself.
export function closeDrawerFromOutside(event) {
  if (event.target === byId('drawer')) byId('drawer').close();
}

// ---- Lists of files

// All files, before a run.
export function listFiles() {
  const { fileCount, papers } = state.job;
  const paths = [...papers.keys()].sort((a, b) => a.localeCompare(b));
  // The app sends only the first files of a huge folder.
  const isPartial = fileCount > paths.length;

  const lines = paths.map(path => {
    const hasSecret = papers.get(path).kind === 'secret';
    return hasSecret ? `${path} (seems to hold a secret)` : path;
  });
  openDrawer(
    plural(fileCount, 'file'),
    isPartial &&
      element('p', { textContent: `The first ${paths.length.toLocaleString()} are listed.` }),
    rows(lines),
  );
}

// The files in one folder on the shelf.
export function showFolder(name) {
  const folder = state.job.shelf.get(name);
  if (!folder) return;

  const files = folder.isOld ? filesInOldFolder(name) : [...folder.files.values()];
  let count = plural(folder.isOld ? folder.size : files.length, 'file');
  if (folder.isOld && folder.size > files.length) {
    count += `. The first ${files.length} are listed.`;
  }
  const sorted = files.sort((a, b) => a.localeCompare(b));
  openDrawer(name, element('p', { textContent: count }), rows(sorted));
}

// With the path inside the folder, because old folders can hold other folders.
function filesInOldFolder(name) {
  return [...state.job.papers.keys()]
    .filter(path => topFolder(path) === name)
    .map(path => path.slice(name.length + 1));
}

function rows(lines) {
  const items = lines.map(text => element('li', { textContent: text }));
  return element('ul', { className: 'rows' }, items);
}
