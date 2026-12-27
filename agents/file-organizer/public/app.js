// The page of the file organizer: you pick a folder, look inside, and watch the run on a "desk".
//
// Start here. The app (server.mjs) does all the work and keeps the run. This page only shows it: it
// follows one stream of events, and that is why a reload picks up where the run was.
//
// The screens, in the order a person meets them:
//   home.js          choose a folder
//   look-inside.js   what is in it, before anything moves
//   run.js           a run in progress, one event at a time. progress.js writes the words at the top,
//                    and log.js the list beside the desk
//   card.js          the card that asks you something during a run
//   result.js        how the run ended, with compare.js (before and after) and undo.js
//   preferences.js   and past-runs.js, which open in the drawer at the side (drawer.js)
//
// The desk itself:
//   job.js           what is on the desk: every file, every folder, and where each file is now
//   desk.js          works out where every paper belongs, with grid.js for the pile
//   papers.js        draws the papers and sends them there
//   folders.js       draws the folders
//
// Shared by all of them:
//   state.js         what the page knows right now
//   api.js           asks the app to do something
//   screens.js       switches between the screens and writes the headline, facts and buttons
//   page.js          small tools for building the page, and for telling people what happened
//   words.js, paths.js and pace.js turn sizes, paths and speed into something to read
//
// The screens lead to one another, so some of these files import each other. That works because
// they only use each other after all of them have loaded.

import { updateInfo } from './api.js';
import { draw, paint } from './desk.js';
import { closeDrawerFromOutside } from './drawer.js';
import { goHome, lookInside, refreshHome, suggestFolders } from './home.js';
import { byId } from './page.js';
import { showPastRuns } from './past-runs.js';
import { showPreferences } from './preferences.js';
import { onEvent } from './run.js';
import { show } from './screens.js';
import { state } from './state.js';

// A short break in the connection is not worth a warning.
const OFFLINE_WARNING_AFTER_MS = 1200;
const RECONNECT_AFTER_MS = 2000;

listenToPerson();
followApp();

function listenToPerson() {
  byId('go-home').onclick = () => goHome().catch(() => {});
  byId('pick').onsubmit = event => {
    event.preventDefault();
    lookInside(byId('directory').value);
  };
  byId('directory').oninput = suggestFolders;

  byId('open-prefs').onclick = async () => {
    await updateInfo();
    showPreferences();
  };
  byId('open-runs').onclick = async () => {
    await updateInfo();
    showPastRuns();
  };
  byId('drawer').onclick = closeDrawerFromOutside;

  addEventListener('resize', draw);
  document.addEventListener('visibilitychange', draw);
}

let offlineTimer;

function followApp() {
  const source = new EventSource('/api/events');
  source.onmessage = message => onEvent(JSON.parse(message.data));

  // The app first sends everything that already happened in the current run, and then this event.
  source.addEventListener('live', message => {
    clearTimeout(offlineTimer);
    byId('offline').hidden = true;
    return caughtUp(JSON.parse(message.data).run);
  });

  source.onerror = () => {
    clearTimeout(offlineTimer);
    offlineTimer = setTimeout(showOffline, OFFLINE_WARNING_AFTER_MS);
    // The browser reconnects by itself, except when it has given up on the connection.
    if (source.readyState === EventSource.CLOSED) setTimeout(followApp, RECONNECT_AFTER_MS);
  };
}

async function caughtUp(currentRun) {
  // The app was restarted, so the run on this page is no longer going on.
  const lostItsRun = state.view === 'run' && currentRun !== state.job.run;
  if (lostItsRun) state.view = 'home';

  const isFirstTime = !state.live;
  await refreshHome().catch(() => {});
  if (state.view === 'home') show('home');
  else paint();

  // One frame later, so that what is already on the desk appears in place instead of flying in.
  if (isFirstTime) {
    requestAnimationFrame(() => {
      state.live = true;
    });
  }
}

function showOffline() {
  byId('offline').textContent =
    'The app has stopped running. Start it again with npm start. This page reconnects by itself, and files already moved stay where they are.';
  byId('offline').hidden = false;
}
