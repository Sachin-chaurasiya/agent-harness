// Starts a run, or continues one, and sees it through to its end.
//
// This is where the parts meet: files/organize.mjs decides what happens to the files, agent/ lets the
// model sort them, undo/ keeps the record, and the page shows it all.

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { searchMemory } from '../agent/memory.mjs';
import { createPreferences } from '../agent/preferences.mjs';
import { sortBatch } from '../agent/sort-batch.mjs';
import { endRecord, recordWith } from '../files/current-record.mjs';
import { organize } from '../files/organize.mjs';
import { STATE_DIR } from '../settings.mjs';
import { runStore } from '../undo/runs.mjs';
import { showCard } from './cards.mjs';
import { summarizeFolder } from './folder-summary.mjs';
import { createRun, setCurrentRun } from './live-run.mjs';
import { release } from './one-at-a-time.mjs';

export const runs = runStore(join(STATE_DIR, 'runs'));

/**
 * The caller must hold the lock (one-at-a-time.mjs). It is released here when the run ends.
 *
 * @param {string} root
 * @param {string} [resumeId] The run to continue. Leave it out to start a new one.
 * @returns {Promise<{ run: string }>} The id of the run, as soon as it has started.
 */
export async function startRun(root, resumeId) {
  const earlier = resumeId ? await runs.resume(resumeId) : undefined;
  const run = createRun(resumeId ?? newRunId(), root);
  const before = await summarizeFolder(root);

  setCurrentRun(run);
  run.emit({ type: 'start', run: run.id, ...before, kept: earlier?.keep ?? [] });

  // Not awaited: the page follows along through /api/events.
  carryOut(run, earlier);
  return { run: run.id };
}

const newRunId = () => `${Date.now()}-${randomUUID().slice(0, 8)}`;

async function carryOut(run, earlier) {
  const { emit, stop } = run;
  let writeNote;
  let status;
  let result = {};

  try {
    const preferences = createPreferences(({ question, options }) =>
      showCard({ type: 'question', question, options }, options, run),
    );
    // Before anything moves, so a model that doesn't answer costs the person nothing.
    await searchMemory({ preferences, signal: stop.signal });

    writeNote = earlier ? earlier.write : await runs.start(run.id, run.root);
    if (earlier) await writeNote({ op: 'resume' });
    recordWith(writeNote);
    result = await organize(run.root, organizeOptions(run, earlier, preferences));
    status = 'done';
  } catch (error) {
    status = stop.signal.aborted ? 'stopped' : 'error';
    // Tells the page whether any file can have moved. Without a record, none has.
    const moved = Boolean(writeNote);
    if (status === 'error') {
      console.error(error);
      emit({ type: status, message: error.message, moved });
    } else {
      emit({ type: status, moved });
    }
  } finally {
    // First of all: work that is still going on must not move anything from here on.
    endRecord();
    const seconds = Math.round((Date.now() - run.events[0].at) / 1000);
    await writeNote?.({ op: 'end', status, seconds, folders: result.folders }).catch(error =>
      console.error(error),
    );
    // Before the page hears that it is over, or a quick click on Undo would find the app busy.
    release();
    emit({ type: 'end' });
  }
}

function organizeOptions(run, earlier, preferences) {
  const { root, emit, stop } = run;
  const { signal } = stop;

  return {
    emit,
    signal,
    keep: earlier?.keep,
    declined: earlier?.declined,
    ask(card) {
      // "All" only means something if there are others.
      const answers = card.others.length > 0 ? [true, false, 'all'] : [true, false];
      return showCard({ type: 'approval', ...card }, answers, run);
    },
    sortBatch: (names, { confidential, approve }) =>
      sortBatch({ root, names, confidential, approve, preferences }, { emit, signal }),
  };
}
