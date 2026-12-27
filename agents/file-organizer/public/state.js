// What the page knows right now. Everything that more than one file needs to change is kept here.

export const state = {
  // What the app last told us: folders to suggest, past runs, saved preferences, the AI model, and
  // whether a run is going on.
  info: { places: [], runs: [], preferences: null, model: null },

  // The screen: 'home', 'look', 'run' or 'end'.
  view: 'home',

  // What is on the desk. See job.js.
  job: null,

  // False while the page catches up on what already happened. Until then nothing moves, and nothing
  // is read out or sent as an alert.
  live: false,
};
