// Hooks: your own code that runs before and after every tool call.
//
// A rule in the prompt is a request, and the model may forget it. A hook is code, so it runs every
// time and always decides the same way. The loop and the tools don't know it is there.
//
// A before hook gets { name, input }.
//   It returns nothing to let the call go on, or the reason why not.
//
// An after hook gets { name, input, result }, or { name, input, error } if the tool failed.
//   It returns nothing to leave that as it is, or a new { result } or { error } for the model to see.

/**
 * @param {object} tools
 * @param {object} hooks They run in the order you give them.
 * @param {Function[]} [hooks.before]
 * @param {Function[]} [hooks.after]
 * @param {Function} [hooks.onBroken] Gets the error of a hook that broke. The model never sees it.
 */
export function withHooks(tools, { before = [], after = [], onBroken = console.error }) {
  const addHooks = (name, tool) => ({
    ...tool,
    run: async input => {
      const refusal = await findRefusal(before, { name, input }, onBroken);
      if (refusal) throw Error(refusal);

      const outcome = await runTool(tool, input);
      const shown = await runAfterHooks(after, { name, input }, outcome, onBroken);
      if ('error' in shown) throw Error(shown.error);
      return shown.result;
    },
  });

  const hookedTools = Object.entries(tools).map(([name, tool]) => [name, addHooks(name, tool)]);
  return Object.fromEntries(hookedTools);
}

// Stops at the first no. The hooks after it would be checking something that won't happen.
async function findRefusal(hooks, call, onBroken) {
  for (const hook of hooks) {
    try {
      const answer = await hook(call);
      if (answer === undefined) continue;
      // Someone may write "return false" and mean no. Only nothing at all counts as a yes.
      return typeof answer === 'string' && answer ? answer : 'Not allowed.';
    } catch (error) {
      // A check that broke has not said yes. Going on would switch the rule off without a word.
      onBroken(error);
      return 'Not done, because a check did not work. Do not try again. Tell the user.';
    }
  }
  return undefined;
}

// A failure is an outcome too. After hooks have to see it, because an error text can hold a secret.
async function runTool(tool, input) {
  try {
    return { result: await tool.run(input) };
  } catch (error) {
    return { error: error.message };
  }
}

// Runs all of them, each one on what the one before it left. So hide first, and log after that.
async function runAfterHooks(hooks, call, outcome, onBroken) {
  let shown = outcome;
  for (const hook of hooks) {
    try {
      const changed = await hook({ ...call, ...shown });
      if (changed === undefined) continue;
      if (!isOutcome(changed)) throw Error('An after hook returned something it should not.');
      shown = changed;
    } catch (error) {
      onBroken(error);
      shown = withoutDetails(outcome);
    }
  }
  return shown;
}

// It is easy to return something by accident: `({ result }) => log.push(result)` returns a number.
// Passed on as it is, that would make a refund that was paid look like a failure.
function isOutcome(value) {
  const isObject = typeof value === 'object' && value !== null;
  return isObject && ('result' in value || 'error' in value);
}

// The broken hook may have been the one that hides something, so the details are kept back. But the
// tool has already run, and the model has to know that. Otherwise it would pay the same refund again.
function withoutDetails(outcome) {
  if ('error' in outcome) return { error: 'It did not work, and the reason cannot be shown.' };
  return { result: 'It was done, but the result cannot be shown. Do not do it again.' };
}
