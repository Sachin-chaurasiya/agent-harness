// The model, as one function: a conversation goes in, one reply comes out.
// It remembers nothing between calls and can only answer with text or ask for a tool.
//
// If you have never called a model before, this is all there is to it. You send:
//
//   system    general instructions (optional)
//   messages  the whole conversation so far:  [{ role: 'user', content: 'What is in my folder?' }]
//   tools     what it may ask for:            [{ name: 'list_files', description, input_schema }]
//
// And you get back a reply with two parts that matter:
//
//   stop_reason  why it stopped:  'end_turn' (it is done), 'tool_use' (it wants a tool), or a
//                problem such as 'max_tokens' (it was cut off)
//   content      a list of blocks. Each is text:      { type: 'text', text: 'Three files.' }
//                or a request to use a tool:          { type: 'tool_use', id, name, input }
//                A real model may add its own notes from thinking. Send those back unchanged.
//
// Three functions are used from here. claude() asks the real model, scripted() plays a pretend one,
// and chooseModel() picks between them, so that every lesson also runs without a key.

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API_URL = 'https://api.anthropic.com/v1/messages';

// The version of the API's format, not of the model.
const API_VERSION = '2023-06-01';

// A token is a piece of a word. The API wants to know the longest reply you accept. A reply that
// reaches this length is cut off, and says so in its stop_reason.
const MAX_REPLY_TOKENS = 16_000;

const FIVE_MINUTES = 5 * 60_000;

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const modelName = () => process.env.MODEL_ID || 'claude-sonnet-5-6';

// Asks the real model once. Needs ANTHROPIC_API_KEY, and every call costs a little.
export async function claude({ system, messages, tools }) {
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'anthropic-version': API_VERSION,
      'x-api-key': process.env.ANTHROPIC_API_KEY,
    },
    body: JSON.stringify({
      model: modelName(),
      max_tokens: MAX_REPLY_TOKENS,
      system,
      messages,
      tools,
    }),
    // Without this, a connection that hangs would leave the agent waiting with no explanation.
    signal: AbortSignal.timeout(FIVE_MINUTES),
  }).catch(error => {
    throw Error(whyNoResponse(error));
  });

  // An error may arrive as something other than JSON. Then the status is all there is to report.
  const reply = await response.json().catch(() => null);

  if (response.status === 401) {
    throw Error(
      'The key was not accepted. Check ANTHROPIC_API_KEY in the .env file in the main folder, or in your shell.',
    );
  }
  if (!response.ok || !reply) {
    throw Error(`The model answered with an error: ${reply?.error?.message ?? response.status}`);
  }
  return reply;
}

function whyNoResponse(error) {
  if (error.name === 'TimeoutError') return 'The model took too long to answer.';
  return 'The model could not be reached. Check your internet connection.';
}

// A stand-in that gives prepared replies in order. Free, instant and the same every time, which is
// what tests need. A prepared reply is either an answer or a list of tool requests, each written as
// [name of the tool, what it is given]:
//
//   scripted([
//     [['read_file', { name: 'notes.txt' }]],   first it asks for a tool
//     'The notes say: buy milk.',               then it answers
//   ])
export function scripted(replies) {
  let turn = 0;

  const model = async request => {
    // A copy, so that tests see what was sent at this moment, even if it is changed later.
    model.requests.push(structuredClone(request));

    turn++;
    const reply = replies[turn - 1];
    if (reply === undefined) {
      throw Error('The script has no reply left. The loop ran longer than expected.');
    }
    if (typeof reply === 'string') return textReply(reply);
    return toolReply(reply, turn);
  };

  model.requests = [];
  return model;
}

// These two have the same shape as a reply from the real model, so the loop can't tell them apart.
const textReply = text => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });

const toolReply = (toolRequests, turn) => ({
  stop_reason: 'tool_use',
  content: toolRequests.map(([name, input], index) => ({
    type: 'tool_use',
    // Each request needs its own id, because the result is sent back under that id.
    id: `call-${turn}-${index}`,
    name,
    input,
  })),
});

// For the lessons: the real model when there is a key, and the prepared replies when there is not.
export function chooseModel(replies) {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.log('No ANTHROPIC_API_KEY found, so prepared replies stand in for the model.\n');
    return scripted(replies);
  }

  console.log(`Using ${modelName()} with your ANTHROPIC_API_KEY. This costs a little.\n`);
  return request =>
    claude(request).catch(error => {
      // A wrong key or no internet is not a fault in the lesson, so show the reason and no stack.
      console.error(`\n${error.message}`);
      process.exit(1);
    });
}
