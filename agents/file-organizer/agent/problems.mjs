// Turns the way a model failed into a sentence that says what the person can do about it.

import { model } from './model.mjs';

const PROBLEMS = {
  authentication: 'The AI key was not accepted. Check it in the .env file, then restart the app.',
  configuration: `The AI did not accept the request. Check that the model name ${model} is right in the .env file, then restart the app.`,
  rate_limit:
    'The AI account has reached its limit for now. Wait a minute and try again, or check its billing.',
  transport: 'The AI could not be reached. Check your internet connection and try again.',
  transient: 'The AI service is having trouble. Try again in a minute.',
  safety_blocked: 'The AI declined to work on these files.',
};

// `result` is what the harness returns at the end of a turn.
export function describeProblem(result) {
  const category = result.providerError?.category;
  if (PROBLEMS[category]) return PROBLEMS[category];

  // The code is of no use to the person, but it helps whoever they report it to.
  const code = category ?? result.limitReached?.reason ?? result.failure ?? result.status;
  return `The AI stopped unexpectedly (${code}). Try again.`;
}
