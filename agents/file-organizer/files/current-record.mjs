// The record that the current run writes its changes to.
//
// Every change is handed to `record` before it is made, which is what makes undo possible. There is
// only one, because runs never overlap. What a record looks like on disk is in undo/run-record.mjs.

import { explain } from './explain.mjs';

const recordNothing = async () => {};

// Whoever imports this always sees the newest value. Work that has begun should hold on to the one it
// began with, so that its notes stay together in one record.
export let record = recordNothing;

// Pass the function that writes a note, or null to stop recording.
export function recordWith(writeNote) {
  if (!writeNote) {
    record = recordNothing;
    return;
  }
  record = entry =>
    writeNote(entry).catch(error => {
      throw cannotRecord(error);
    });
}

// Refuses every change from now on, so that work still going on after a stop can't move a file
// without a note.
export function endRecord() {
  recordWith(async () => {
    throw Error('this run has ended');
  });
}

function cannotRecord(cause) {
  const error = Error(
    `The record that makes undo possible could not be written (${explain(cause)}).`,
  );
  // Tells the callers to end the run. Other problems with one file only leave that file behind.
  error.fatal = true;
  return error;
}
