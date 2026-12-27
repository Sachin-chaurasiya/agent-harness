// A small courtroom for the tests: one web page, prepared replies, and no waiting.

import { createFeed } from '../../concepts/08-showing-work/feed.mjs';
import { scripted } from '../../concepts/model.mjs';
import { runCase } from './court.mjs';

export const REAL_QUOTE = 'Our releases became slower for a whole year after the change';
export const INVENTED_QUOTE = 'Everyone who tried this was happier within a week';

export const PAGE = {
  url: 'https://example.com/a',
  title: 'A year later',
  passages: [REAL_QUOTE],
  text: `We tried it. ${REAL_QUOTE}. Then it got better.`,
};

// What a model can ask for, in the form that scripted() from concepts/model.mjs expects.
export const search = ['search', { query: 'teams that did it' }];

export const point = (quote = REAL_QUOTE, page = 1) => [
  'hand_in_point',
  { claim: 'It is slow at first', page, quote },
];

export const rule = (winner, ...pointIds) => [
  'rule',
  {
    winner,
    summary: 'Do it.',
    reasons: pointIds.map(id => ({ point: id, why: 'It fits.' })),
    would_change_it: '-',
    still_unclear: '-',
  },
];

// A side that says nothing in both rounds, and one that brings a single good point.
export const SILENT_SIDE = ['Nothing.', 'Nothing.'];
export const SIDE_WITH_ONE_POINT = [[search], [point()], 'Done.', 'Done.'];

// Runs one case. Replies are a list, or a function when a test needs a model that misbehaves.
export async function holdCase({
  A = SILENT_SIDE,
  B = SILENT_SIDE,
  judge = [[rule('A', 'A1')]],
  ...otherOptions
} = {}) {
  const models = { A: toModel(A), B: toModel(B), judge: createJudge(judge) };
  const feed = createFeed();

  const result = await runCase({
    question: 'Split it?',
    sides: ['Split', 'Keep'],
    models,
    feed,
    search: async () => [PAGE],
    wait: 0,
    ...otherOptions,
  });

  return {
    ...result,
    models,
    events: feed.events,
    eventsOf: type => feed.events.filter(event => event.type === type),
  };
}

const toModel = replies => (typeof replies === 'function' ? replies : scripted(replies));

// The judge reads the evidence twice, at the same time. Each reading gets the same replies, or its own
// when they are given as { A: replies, B: replies }, by the side it reads first.
function createJudge(replies) {
  const readings = {};

  const model = request => {
    const first = sideReadFirst(request);
    readings[first] ??= scripted(Array.isArray(replies) ? replies : replies[first]);
    model.requests.push(structuredClone(request));
    return readings[first](request);
  };
  model.requests = [];
  return model;
}

export function sideReadFirst(request) {
  const task = request.messages[0].content;
  return task.indexOf('Side A argues') < task.indexOf('Side B argues') ? 'A' : 'B';
}

// Everything a model was ever shown, as one text to search in.
export const everythingSent = model => JSON.stringify(model.requests);

// One reply that asks for tools, for the models that scripted() can't play.
export const toolReply = (calls, { id = 'call', usedTokens = 0 } = {}) => ({
  stop_reason: 'tool_use',
  usage: { input_tokens: usedTokens },
  content: calls.map(([name, input], index) => ({
    type: 'tool_use',
    id: `${id}-${index}`,
    name,
    input,
  })),
});
