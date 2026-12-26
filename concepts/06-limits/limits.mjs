// Stops asking once the budget is spent. The loop sees an unusual stop reason and reports the run as not finished.
export function withBudget(model, maxTokens) {
  const limited = async request => {
    if (limited.used >= maxTokens) return { stop_reason: 'budget spent', content: [] };
    const reply = await model(request);
    limited.used += (reply.usage?.input_tokens ?? 0) + (reply.usage?.output_tokens ?? 0);
    return reply;
  };
  limited.used = 0;
  return limited;
}

// Splits a big job into rounds. After each one it looks at what is really left, whatever the model said about it.
export async function inRounds({ left, work, size }) {
  for (let round = 1; ; round++) {
    const before = await left();
    if (!before.length) return { done: true, left: [], rounds: round - 1 };
    await work(before.slice(0, size), round);
    const after = await left();
    // Without progress another round would only cost more, so stop and say so.
    if (after.length >= before.length) return { done: false, left: after, rounds: round };
  }
}
