// Asks the app to do something. If it refuses, the error says why, in words for the person.

export async function askApp(action, body = {}) {
  let response;
  try {
    response = await fetch(`/api/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw Error('The app has stopped. Start it again with npm start.');
  }
  if (response.ok) return;
  const { error } = await response.json();
  throw Error(error);
}
