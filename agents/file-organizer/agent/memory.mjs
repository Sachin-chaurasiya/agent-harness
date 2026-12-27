// What the agent remembers about how the person likes things sorted.
//
// The harness has no direct way to read its memory. So the page shows a copy of what the memory tools
// returned, and to look something up the app has to ask the model to call a memory tool.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { STATE_DIR } from '../settings.mjs';
import { memoryKeeper } from './harness.mjs';
import { model } from './model.mjs';
import { isFullMemorySearch, isMemorySaved } from './preferences.mjs';
import { describeProblem } from './problems.mjs';
import { forgetTask, SEARCH_MEMORY_TASK } from './prompts.mjs';

const MAX_WAIT_MS = 60_000;
const COPY_FILE = join(STATE_DIR, 'preferences.json');

// null until memory has been searched for the first time. An empty list means nothing is saved.
let copy = await readFile(COPY_FILE, 'utf8')
  .then(JSON.parse)
  .catch(() => null);

export const savedPreferences = () => copy;

// Call this after every tool of the agent, so the copy keeps up with the real memory.
export async function updateCopy(name, args, result) {
  if (isFullMemorySearch(name, args, result)) {
    copy = result.memories.map(toPreference);
  } else if (isMemorySaved(name, result)) {
    const others = (copy ?? []).filter(({ id }) => id !== result.memory.id);
    copy = [...others, toPreference(result.memory)];
  } else {
    return;
  }
  await writeFile(COPY_FILE, JSON.stringify(copy), { mode: 0o600 });
}

const toPreference = ({ id, revision, content, excerpt }) => ({
  id,
  revision,
  text: content ?? excerpt,
});

// Looks up everything that is saved. This is also how a run finds out early that the AI can't be
// reached, before it has moved anything.
export async function searchMemory({ preferences, signal } = {}) {
  await askForMemoryCall(SEARCH_MEMORY_TASK, {
    signal,
    async onTool(name, args, result) {
      preferences?.toolFinished(name, args, result);
      await updateCopy(name, args, result);
    },
  });
}

export async function forgetPreference(id) {
  const preference = copy?.find(item => item.id === id);
  if (!preference) throw Error('That preference is already gone.');

  let isForgotten = false;
  await askForMemoryCall(forgetTask(preference), {
    async onTool(name, args, result) {
      const isRightCall = name === 'memory_forget' && args?.id === id;
      if (isRightCall && !result?.isError && !result?.error) isForgotten = true;
    },
  });

  // Not taken on trust: look again, and see whether it is really gone.
  await searchMemory();
  if (!isForgotten || copy.some(item => item.id === id)) {
    throw Error('The preference could not be forgotten. Try again.');
  }
  return copy;
}

// Asks the model for one memory tool call and hands back what the tool returned.
async function askForMemoryCall(task, { signal, onTool }) {
  if (!model) throw Error('No AI model is set up.');

  const timeout = AbortSignal.timeout(MAX_WAIT_MS);
  const session = await memoryKeeper.newSession();
  try {
    const turn = await session.send(task, {
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });

    const argsOfCall = new Map();
    for await (const { event } of turn.events()) {
      const { type, data } = event;
      if (type === 'tool_started') argsOfCall.set(data.call_id, data.arguments);
      if (type === 'tool_finished') {
        await onTool(data.name, argsOfCall.get(data.call_id), data.result);
      }
    }

    const result = await turn.result();
    if (result.status !== 'completed') throw Error(describeProblem(result));
  } catch (error) {
    // Stopped by the person, which is not a problem to explain.
    if (signal?.aborted) throw error;
    if (error.name === 'TimeoutError') {
      throw Error('The AI took too long to answer. Try again in a minute.');
    }
    throw error;
  } finally {
    await session.close().catch(() => {});
  }
}
