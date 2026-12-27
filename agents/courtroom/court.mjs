// One case, from the question to the ruling. Start reading at runCase.
//
//   round 1  ->  you may add a fact  ->  round 2  ->  the judge
//
// Who does what:
//   side-tools.mjs    what a side can do, and how much of it
//   referee.mjs       checks every quote and every ruling, without AI
//   judge.mjs         reads the evidence twice and rules
//   prompts.mjs       what the sides and the judge are told
//   model-guards.mjs  one retry, stopping, and no needless last request
//   limits.mjs        every limit in one place

import { runAgent } from '../../concepts/01-agent-loop/agent.mjs';
import { withBudget } from '../../concepts/06-limits/limits.mjs';
import { judgeCase } from './judge.mjs';
import { LIMITS, MAX_CHARACTERS } from './limits.mjs';
import { endWhenDone, withRetry } from './model-guards.mjs';
import { SIDE_INSTRUCTIONS, sideTask } from './prompts.mjs';
import { createSideTools } from './side-tools.mjs';

/**
 * @param {object} options
 * @param {string} options.question
 * @param {string[]} options.sides The two possible answers. The first is argued by A, the second by B.
 * @param {string} [options.situation] What matters about the person who has to decide.
 * @param {{ A: Function, B: Function, judge: Function }} options.models
 * @param {Function} options.search Finds web pages. See exa.mjs.
 * @param {object} options.feed Receives everything that happens, for the terminal or the page.
 * @param {Function} [options.askPerson] Asks for a fact between the rounds.
 * @param {AbortSignal} [options.signal] Stops the case.
 * @param {number} [options.wait] Milliseconds before a failed request is tried again.
 * @returns {Promise<{ outcome: string, ruling?: object, reason?: string }>}
 */
export async function runCase({
  question,
  sides,
  situation = '',
  models,
  search,
  feed,
  askPerson = async () => '',
  signal: stoppedByPerson = new AbortController().signal,
  wait = 2000,
}) {
  // A case can end early because a person stops it or because something fails. Everything listens to
  // both through one signal, and the two are told apart only at the end.
  const failure = new AbortController();
  const signal = AbortSignal.any([stoppedByPerson, failure.signal]);

  const usage = { input: 0, output: 0 };
  const guard = model => withRetry(model, { signal, usage, wait });

  const courtCase = {
    decision: { question, situation },
    fact: '',
    sides: [createSide('A', sides[0], guard(models.A)), createSide('B', sides[1], guard(models.B))],
    search,
    feed,
    signal,
    failure,
  };

  const end = result => {
    feed.add({ type: 'ended', usage, ...result });
    return result;
  };

  feed.add({ type: 'opened', question, sides, situation });
  try {
    await playRound(courtCase, 1);
    courtCase.fact = await hearFromPerson(courtCase, askPerson);
    await playRound(courtCase, 2);
    return end(await decide(courtCase, guard(models.judge)));
  } catch (error) {
    // Does nothing if a failure was already reported. The first one is the cause, so it is the one shown.
    failure.abort(error);
    if (stoppedByPerson.aborted) return end({ outcome: 'stopped' });
    return end({ outcome: 'failed', reason: failure.signal.reason.message });
  }
}

const createSide = (letter, name, model) => ({
  letter,
  name,
  // One budget for the whole case, so what is saved in round 1 can be used in round 2.
  model: withBudget(model, LIMITS.tokens),
  pages: [],
  points: [],
  pointsBeforeRound: [],
  answers: [],
  searches: { worked: 0, failed: 0 },
  // Why the side had to stop early, if it did.
  cutShortBy: null,
});

async function playRound(courtCase, round) {
  const { sides, feed } = courtCase;
  feed.add({ type: 'round', round });

  // Both sides work at the same time. Fixing now what each may see of the other keeps it fair:
  // otherwise the slower side could answer points that the faster one has only just made.
  for (const side of sides) side.pointsBeforeRound = [...side.points];

  const [sideA, sideB] = sides;
  await Promise.all([argue(courtCase, sideA, sideB, round), argue(courtCase, sideB, sideA, round)]);
}

async function argue(courtCase, side, opponent, round) {
  const { feed, signal, failure } = courtCase;
  const { tools, isDone } = createSideTools(courtCase, side, opponent, round);

  const result = await runAgent({
    model: endWhenDone(side.model, isDone),
    system: SIDE_INSTRUCTIONS,
    task: sideTask(courtCase, side, opponent, round),
    tools,
    maxSteps: LIMITS.steps,
  }).catch(error => {
    // Without this side there can be no fair ruling, so the other one should stop spending money.
    failure.abort(error);
    throw error;
  });
  // The loop treats a failed tool as news for the model, so a case that has ended can still get here.
  signal.throwIfAborted();
  feed.add({ type: 'round over', side: side.letter });

  if (result.finished) return;
  if (result.reason === 'refusal') throw Error(`The AI declined to argue for "${side.name}".`);
  side.cutShortBy = result.reason;
  feed.add({ type: 'cut short', side: side.letter, reason: result.reason });
}

async function hearFromPerson({ feed, signal }, askPerson) {
  const answer = (await askPerson(signal)) ?? '';
  // The person may have stopped the case instead of answering.
  signal.throwIfAborted();

  const fact = String(answer).trim().slice(0, MAX_CHARACTERS.fact);
  if (fact) feed.add({ type: 'fact', fact });
  return fact;
}

async function decide(courtCase, judgeModel) {
  const { sides, feed } = courtCase;

  const silent = lettersOf(sides.filter(side => courtCase.fact && !hasAnsweredFact(side)));
  for (const letter of silent) feed.add({ type: 'silent', side: letter });

  if (sides.every(side => side.points.length === 0)) return { outcome: 'no evidence' };

  const shutOut = sides.find(hadNoFairChance);
  if (shutOut) return { outcome: 'failed', reason: whyNoFairChance(shutOut) };

  feed.add({ type: 'judging' });
  const cut = lettersOf(sides.filter(side => side.cutShortBy));
  const ruling = await judgeCase(courtCase, judgeModel, { silent, cut });
  if (!ruling) return { outcome: 'no ruling' };
  return { outcome: 'ruled', ruling: { ...ruling, silent, cut } };
}

const lettersOf = sides => sides.map(side => side.letter);

const hasAnsweredFact = side => side.answers.some(answer => answer.to === 'fact');

// Having no evidence is a fair reason to lose. Never having had the chance to find any is not.
function hadNoFairChance(side) {
  const hasNoEvidence = side.points.length === 0;
  const everySearchFailed = side.searches.failed > 0 && side.searches.worked === 0;
  return hasNoEvidence && (side.cutShortBy !== null || everySearchFailed);
}

function whyNoFairChance(side) {
  const problem = side.cutShortBy ? 'reached its limit' : 'could not search the web';
  return `"${side.name}" ${problem} before it had any evidence, so a ruling would not be fair.`;
}
