// How long sorting takes. It is measured from real runs on this computer, without the time spent
// waiting for an answer from a person.

import { countSorted } from './job.js';
import { state } from './state.js';

const FIRST_GUESS_IN_SECONDS = 1.5;
// With fewer files than this, one slow step would throw the estimate off.
const FEWEST_FILES_TO_MEASURE = 10;

// Seconds per file in the last measured run. The browser may refuse to store anything, and then the
// first guess has to do.
export function usualPace() {
  try {
    return Number(localStorage.getItem('pace')) || FIRST_GUESS_IN_SECONDS;
  } catch {
    return FIRST_GUESS_IN_SECONDS;
  }
}

export function rememberPace() {
  const pace = measuredPace();
  if (!pace) return;
  try {
    localStorage.setItem('pace', pace.toFixed(2));
  } catch {
    // Not stored, so the next estimate is a guess again.
  }
}

// Seconds per file in this run, or 0 while there is too little to go by.
export function measuredPace() {
  const { job } = state;
  // A continued run starts with files that an earlier run put away.
  const sortedInThisRun = countSorted(job) - job.sortedBefore;
  if (sortedInThisRun < FEWEST_FILES_TO_MEASURE) return 0;
  return job.secondsSorting / sortedInThisRun;
}

// Uses the time written on each event, not the clock of this page, so a reload measures the same.
export function countTime(event) {
  const { job } = state;
  const wasSorting = job.phase === 'sort' && !job.card;
  if (wasSorting && job.lastEventAt) {
    job.secondsSorting += (event.at - job.lastEventAt) / 1000;
  }
  job.lastEventAt = event.at;
}
