// The judge reads the evidence twice, once in each order, and both readings have to agree.
//
// Why twice: a judge favors the side it reads first. On the same evidence, one side won 20 times out
// of 20 when it was read first, and 7 out of 20 when it was read second.

import { runAgent } from '../../concepts/01-agent-loop/agent.mjs';
import { withBudget } from '../../concepts/06-limits/limits.mjs';
import { LIMITS } from './limits.mjs';
import { endWhenDone } from './model-guards.mjs';
import { JUDGE_INSTRUCTIONS, judgeTask } from './prompts.mjs';
import { checkRuling } from './referee.mjs';
import { object, text } from './schema.mjs';

// Returns the ruling, or nothing if either reading ended without a valid one.
export async function judgeCase(courtCase, model, notes) {
  const [sideA, sideB] = courtCase.sides;
  const limitedModel = withBudget(model, LIMITS.tokens);
  const readings = await Promise.all([
    readEvidence(courtCase, limitedModel, [sideA, sideB], notes),
    readEvidence(courtCase, limitedModel, [sideB, sideA], notes),
  ]);
  return combineReadings(...readings);
}

async function readEvidence({ decision, fact, sides, feed }, model, sidesInOrder, notes) {
  const evidence = sides.flatMap(side => side.points);
  let ruling;
  let refusedRulings = 0;

  const rule = {
    description: 'Give your ruling.',
    input: RULING_FORM,
    run(input) {
      try {
        ruling = checkRuling(input, evidence);
        return 'The ruling stands.';
      } catch (error) {
        refusedRulings++;
        feed.add({ type: 'ruling refused', reason: error.message });
        throw error;
      }
    },
  };

  const isDone = () => Boolean(ruling) || refusedRulings >= LIMITS.refusedRulings;
  const task = judgeTask({ decision, fact }, sidesInOrder, notes);
  const ask = taskText =>
    runAgent({
      model: endWhenDone(model, isDone),
      system: JUDGE_INSTRUCTIONS,
      task: taskText,
      tools: { rule },
      maxSteps: LIMITS.judgeSteps,
    });

  await ask(task);
  // A judge sometimes only writes its opinion. We can't check that, so it gets one reminder.
  if (!isDone()) await ask(`${task}\n\nYou must give your ruling with the rule tool.`);
  return ruling;
}

// Two readings that disagree mean the evidence doesn't settle it, however sure each one sounds.
function combineReadings(readingA, readingB) {
  if (!readingA || !readingB) return undefined;
  if (readingA.winner === readingB.winner) return readingA;

  // If one of them already said "unclear", it has thought about what is missing. Prefer its words.
  const unclearReading = [readingA, readingB].find(({ winner }) => winner === 'unclear');
  const reasonsOnlyInB = readingB.reasons.filter(
    ({ point }) => !readingA.reasons.some(reason => reason.point === point),
  );

  return {
    winner: 'unclear',
    still_unclear: (unclearReading ?? readingA).still_unclear,
    // What would change a ruling for A or B says nothing about this one, so then it is left out.
    would_change_it: unclearReading?.would_change_it,
    summary:
      'The judge read the same evidence twice, starting with a different side each time, and did not reach the same ruling. So the evidence does not settle this.',
    reasons: [...readingA.reasons, ...reasonsOnlyInB],
    // Both are kept, so that people can see how the two readings differ.
    readings: [
      { first: 'A', winner: readingA.winner, summary: readingA.summary },
      { first: 'B', winner: readingB.winner, summary: readingB.summary },
    ],
  };
}

const RULING_FORM = object({
  winner: { type: 'string', enum: ['A', 'B', 'unclear'] },
  summary: text('What this person should do and why, in two or three sentences.'),
  reasons: {
    type: 'array',
    items: object({
      point: text('The id of an accepted point, such as "A1".'),
      why: text('Why it matters here, in one sentence.'),
    }),
  },
  would_change_it: text('What would change this ruling, in one sentence.'),
  still_unclear: text('What the evidence does not settle, in one sentence.'),
});
