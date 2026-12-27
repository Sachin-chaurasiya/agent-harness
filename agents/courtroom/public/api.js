// Asks the app to do something. The app answers only with "yes" or with a problem. What happens
// next arrives as events. See app.js.

export async function askApp(name, body = {}) {
  const response = await fetch(`/api/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const answer = await response.json();
  if (!response.ok) throw Error(answer.error);
}

export function describeProblem(error) {
  // The browser reports a TypeError when it could not reach the app at all.
  if (error instanceof TypeError) {
    return 'The app can’t be reached. Check that it is still running.';
  }
  return error.message;
}
