// Asks the app to do something, and gets its answer. What happens during a run arrives another way,
// as events. See app.js.

import { state } from './state.js';

export async function askApp(name, body = {}) {
  let response;
  try {
    response = await fetch(`/api/${name}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw Error('The app is not answering. Check that it is still running.');
  }

  const answer = await response
    .json()
    .catch(() => ({ error: `The app answered with an error (${response.status}).` }));
  if (!response.ok) throw Error(answer.error);
  return answer;
}

// Old information is better than an error here, so a failed request keeps what we had.
export async function updateInfo() {
  state.info = await askApp('home').catch(() => state.info);
}
