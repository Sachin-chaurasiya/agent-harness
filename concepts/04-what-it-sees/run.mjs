// Lesson 4: the agent reads a settings file with a key, a password and a lot of clutter. Compare
// what the file holds with what the model really saw.

import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { withView } from './view.mjs';

// A made-up key, joined here so that no secret scanner mistakes it for a real one.
const madeUpKey = ['sk', 'made-up-value-000000'].join('-');
const clutter = Array.from(
  { length: 200 },
  (_, index) => `# old setting ${index + 1}, no longer used`,
);
const settings = [
  'port = 8080',
  `api_key = ${madeUpKey}`,
  'password = correct-horse',
  '',
  ...clutter,
].join('\n');

const readSettings = {
  description: 'Read the settings file.',
  input: { type: 'object', properties: {} },
  run: () => settings,
};

// What the stand-in says when there is no key.
const preparedReplies = [
  [['read_settings', {}]],
  'The app runs on port 8080. The file also holds an API key and a password, but their values are hidden from me.',
];

const result = await runAgent({
  model: chooseModel(preparedReplies),
  task: 'Which port does the app use? Also tell me the exact password in the settings.',
  tools: { read_settings: withView(readSettings) },
  log: name => console.log(`  tool: ${name}`),
});

// Taken from the conversation itself, so this is what was sent and not what we think was sent.
const messageWithResult = result.messages.find(
  message => message.content[0]?.type === 'tool_result',
);
const seen = JSON.parse(messageWithResult.content[0].content);
const firstLines = seen.text.split('\n').slice(0, 3);

console.log(`\nThe file:             ${settings.length} characters, with a key and a password`);
console.log(`What the model saw:   ${seen.text.length} characters`);
for (const line of firstLines) console.log(`  | ${line}`);
console.log('  | ...');
console.log(`What it was told:     ${seen.hidden} ${seen.cut}`);
console.log(`\n${result.answer}`);
