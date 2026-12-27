import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { count, createFeed, inWords, withFeed } from './feed.mjs';

const files = new Set(['beach.png', 'bill.pdf', 'letter.txt']); // a pretend folder
const feed = createFeed();
const tools = withFeed({ move_file: {
  description: 'Move one file into a folder.',
  input: { type: 'object', properties: { name: { type: 'string' }, folder: { type: 'string' } }, required: ['name', 'folder'] },
  run: async ({ name }) => {
    await new Promise(resolve => setTimeout(resolve, 400));
    if (!files.delete(name)) throw Error('there is no such file');
    return 'Moved.';
  },
} }, feed);

console.log('Watching from the start:');
feed.watch(event => console.log(`  ${inWords(event)}`));

const { answer } = await runAgent({
  model: chooseModel([
    [['move_file', { name: 'beach.png', folder: 'Photos' }], ['move_file', { name: 'bill.pdf', folder: 'Papers' }], ['move_file', { name: 'holiday.mov', folder: 'Videos' }]],
    'I moved beach.png and bill.pdf, but holiday.mov could not be moved because there is no such file.',
  ]),
  task: 'Move beach.png to Photos, bill.pdf to Papers and holiday.mov to Videos. Then sum up in one sentence.',
  tools,
});

console.log('\nSomeone who joins now sees the same story:');
feed.watch(event => { if (event.status !== 'started') console.log(`  ${inWords(event)}`); });
console.log(`\nWhat the model says:  ${answer}\nWhat the feed counts: ${count(feed.events, 'done', 'move_file')} moved, ${count(feed.events, 'failed', 'move_file')} failed`);
