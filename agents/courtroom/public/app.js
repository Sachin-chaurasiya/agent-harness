// The page of the courtroom: you bring a question, and watch two sides argue it in rooms of their
// own.
//
// Start here. The app (server.mjs) runs the case. This page only shows it: it follows one stream of
// events, and that is why a reload brings back the whole case.
//
// The three screens, in order:
//   start.js      ask a question, or watch the made-up case
//   case.js       the case, one event at a time
//   ruling.js     who won, and why
//
// Parts of the case:
//   rooms.js      the room of each side, with its searches, answers and thrown-out quotes
//   card.js       one quote, shown inside the text it came from
//   question.js   the bar that asks you to add something between the rounds
//   motion.js     everything that moves
//
// Shared by all of them:
//   state.js      what the page knows right now
//   api.js        asks the app to do something
//   page.js       small tools for building the page, switching screens and sending forms

import { showEvent } from './case.js';
import { find } from './page.js';
import { showStart } from './start.js';
import { state } from './state.js';

const events = new EventSource('/api/events');

events.onmessage = ({ data }) => showEvent(JSON.parse(data));

// The app first sends everything that already happened in the case, and then this event. So all
// before it is the past: shown at once, without motion or announcements.
events.addEventListener('live', ({ data }) => {
  state.setup = JSON.parse(data);
  const hasCase = Boolean(state.setup.key);
  // After a short break in the connection, the form may be half filled in. Then it is left alone.
  if (!hasCase && find('#start').hidden) showStart();
  state.live = true;
});

// The browser reconnects by itself. The app then sends what this page has missed.
events.onopen = () => {
  find('#offline').hidden = true;
};
events.onerror = () => {
  state.live = false;
  find('#offline').hidden = false;
};
