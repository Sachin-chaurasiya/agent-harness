// The model, as one function: a conversation goes in, one reply comes out.
// It remembers nothing between calls and can only answer with text or ask for a tool.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export async function claude({ system, messages, tools }) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': process.env.ANTHROPIC_API_KEY },
    body: JSON.stringify({ model: process.env.MODEL_ID || 'claude-sonnet-5-6', max_tokens: 16000, system, messages, tools }),
  });
  const reply = await response.json();
  if (!response.ok) throw Error(`The model answered with an error: ${reply.error?.message ?? response.status}`);
  return reply;
}

// A stand-in that gives prepared replies in order. Free, instant and the same every time, which is what tests need.
export function scripted(replies) {
  let turn = 0;
  const model = async request => {
    model.requests.push(structuredClone(request));
    const reply = replies[turn++];
    if (reply === undefined) throw Error('The script has no reply left. The loop ran longer than expected.');
    if (typeof reply === 'string') return { stop_reason: 'end_turn', content: [{ type: 'text', text: reply }] };
    return { stop_reason: 'tool_use', content: reply.map(([name, input], i) => ({ type: 'tool_use', id: `call-${turn}-${i}`, name, input })) };
  };
  model.requests = [];
  return model;
}

export function chooseModel(replies) {
  if (process.env.ANTHROPIC_API_KEY) return claude;
  console.log('No ANTHROPIC_API_KEY found, so prepared replies stand in for the model.\n');
  return scripted(replies);
}
