// Lesson 6, in two parts. First a pretend model never stops asking, until its budget is spent. Then
// twelve files are sorted in rounds of five, and every run is cut off on purpose. Compare what each
// run says about being finished with how many files are really left.

import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { inRounds, withBudget } from './limits.mjs';

await showBudget();

const MAX_TOKENS = 20_000;
const FILES_PER_ROUND = 5;

const FOLDERS = { png: 'Photos', pdf: 'Papers', mp3: 'Music' };
const fileNames = [
  'beach.png',
  'bill.pdf',
  'cat.png',
  'demo.mp3',
  'hike.png',
  'invoice.pdf',
  'jingle.mp3',
  'memo.mp3',
  'receipt.pdf',
  'ringtone.mp3',
  'sunset.png',
  'tax.pdf',
];

// A pretend folder. A file that has been moved is no longer loose.
const looseFiles = new Set(fileNames);

const tools = {
  move_file: {
    description: 'Move one file into a folder.',
    input: {
      type: 'object',
      properties: { name: { type: 'string' }, folder: { type: 'string' } },
      required: ['name', 'folder'],
    },
    run: ({ name }) => {
      const wasThere = looseFiles.delete(name);
      if (!wasThere) throw Error('No such file.');
      return 'Moved.';
    },
  },
};

// What the stand-in says when there is no key: one reply per round, which moves every file in it.
const moveAll = names =>
  names.map(name => {
    const [, ending] = name.split('.');
    return ['move_file', { name, folder: FOLDERS[ending] }];
  });
const preparedReplies = [
  moveAll(fileNames.slice(0, 5)),
  moveAll(fileNames.slice(5, 10)),
  moveAll(fileNames.slice(10)),
];

// One budget for all rounds together, because the bill is for the whole job.
const model = withBudget(chooseModel(preparedReplies), MAX_TOKENS);

async function sortFiles(names, round) {
  const { finished, reason } = await runAgent({
    model,
    tools,
    task: `Sort these files into Photos, Papers and Music. Move them all at once: ${names.join(', ')}`,
    // One step is just enough to act, never enough to say "done". Every round is cut off on purpose.
    maxSteps: 1,
  });
  console.log(
    `Round ${round}: ${names.length} files given. The run says finished: ${finished} (${reason}). Really left: ${looseFiles.size}`,
  );
}

const result = await inRounds({
  left: () => [...looseFiles],
  work: sortFiles,
  size: FILES_PER_ROUND,
});

console.log(
  `\nAll sorted: ${result.done}, in ${result.rounds} rounds. Tokens used: ${model.used || 'none, no real model was asked'}`,
);

// It has far more steps than it can pay for, so here the budget is what ends the run.
async function showBudget() {
  const budget = 5000;
  const neverStops = async () => ({
    stop_reason: 'tool_use',
    content: [{ type: 'tool_use', id: 'again', name: 'look', input: {} }],
    usage: { input_tokens: 900, output_tokens: 100 },
  });
  const limitedModel = withBudget(neverStops, budget);
  const look = {
    description: 'Look again.',
    input: { type: 'object', properties: {} },
    run: () => 'Nothing new.',
  };

  const { finished, reason } = await runAgent({
    model: limitedModel,
    tools: { look },
    task: 'Look until something changes.',
    maxSteps: 1000,
  });
  console.log(`A pretend model that never stops, with a budget of ${budget} tokens:`);
  console.log(`  It used ${limitedModel.used}. The run says finished: ${finished} (${reason}).\n`);
}
