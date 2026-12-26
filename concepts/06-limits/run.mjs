import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { inRounds, withBudget } from './limits.mjs';

const names = ['beach.png', 'bill.pdf', 'cat.png', 'demo.mp3', 'hike.png', 'invoice.pdf', 'jingle.mp3', 'memo.mp3', 'receipt.pdf', 'ringtone.mp3', 'sunset.png', 'tax.pdf'];
const folderFor = name => ({ png: 'Photos', pdf: 'Papers', mp3: 'Music' })[name.split('.')[1]];
const loose = new Set(names); // a pretend folder

const tools = { move_file: {
  description: 'Move one file into a folder.',
  input: { type: 'object', properties: { name: { type: 'string' }, folder: { type: 'string' } }, required: ['name', 'folder'] },
  run: ({ name }) => { if (!loose.delete(name)) throw Error('No such file.'); return 'Moved.'; },
} };

const batches = [names.slice(0, 5), names.slice(5, 10), names.slice(10)];
const model = withBudget(chooseModel(batches.map(batch => batch.map(name => ['move_file', { name, folder: folderFor(name) }]))), 20_000);

const result = await inRounds({
  left: () => [...loose],
  size: 5,
  work: async (batch, round) => {
    // One step is just enough to act, never enough to say "done". Every round is cut off on purpose.
    const { finished, reason } = await runAgent({ model, tools, maxSteps: 1, task: `Sort these files into Photos, Papers and Music. Move them all at once: ${batch.join(', ')}` });
    console.log(`Round ${round}: ${batch.length} files given. The run says finished: ${finished} (${reason}). Really left: ${loose.size}`);
  },
});
console.log(`\nAll sorted: ${result.done}, in ${result.rounds} rounds. Tokens used: ${model.used || 'none, no real model was asked'}`);
