import { readdir, readFile } from 'node:fs/promises';
import { chooseModel } from '../model.mjs';
import { runAgent } from './agent.mjs';

const here = new URL('.', import.meta.url);

const tools = {
  list_files: {
    description: 'List the files in the lesson folder.',
    input: { type: 'object', properties: {} },
    run: () => readdir(here),
  },
  read_file: {
    description: 'Read one file in the lesson folder.',
    input: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    run: async ({ name }) => {
      if (!(await readdir(here)).includes(name)) throw Error('No such file. Use list_files first.');
      return readFile(new URL(name, here), 'utf8');
    },
  },
};

const result = await runAgent({
  model: chooseModel([
    [['list_files', {}]],
    [['read_file', { name: 'agent.mjs' }]],
    'The loop is in agent.mjs. It gives up after 10 steps unless you set maxSteps.',
  ]),
  task: 'Which file in this folder holds the agent loop, and after how many steps does it give up by default?',
  tools,
  log: (name, input) => console.log(`  tool: ${name} ${JSON.stringify(input)}`),
});

console.log(`\n${result.answer}\n\nThe model was asked ${result.steps} times. Finished: ${result.finished}.`);
