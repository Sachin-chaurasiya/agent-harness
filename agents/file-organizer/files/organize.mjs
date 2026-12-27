// One run, from a messy folder to a sorted one. Start reading at organize.
//
//   flatten: take every file out of its subfolder  ->  sort: hand them to the model in rounds
//
// The model only sorts. Taking files out, cleaning up, and putting away what the model forgot are
// done here, without AI.

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createApprovals } from './approvals.mjs';
import { confidentialReason } from './confidential.mjs';
import { explain } from './explain.mjs';
import { isFinderFile, isWhole, looseItems } from './items.mjs';
import { operations } from './operations.mjs';
import { inside, statOrNull } from './paths.mjs';

// How many files the model gets at a time.
const FILES_PER_ROUND = 40;

// Where files go that the model was given but did not sort.
const FALLBACK_FOLDER = 'Other';

/**
 * To continue an earlier run, pass `keep` and `declined`.
 *
 * @param {string} root The folder to organize. It must come from resolveRoot.
 * @param {object} options
 * @param {Function} options.emit Receives everything that happens, for the page.
 * @param {AbortSignal} options.signal Stops the run.
 * @param {Function} options.sortBatch Lets the model sort these files. Returns how its round ended.
 * @param {Function} options.ask Asks the person about a confidential file. See approvals.mjs.
 * @param {string[]} [options.keep] Folders the run made earlier, which are not taken apart again.
 * @param {string[]} [options.declined] Files the person already kept out.
 */
export async function organize(
  root,
  { emit, signal, sortBatch, ask, keep = [], declined: declinedBefore = [] },
) {
  const run = {
    root,
    emit,
    signal,
    sortBatch,
    keep,
    approvals: createApprovals(root, { ask, signal, declined: declinedBefore }),
    // Files that could not be read or moved, and why.
    stuck: new Map(),
    actionCount: 0,
  };

  emit({ type: 'phase', name: 'flatten' });
  await flatten(run, '');

  emit({ type: 'phase', name: 'sort' });
  await sortInRounds(run);

  const folders = await tidyFolders(run);
  const loose = new Set(await looseItems(root));
  const result = {
    folders,
    declined: [...run.approvals.declined].filter(name => loose.has(name)),
    stuck: [...run.stuck].map(([path, reason]) => ({ path, reason })),
  };
  emit({ type: 'done', ...result });
  return result;
}

// Moves everything inside this folder into the main folder. '' is the main folder itself.
async function flatten(run, folder) {
  const { root, keep, stuck } = run;

  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    const isInMainFolder = folder === '';
    const wasMadeByThisRun = isInMainFolder && keep.includes(entry.name);
    if (isFinderFile(entry.name) || wasMadeByThisRun) continue;

    const path = join(folder, entry.name);
    if (entry.isDirectory() && !(await isWhole(join(root, path)))) {
      await orLeaveBehind(run, path, () => flatten(run, path));
      const holdsStuckFile = [...stuck.keys()].some(item => inside(path, item));
      if (!holdsStuckFile) {
        await orLeaveBehind(run, path, () => act(run, 'remove_empty_subdirectory', { path }));
      }
    } else if (!isInMainFolder) {
      await orLeaveBehind(run, path, () => act(run, 'move_file', { path, directory: '.' }));
    }
  }
}

async function sortInRounds(run) {
  // All of them are looked up before the first question, so that a card can offer "all".
  for (const name of await looseItems(run.root)) {
    if (await confidentialReasonOrLeave(run, name)) run.approvals.addKnown(name);
  }

  let left = await itemsToSort(run);
  while (left.length > 0) {
    run.signal.throwIfAborted();
    await sortRound(run, left.slice(0, FILES_PER_ROUND));
    left = await itemsToSort(run);
  }
}

async function itemsToSort({ root, approvals, stuck }) {
  const loose = await looseItems(root);
  return loose.filter(name => !approvals.declined.has(name) && !stuck.has(name));
}

async function sortRound(run, names) {
  const { signal, stuck, approvals, sortBatch } = run;

  const confidential = [];
  for (const name of names) {
    if (await confidentialReasonOrLeave(run, name)) confidential.push(name);
  }
  const readable = names.filter(name => !stuck.has(name));
  if (readable.length === 0) return;

  const result = await sortBatch(readable, { confidential, approve: approvals.approve });
  signal.throwIfAborted();

  const stillLoose = new Set(await itemsToSort(run));
  const missed = readable.filter(name => stillLoose.has(name));

  if (result.status !== 'completed') {
    // Cut off, but it did get somewhere: what is left goes into the next round. If it moved nothing,
    // another round would most likely end the same way, and so on forever.
    const movedNothing = missed.length === readable.length;
    if (movedNothing) throw Error(`${result.reason} Your files are safe in the main folder.`);
    return;
  }

  // The model said it was done and still left these, so the app puts them away itself.
  for (const path of missed) await orLeaveBehind(run, path, () => putAwayMissed(run, path));
}

async function putAwayMissed(run, path) {
  if (await confidentialReason(join(run.root, path))) {
    const approved = await run.approvals.approve(path);
    if (approved) await act(run, 'move_to_confidential', { path });
    return;
  }
  await act(run, 'create_subdirectory', { name: FALLBACK_FOLDER });
  await act(run, 'move_file', { path, directory: FALLBACK_FOLDER });
}

// Counts what is in each folder, and removes the ones that stayed empty.
async function tidyFolders(run) {
  const folders = [];
  for (const entry of await readdir(run.root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;

    await orLeaveBehind(run, entry.name, async () => {
      const names = await readdir(join(run.root, entry.name));
      const count = names.filter(name => !isFinderFile(name)).length;
      if (count > 0) folders.push({ name: entry.name, count });
      else await act(run, 'remove_empty_subdirectory', { path: entry.name });
    });
  }
  return folders;
}

// One awkward file must not hold up the rest. Only a stop, or a record that can't be written, ends
// the run.
async function orLeaveBehind({ root, signal, stuck }, path, work) {
  try {
    return await work();
  } catch (error) {
    if (signal.aborted || error.fatal) throw error;
    // A file that is gone needs no mention. If even that can't be checked, it does.
    const isStillThere = await statOrNull(join(root, path)).catch(() => true);
    if (isStillThere) stuck.set(path, explain(error));
  }
}

const confidentialReasonOrLeave = (run, name) =>
  orLeaveBehind(run, name, () => confidentialReason(join(run.root, name)));

// Uses a tool the way the model would, so the page can show the app's own steps in the same way.
async function act(run, name, args) {
  const { root, emit, signal } = run;
  signal.throwIfAborted();

  const call = { type: 'tool', id: `app-${run.actionCount++}`, name, args };
  emit({ ...call, status: 'running' });
  try {
    const { moved } = await operations[name](root, args, signal);
    // Only a move has a new place to tell about.
    emit(moved ? { ...call, status: 'done', moved } : { ...call, status: 'done' });
  } catch (error) {
    emit({ ...call, status: 'failed', error: error.message });
    throw error;
  }
}
