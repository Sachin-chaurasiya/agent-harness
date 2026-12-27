// What one side can do in a round: search, hand in a point and, in round 2, answer the other side.
//
// The tools do the counting. A model that is only told "you have 3 searches" may still try a fourth.

import { LIMITS, MAX_CHARACTERS } from './limits.mjs';
import { checkQuote } from './referee.mjs';
import { object, text } from './schema.mjs';

// Returns the tools, and a function that tells whether the side has anything left to do with them.
export function createSideTools(courtCase, side, opponent, round) {
  // A copy, because the tools count down from it.
  const left = { ...LIMITS[round] };
  const usedEverything = () => left.searches === 0 && left.points === 0;

  const tools = {
    search: searchTool(courtCase, side, left),
    hand_in_point: handInPointTool(courtCase, side, left),
  };
  if (round === 1) return { tools, isDone: usedEverything };

  const unanswered = new Set(opponent.pointsBeforeRound.map(point => point.id));
  if (courtCase.fact) unanswered.add('fact');

  return {
    tools: { ...tools, answer: answerTool(courtCase, side, unanswered) },
    isDone: () => usedEverything() && unanswered.size === 0,
  };
}

function searchTool({ search, feed, signal, failure }, side, left) {
  const report = event => feed.add({ type: 'search', side: side.letter, ...event });

  return {
    description: `Search the web. You have ${left.searches} searches in this round. Describe the page you hope to find in a full sentence.`,
    input: object({
      query: text(),
      // Exa ranks pages by this goal too, and recommends this wording:
      // https://exa.ai/docs/search/best-practices
      objective: text(
        'Goal for this search turn; say which documents should rank first, which should be excluded, and what specific facts or figures to pull from them.',
      ),
    }),

    async run({ query, objective }) {
      if (left.searches < 1) throw Error('You have no searches left in this round.');
      // Counted before searching, so a search that fails can't be repeated forever.
      left.searches--;
      report({ query, status: 'started' });

      try {
        const found = await search({ query: String(query), objective }, signal);
        side.searches.worked++;
        report({ query, status: 'done', pages: found.length });
        return { searches_left: left.searches, pages: found.map(page => keepPage(side, page)) };
      } catch (error) {
        side.searches.failed++;
        // Some problems, such as a refused key, won't go away. Then the whole case ends.
        if (error.endsCase) failure.abort(error);
        report({ query, status: 'failed', reason: error.message });
        throw error;
      }
    },
  };
}

// The side reads only short passages, which keeps the cost down. The full page stays here, so the
// referee can check a quote against it.
function keepPage(side, page) {
  side.pages.push(page);
  return {
    page: side.pages.length,
    url: page.url,
    title: page.title,
    published: page.published,
    passages: page.passages,
  };
}

function handInPointTool({ feed }, side, left) {
  return {
    description: `Hand in one point for your side. You have ${left.points} in this round. A point that is thrown out does not count.`,
    input: object({
      claim: text('What this shows, in one sentence.'),
      page: { type: 'integer', description: 'The page number from your search results.' },
      quote: text('Copied word for word from that page.'),
    }),

    run({ claim, page, quote }) {
      if (left.points < 1) throw Error('You have no points left in this round.');

      try {
        const point = createPoint(side, { claim, pageNumber: page, quote });
        side.points.push(point);
        left.points--;
        feed.add({ type: 'accepted', side: side.letter, ...point });
        return { accepted: point.id, points_left: left.points };
      } catch (error) {
        // People see this in the feed. The error also goes back to the side, so it can fix its quote.
        feed.add({ type: 'thrown out', side: side.letter, claim, quote, reason: error.message });
        throw error;
      }
    },
  };
}

function createPoint(side, { claim, pageNumber, quote }) {
  const page = side.pages[pageNumber - 1];
  if (!page) throw Error(`You were never given a page ${pageNumber}.`);

  const checked = checkQuote(quote, page.text);

  // One finding, quoted twice in slightly different lengths, would look like two pieces of evidence.
  const alreadyUsed = side.points.some(
    point => point.quote.includes(checked.quote) || checked.quote.includes(point.quote),
  );
  if (alreadyUsed) throw Error('You already used this quote.');

  return {
    id: `${side.letter}${side.points.length + 1}`,
    claim: String(claim).slice(0, MAX_CHARACTERS.claim),
    // The page's own words, not the copy the model made of them.
    quote: checked.quote,
    context: checked.context,
    url: page.url,
    title: page.title,
    published: page.published,
  };
}

function answerTool({ feed }, side, unanswered) {
  return {
    description: 'Answer one point of the other side, or the new fact, in at most three sentences.',
    input: object({
      to: text('The id of the point, such as "B1", or "fact".'),
      answer: text(),
    }),

    run({ to, answer }) {
      // Also stops a second answer to the same point, which would give one side the last word twice.
      if (!unanswered.delete(to)) {
        throw Error(
          unanswered.size > 0
            ? `You can still answer: ${[...unanswered].join(', ')}.`
            : 'There is nothing left to answer.',
        );
      }

      const given = { to, answer: String(answer).slice(0, MAX_CHARACTERS.answer) };
      side.answers.push(given);
      feed.add({ type: 'answer', side: side.letter, ...given });
      return { still_to_answer: [...unanswered] };
    },
  };
}
