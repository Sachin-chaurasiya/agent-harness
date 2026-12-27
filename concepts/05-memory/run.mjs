// Lesson 5: you state a preference in one run, and it still counts in the next. Then the memory is
// cleared, and the same question is asked again.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { chooseModel } from '../model.mjs';
import { createMemory } from './memory.mjs';

const folder = await mkdtemp(join(tmpdir(), 'lesson-memory-'));
const memory = createMemory(join(folder, 'memory.json'));

// What the stand-in says when there is no key. The first two belong to run 1, then one to each run.
const model = chooseModel([
  [['remember', { note: 'Group files by file type, not by topic.' }]],
  'Understood. I will group files by file type.',
  'With your other PDFs, because you group files by file type.',
  'With your travel photos and notes, since they belong to the same trip.',
]);

// Prints what the model is really sent, so you can see the memory arrive instead of taking the
// answer's word for it.
function watchedModel(request) {
  // Only the first request of a run has a single message. The ones after it send the same notes.
  const isStartOfRun = request.messages.length === 1;
  if (isStartOfRun) {
    const notes = request.system.split('\n').filter(line => line.startsWith('- '));
    console.log(`  sent to the model from memory: ${notes.join(' ') || 'nothing'}`);
  }
  return model(request);
}

// Each run is a brand new conversation. Only the memory file connects them.
async function run(task) {
  const { answer } = await runAgent({
    model: watchedModel,
    task,
    system: await memory.system('You help organize files. Answer in one or two sentences.'),
    tools: { remember: memory.tool },
    log: (name, input) => console.log(`  tool: ${name} ${JSON.stringify(input)}`),
  });
  console.log(`  ${answer}\n`);
}

const question =
  'Does flight-ticket.pdf belong with my other PDFs, or with my travel photos and notes?';

try {
  console.log('Run 1: you state a preference');
  await run('From now on, always group my files by file type, never by topic.');
  console.log(`In the memory file: ${JSON.stringify(await memory.list())}\n`);

  console.log('Run 2: a new conversation, the next day');
  await run(question);

  for (const note of await memory.list()) await memory.forget(note);
  console.log('Run 3: the same question, after you clear the memory');
  await run(question);
} finally {
  await rm(folder, { recursive: true });
}
