// Web search as one function: a query and its goal go in, pages come out.
// This is the only file that knows about Exa, so another search service would only need a new one here.
// https://docs.exa.ai/reference/search

const TIMEOUT_MS = 20_000;

// Trying again won't fix these, so they end the case instead of using up a side's searches.
const LASTING_PROBLEMS = {
  401: 'The Exa key was not accepted. Check EXA_API_KEY in .env.',
  402: 'The Exa account has no credit left.',
  403: 'The Exa account may not use this search.',
};

// Tests pass in their own fetch, so that they never reach the real service.
export function exa({ key, fetch = globalThis.fetch }) {
  return async function search({ query, objective }, signal) {
    const response = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({
        query,
        objective,
        type: 'auto',
        numResults: 5,
        contents: {
          // Short passages for the model to read. Every word it reads costs money.
          highlights: { maxCharacters: 1500 },
          // The full text for the referee, who has to find the quote on the page.
          text: { maxCharacters: 200_000 },
        },
      }),
      signal: AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), signal]),
    });

    checkResponse(response);
    const { results = [] } = await response.json();
    return results.filter(isUsable).map(toPage);
  };
}

function checkResponse({ ok, status }) {
  const lastingProblem = LASTING_PROBLEMS[status];
  if (lastingProblem) throw Object.assign(Error(lastingProblem), { endsCase: true });
  if (!ok) throw Error(`The search did not work (${status}). Try again or change the query.`);
}

// The page shows these addresses as links, and an address such as "javascript:..." would run code.
// Without text there is nothing to check a quote against.
const isUsable = ({ url, text }) => /^https?:\/\//.test(url) && text;

const toPage = ({ url, title, publishedDate, highlights = [], text }) => ({
  url,
  title: title || url,
  published: publishedDate?.slice(0, 10), // only the day, without the time
  passages: highlights,
  text,
});
