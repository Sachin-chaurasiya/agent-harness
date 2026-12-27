// The top of the desk during a run: what is going on, how much is left, and the button to stop.

import { askApp } from './api.js';
import { countSorted, countUnsorted } from './job.js';
import { measuredPace } from './pace.js';
import { button, byId, canOfferAlerts } from './page.js';
import { writeStatus } from './screens.js';
import { state } from './state.js';
import { plural, roughTime } from './words.js';

export function writeProgress() {
  const { job } = state;
  const unsorted = countUnsorted(job);
  const isSorting = job.phase === 'sort' && !job.card && unsorted > 0;

  // A bar with a maximum of 0 is not allowed.
  byId('progress').max = job.fileCount || 1;
  byId('progress').value = countSorted(job);
  const pace = isSorting ? measuredPace() : 0;
  byId('left').textContent = pace ? `${roughTime(unsorted * pace)} left` : '';

  const headline = progressHeadline(unsorted);
  const detail = progressDetail();
  const actions = runButtons();

  // Writing everything again would take the focus away from a button. So if the headline still
  // fits, only the detail changes.
  const isUpToDate =
    byId('actions').contains(job.stopButton) && byId('headline').textContent === headline;
  if (isUpToDate) byId('detail').textContent = detail;
  else writeStatus({ headline, detail, actions, title: progressTitle(unsorted) });
}

function progressHeadline(unsorted) {
  const { card, phase } = state.job;
  if (card) return 'Waiting for you';
  if (!phase) return 'Checking the AI is ready';
  if (phase === 'flatten') return 'Emptying the old folders';
  if (unsorted > 0) return `${plural(unsorted, 'file')} left to sort`;
  return 'Finishing up';
}

function progressDetail() {
  const { card, phase, doing } = state.job;
  if (card) return 'Nothing moves until you answer.';
  if (!phase) return 'Nothing has moved yet.';
  return doing ?? '';
}

// The title of the browser tab, for someone who is doing something else.
function progressTitle(unsorted) {
  const { card, phase } = state.job;
  if (card) return 'Waiting for you';
  if (phase === 'sort' && unsorted > 0) return `${unsorted} left`;
  return 'Working';
}

// The same buttons are used for the whole run, so they keep the focus and what they say.
function runButtons() {
  const { job } = state;
  job.stopButton ??= button('Stop', stopRun);
  job.alertButton ??= button('Alert me when it needs me', allowAlerts);
  // A button is switched on again after its action, but stopping takes a while longer.
  if (job.isStopping) job.stopButton.disabled = true;
  return canOfferAlerts() ? [job.stopButton, job.alertButton] : [job.stopButton];
}

async function stopRun(pressed) {
  pressed.textContent = 'Stopping';
  state.job.isStopping = true;
  await askApp('stop');
}

async function allowAlerts() {
  await Notification.requestPermission();
  state.job.alertButton.remove();
  writeProgress();
}
