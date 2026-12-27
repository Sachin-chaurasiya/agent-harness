// Web search, as one function: a query and its goal go in, pages come out. https://docs.exa.ai/reference/search
const PROBLEMS = {
  401: 'The Exa key was not accepted. Check EXA_API_KEY in .env.',
  402: 'The Exa account has no credit left.',
  403: 'The Exa account may not use this search.',
};

export const exa = ({ key, fetch = globalThis.fetch }) => async ({ query, objective }, signal) => {
  const response = await fetch('https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key },
    // Short passages for the model to read, and the full text for the referee to check quotes against.
    body: JSON.stringify({ query, objective, type: 'auto', numResults: 5, contents: { highlights: { maxCharacters: 1500 }, text: { maxCharacters: 200_000 } } }),
    signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(signal ? [signal] : [])]),
  });
  // Trying again won't fix a key or an empty account, so these end the case.
  if (PROBLEMS[response.status]) throw Object.assign(Error(PROBLEMS[response.status]), { endsCase: true });
  if (!response.ok) throw Error(`The search did not work (${response.status}). Try again or change the query.`);
  const { results = [] } = await response.json();
  return results
    .filter(({ url, text }) => /^https?:\/\//.test(url) && text)
    .map(({ url, title, publishedDate, highlights = [], text }) => ({ url, title: title || url, published: publishedDate?.slice(0, 10), passages: highlights, text }));
};
