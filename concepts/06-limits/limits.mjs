// Two limits on an agent: how much a run may cost, and how much work it gets at once.
// Neither changes the loop from lesson 1. They are put around it.

// Stops asking once the budget is spent. A token is a piece of a word, and it is what you pay for.
export function withBudget(model, maxTokens) {
  const limited = async request => {
    // The loop doesn't know this stop reason, so it ends the run and reports it as not finished.
    if (limited.used >= maxTokens) return { stop_reason: 'budget spent', content: [] };

    const reply = await model(request);
    // What a reply costs is known only once it is there, so the last one can go over the budget.
    // Prepared replies report no usage. For them this adds nothing.
    const inputTokens = reply.usage?.input_tokens ?? 0;
    const outputTokens = reply.usage?.output_tokens ?? 0;
    limited.used += inputTokens + outputTokens;
    return reply;
  };

  // Kept on the function itself, so that you can see afterwards what was used.
  limited.used = 0;
  return limited;
}

// Splits a big job into rounds, and gives whatever is left to the next one.
//   left()              returns a list of what still has to be done
//   work(items, round)  tries to do these items
//   size                how many items one round gets
export async function inRounds({ left, work, size }) {
  for (let round = 1; ; round++) {
    const before = await left();
    if (before.length === 0) return { done: true, left: [], rounds: round - 1 };

    await work(before.slice(0, size), round);

    // Look at what is really left, whatever the model said about it.
    const after = await left();
    const madeProgress = after.length < before.length;
    // Without progress another round would only cost more, so stop and say so.
    if (!madeProgress) return { done: false, left: after, rounds: round };
  }
}
