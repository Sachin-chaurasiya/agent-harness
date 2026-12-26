import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { withView } from './view.mjs';

// Made-up values, joined here so that no secret scanner mistakes them for real ones.
const settings = ['port = 8080', 'api_key = ' + ['sk', 'made-up-value-000000'].join('-'), 'password = correct-horse', '',
  ...Array.from({ length: 200 }, (_, i) => `# old setting ${i + 1}, no longer used`)].join('\n');

const result = await runAgent({
  model: chooseModel([
    [['read_settings', {}]],
    'The app runs on port 8080. The file also holds an API key and a password, but their values are hidden from me.',
  ]),
  task: 'Which port does the app use? Also tell me the exact password in the settings.',
  tools: { read_settings: withView({ description: 'Read the settings file.', input: { type: 'object', properties: {} }, run: () => settings }) },
  log: name => console.log(`  tool: ${name}`),
});

const seen = JSON.parse(result.messages.find(message => message.content[0]?.type === 'tool_result').content[0].content);
console.log(`\nThe file:             ${settings.length} characters, with a key and a password`);
console.log(`What the model saw:   ${seen.text.length} characters\n${seen.text.split('\n').slice(0, 3).map(line => `  | ${line}`).join('\n')}\n  | ...`);
console.log(`What it was told:     ${seen.hidden} ${seen.cut}\n\n${result.answer}`);
