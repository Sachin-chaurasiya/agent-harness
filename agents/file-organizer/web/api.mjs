// What the page can ask the app to do. Each entry is one address: `look` answers POST /api/look.
//
// An entry gets what the page sent and returns what the page gets back. If it throws, the page shows
// the message, so every message is written for the person.

import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { forgetPreference, savedPreferences } from '../agent/memory.mjs';
import { local, model } from '../agent/model.mjs';
import { resolveRoot } from '../files/chosen-folder.mjs';
import { answerCard } from './cards.mjs';
import { home, summarizeFolder, withTilde } from './folder-summary.mjs';
import { currentRun, setCurrentRun } from './live-run.mjs';
import { exclusive, isBusy } from './one-at-a-time.mjs';
import { runs, startRun } from './start-run.mjs';

const COMMON_FOLDERS = ['Downloads', 'Desktop', 'Documents'];
const MAX_SUGGESTIONS = 100;

export const api = {
  // Everything the page needs when it opens.
  async home() {
    const entries = await readdir(home, { withFileTypes: true });
    const folders = entries.filter(entry => entry.isDirectory()).map(entry => entry.name);
    const pastRuns = await runs.list();

    return {
      model,
      local,
      finder: process.platform === 'darwin',
      places: COMMON_FOLDERS.filter(name => folders.includes(name)),
      preferences: savedPreferences(),
      runs: pastRuns.map(run => ({ ...run, root: withTilde(run.root) })),
      busy: isBusy(),
    };
  },

  // Folder names for the suggestions under the path box.
  async folders({ path }) {
    const typed = String(path);
    // The letter at the end makes "Downloads/" mean "something in Downloads", like "Downloads/a".
    const parent = typed.includes('/') ? dirname(`${typed}x`) : '.';

    const isHome = parent === '.' || parent === '~';
    const root = isHome ? home : await resolveRoot(parent).catch(() => null);
    if (!root) return [];

    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    const prefix = parent === '.' ? '' : `${parent}/`;
    return entries
      .filter(entry => entry.isDirectory() && !isOffLimits(root, entry.name))
      .map(entry => prefix + entry.name)
      .slice(0, MAX_SUGGESTIONS);
  },

  async look({ directory }) {
    return summarizeFolder(await resolveRoot(directory));
  },

  organize: ({ directory, resume }) =>
    exclusive(
      async () => {
        if (!model) throw Error('No AI model is set up.');
        const resumeId = resume && String(resume);
        const chosen = resume ? await runs.root(resumeId) : directory;
        // Checked again when continuing, because the folder may have changed since.
        return startRun(await resolveRoot(chosen), resumeId);
      },
      { keepLock: true },
    ),

  async answer({ id, answer }) {
    answerCard(id, answer);
    return {};
  },

  async stop() {
    currentRun()?.stop.abort();
    return {};
  },

  // Takes a finished run off the page.
  async dismiss() {
    if (!isBusy()) setCurrentRun(null);
    return {};
  },

  undo: ({ id }) =>
    exclusive(async () => {
      const { root, restored, skipped } = await runs.undo(String(id));
      // The page would otherwise go on showing the result of a run that no longer counts.
      if (currentRun()?.id === id) setCurrentRun(null);

      const shorten = path => path.slice(root.length + 1);
      return {
        root: withTilde(root),
        restored: restored.map(({ from, to }) => ({ from: shorten(from), to: shorten(to) })),
        skipped: skipped.map(({ path, reason }) => ({ path: shorten(path), reason })),
      };
    }),

  moves: ({ id }) => runs.moves(String(id)),

  // Opens the folder of a run in Finder.
  async reveal({ id }) {
    // Only the id comes from the page, so it can't be used to open just anything.
    const root = await runs.root(String(id));
    await promisify(execFile)('/usr/bin/open', [root]).catch(() => {
      throw Error('Finder could not open that folder.');
    });
    return {};
  },

  forget: ({ id }) => exclusive(() => forgetPreference(id)),
};

// Folders that resolveRoot would refuse anyway, so there is no point in suggesting them.
function isOffLimits(parent, name) {
  return name.startsWith('.') || (parent === home && name === 'Library');
}
