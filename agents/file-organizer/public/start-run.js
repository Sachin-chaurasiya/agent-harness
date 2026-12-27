// Starts or continues a run. What happens next arrives as events, which run.js shows.

import { askApp } from './api.js';
import { byId } from './page.js';
import { state } from './state.js';

export async function startRun(pressed) {
  pressed.textContent = 'Starting';
  await askApp('organize', { directory: state.job.root });
}

export async function continueRun(pressed, runId) {
  pressed.textContent = 'Starting';
  await askApp('organize', { resume: runId });
  // This button is also in the list of past runs, which would cover the desk.
  byId('drawer').close();
}
