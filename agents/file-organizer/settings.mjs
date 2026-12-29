// Where the app lives and what it may be told from outside. The choice of model is in agent/model.mjs.

import { join } from 'node:path';

export const APP_DIR = import.meta.dirname;

export const PORT = Number(process.env.PORT) || 4173;

// Holds saved preferences, past run history, and what the model was shown, including text from files.
// Deleting it removes all of that, and makes the app ask again.
export const STATE_DIR = process.env.STATE_DIR || join(APP_DIR, 'state');
