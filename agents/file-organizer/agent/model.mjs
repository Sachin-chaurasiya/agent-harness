// Chooses the model from the .env file. The first provider that is filled in wins.

import { createHash } from 'node:crypto';

const DEFAULT_CLAUDE = 'claude-sonnet-5-6';
const OPENAI_URL = 'https://api.openai.com/v1';
const OLLAMA_URL = 'http://127.0.0.1:11434/v1';
const THIS_COMPUTER = ['localhost', '127.0.0.1', '[::1]'];

// `model` is undefined if no model is set up. `local` is true if nothing leaves this computer.
export const { provider, model, local } = chooseModel(process.env);

function chooseModel(env) {
  if (env.ANTHROPIC_API_KEY) {
    return {
      provider: { name: 'Anthropic', api: 'anthropic', ...keepKeyInMemory('ANTHROPIC_API_KEY') },
      model: env.MODEL_ID || DEFAULT_CLAUDE,
      local: false,
    };
  }

  if (env.OPENAI_API_KEY) {
    return {
      provider: {
        name: 'OpenAI',
        api: 'responses',
        baseUrl: OPENAI_URL,
        ...keepKeyInMemory('OPENAI_API_KEY'),
      },
      model: env.MODEL_ID,
      local: false,
    };
  }

  // No key: a server that speaks OpenAI's chat format. Ollama does, and it runs on this computer.
  const baseUrl = env.MODEL_BASE_URL || OLLAMA_URL;
  return {
    // The address is part of the name, because the harness keeps what it knows about a provider.
    provider: { name: `Local-${fingerprint(baseUrl)}`, api: 'chat-completions', baseUrl },
    model: env.MODEL_ID,
    local: THIS_COMPUTER.includes(new URL(baseUrl).hostname),
  };
}

// By default the harness stores the key on this computer. It is already in .env, and once is enough.
function keepKeyInMemory(apiKeyEnv) {
  return { credentials: { apiKeyEnv, storage: 'memory' } };
}

// A short code that changes whenever the value does. The harness keeps some things for good under
// their name, so putting this in the name gives a changed one a fresh start.
export function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}
