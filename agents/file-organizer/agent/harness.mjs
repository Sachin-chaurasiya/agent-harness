// Starts the harness, which runs the agent loop, and defines the two agents this app uses.

import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Harness } from '@openworkerai/harness-sdk';
import { STATE_DIR } from '../settings.mjs';
import { fingerprint, model, provider } from './model.mjs';
import { INSTRUCTIONS, MEMORY_INSTRUCTIONS } from './prompts.mjs';
import { agentTools } from './tools.mjs';

const SCRATCH_DIR = join(STATE_DIR, 'scratch');

// What the organizer may use in one round of files.
const LIMITS = {
  maxModelCalls: 120,
  maxOutputTokens: 96000,
  maxOutputTokensPerCall: 8192,
  summaryTokens: 512,
};

let harness;

// These stay undefined until startHarness is done, and for good if no model is set up.
//
// The organizer sorts files. The memory keeper only makes the memory calls the app itself needs.
export let organizer;
export let memoryKeeper;

export async function startHarness() {
  if (!model) return;

  await mkdir(STATE_DIR, { recursive: true, mode: 0o700 });
  harness = await Harness.start({
    stateDir: join(STATE_DIR, 'harness'),
    scratch: { directory: SCRATCH_DIR },
    // The tools run with the person's own permissions. What keeps them inside the chosen folder are
    // the checks in files/operations.mjs.
    sandbox: 'off',
    // Otherwise editing a tool in files/operations.mjs stops the app from starting.
    toolFingerprinting: false,
  });
  await harness.setModelProvider(provider);
  await harness.registerTools(agentTools);

  // Both use the same memory, so what one saves the other can find.
  const shared = {
    defaultModel: { provider: provider.name, name: model },
    planning: false,
    scheduling: false,
    memory: true,
    memoryScope: 'local/organizing-preferences',
  };

  organizer = createAgent('file-organizer', {
    ...shared,
    instructions: INSTRUCTIONS,
    tools: Object.keys(agentTools.tools).map(name => `files.${name}`),
    builtinTools: { askUser: true, readHistory: false },
    // The harness pauses before this tool and asks the app. See agent/sort-batch.mjs.
    approvals: { mode: 'only', tools: ['files.move_to_confidential'] },
    limits: LIMITS,
  });
  memoryKeeper = createAgent('model-check', {
    ...shared,
    instructions: MEMORY_INSTRUCTIONS,
    tools: [],
    builtinTools: { askUser: false, readHistory: false },
    approvals: { mode: 'only', tools: [] },
  });

  await organizer.ready();
  await memoryKeeper.ready();
}

// The harness keeps definitions for good and rejects a changed one, so any change gets a new name.
// Memory is tied to the scope, not the name, and carries over.
function createAgent(name, definition) {
  const code = fingerprint([definition, agentTools]);
  return harness.createAgent({ ...definition, name: `${name}-${code}` });
}

export async function stopHarness() {
  await harness?.shutdown();
  await rm(SCRATCH_DIR, { recursive: true, force: true });
}
