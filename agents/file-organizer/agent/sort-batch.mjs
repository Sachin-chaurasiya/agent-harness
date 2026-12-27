// One round: the agent sorts a batch of files. Start reading at sortBatch.
//
// The harness runs the agent loop. This file follows along: it shows each tool call in the page, and
// answers when the agent stops to ask for something.

import { readdir } from 'node:fs/promises';
import { AttemptOutput } from '@openworkerai/harness-sdk';
import { organizer } from './harness.mjs';
import { updateCopy } from './memory.mjs';
import { describeProblem } from './problems.mjs';
import { saveTask, sortTask } from './prompts.mjs';

class QuestionRefused extends Error {}

/**
 * @param {object} batch
 * @param {string} batch.root The folder that is being organized.
 * @param {string[]} batch.names The files to sort.
 * @param {string[]} batch.confidential Which of those are confidential.
 * @param {Function} batch.approve Asks the person about one confidential file.
 * @param {object} batch.preferences Decides which questions may be asked. See preferences.mjs.
 * @param {object} page
 * @param {Function} page.emit Receives everything that happens, for the page.
 * @param {AbortSignal} page.signal Stops the run.
 * @returns {Promise<{ status: string, reason: string }>} How the round ended.
 */
export async function sortBatch(
  batch,
  { emit, signal },
  skipQuestions = batch.preferences.skipQuestions,
) {
  const session = await organizer.newSession({
    workspace: batch.root,
    scratch: false,
    autoSkipQuestions: skipQuestions,
  });
  const cancel = () => {
    session.cancel().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });

  try {
    signal.throwIfAborted();
    return await workOn(batch, session, emit);
  } catch (error) {
    // With questions already off, starting over would not help.
    if (!(error instanceof QuestionRefused) || skipQuestions) throw error;
    await session.cancel().catch(() => {});
  } finally {
    signal.removeEventListener('abort', cancel);
    await session.close().catch(() => {});
  }

  // The harness cannot refuse one question, so start over with questions turned off.
  return sortBatch(await withoutSortedFiles(batch), { emit, signal }, true);
}

async function workOn({ names, confidential, approve, preferences }, session, emit) {
  const conversation = { session, emit, approve, preferences, calls: new Map() };

  const task = sortTask({ names, confidential, unsaved: preferences.unsaved });
  const { result, text } = await takeTurn(conversation, task);

  if (result.status === 'completed') {
    emit({ type: 'text', text });
    // If the model forgot to save an answer, the person would be asked the same thing next time.
    if (preferences.unsaved.length > 0) {
      await takeTurn(conversation, saveTask(preferences.unsaved));
    }
    if (preferences.unsaved.length > 0) {
      const warning = 'Your answer could not be saved, so the app may ask again next time.';
      emit({ type: 'text', text: warning });
    }
  }

  // The harness reports a turn cut off by its limits as completed.
  const status = result.limitReached ? 'limited' : result.status;
  return { status, reason: describeProblem(result) };
}

// Sends one message and follows the agent until it has nothing left to do.
async function takeTurn(conversation, message) {
  const { session } = conversation;
  // Puts the text of the answer together from the pieces it arrives in.
  const output = new AttemptOutput();
  let stream = (await session.send(message)).events();

  while (true) {
    for await (const item of stream) {
      output.apply(item);
      await showToolCall(conversation, item);
    }

    const result = await stream.result();
    if (result.status !== 'interrupted') {
      return { result, text: result.finalOutput ?? output.text };
    }
    if (result.interruptions.length === 0) throw Error('The agent paused without saying why.');
    await Promise.all(
      result.interruptions.map(interruption => respond(conversation, interruption)),
    );

    // Resumes the same turn from the last event seen; sending again would start a new one.
    stream = await session.resumeStreamed(stream.checkpoint());
  }
}

async function showToolCall({ emit, preferences, calls }, { sessionId, event }) {
  const { type, data } = event;

  if (type === 'tool_started') {
    const call = {
      type: 'tool',
      id: `${sessionId}:${event.turn_id}:${data.call_id}`,
      // Without the "files" in front, so the page sees the same names as for the app's own steps.
      name: String(data.name).replace(/^files(__|\.)/, ''),
      args: data.arguments,
    };
    calls.set(data.call_id, call);
    emit({ ...call, status: 'running' });
  }

  if (type === 'tool_finished' && calls.has(data.call_id)) {
    const call = calls.get(data.call_id);
    preferences.toolFinished(call.name, call.args, data.result);
    await updateCopy(call.name, call.args, data.result);
    emit({ ...call, ...describeResult(data.result) });
  }
}

// What the page needs to know about a finished tool call. Parts that don't apply stay undefined, and
// those are left out when it is sent.
function describeResult(result) {
  // Our own tools return their answer here. The memory tools of the harness return it directly.
  const { error, moved, failed } = result?.structuredContent ?? {};
  const memories = result?.memories?.map(memory => memory.excerpt).join(' ');

  return {
    status: result?.isError || error ? 'failed' : 'done',
    error: error || undefined,
    note: memories || undefined,
    moved,
    skipped: failed,
  };
}

// The agent paused, either for a question of its own or because a tool needs approval.
async function respond({ session, approve, preferences }, interruption) {
  if (interruption.kind === 'question') {
    const answer = await preferences.answer(interruption.question, interruption.options);
    if (answer === null) throw new QuestionRefused();
    return session.respond(interruption, { answer });
  }

  if (interruption.kind === 'approval') {
    const isAllowed = await approve(interruption.arguments?.path);
    // Only this once. Every confidential file needs its own yes.
    return session.respond(interruption, { decision: isAllowed ? 'once' : 'deny' });
  }

  throw Error('The agent paused for something this app does not support.');
}

async function withoutSortedFiles(batch) {
  const present = new Set(await readdir(batch.root));
  return {
    ...batch,
    names: batch.names.filter(name => present.has(name)),
    confidential: batch.confidential.filter(name => present.has(name)),
  };
}
