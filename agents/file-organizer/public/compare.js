// Before and After: the same papers, laid out as they were or as they are now. Only this page
// changes. The files stay where they are.

import { askApp } from './api.js';
import { draw } from './desk.js';
import { byId, say } from './page.js';
import { topFolder } from './paths.js';
import { state } from './state.js';

const VERSIONS = ['before', 'after'];

export async function offerCompare(job) {
  const moves = await askApp('moves', { id: job.run }).catch(() => null);
  if (!moves || state.job !== job || state.view !== 'end') return;

  const pathBefore = new Map(moves.map(({ from, to }) => [to, from]));
  for (const paper of job.papers.values()) {
    paper.after = paper.path;
    paper.before = pathBefore.get(paper.path) ?? paper.path;
  }
  job.shelves = { before: shelfBefore(job, pathBefore), after: job.shelf };

  for (const version of VERSIONS) {
    byId(version).onclick = () => switchTo(job, version);
  }
  showVersion(job, 'after');
  byId('compare').hidden = false;
}

// The old folders are gone, so they are built again from where each file came from.
function shelfBefore(job, pathBefore) {
  const shelf = new Map();
  for (const folder of job.shelf.values()) {
    for (const path of folder.files.keys()) {
      const name = topFolder(pathBefore.get(path) ?? path);
      if (!name) continue;
      if (!shelf.has(name)) shelf.set(name, { isOld: true, size: 0, files: new Map() });
      shelf.get(name).size++;
    }
  }
  return shelf;
}

function switchTo(job, version) {
  const isBefore = version === 'before';
  showVersion(job, version);
  byId('detail').textContent = isBefore
    ? 'This is how it looked before. Nothing has moved back.'
    : job.endWords.detail;
  draw();
  say(isBefore ? 'Showing the folder as it was.' : 'Showing the folder as it is now.');
}

// Does nothing for a job that has no Before and After.
export function showVersion(job, version) {
  if (!job.shelves) return;
  for (const name of VERSIONS) {
    byId(name).setAttribute('aria-pressed', String(name === version));
  }

  job.shelf = job.shelves[version];
  const papers = [...job.papers.values()];
  for (const paper of papers) paper.path = paper[version] ?? paper.path;
  job.papers = new Map(papers.map(paper => [paper.path, paper]));
}
