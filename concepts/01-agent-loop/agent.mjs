// The whole agent loop. Everything else in this repository is built around it.
export async function runAgent({ model, task, tools = {}, system, maxSteps = 10, log = () => {} }) {
  const messages = [{ role: 'user', content: task }];
  const menu = Object.entries(tools).map(([name, { description, input }]) => ({ name, description, input_schema: input }));

  for (let step = 1; step <= maxSteps; step++) {
    // 1. Ask the model. It sees the full conversation every time, because it remembers nothing.
    const reply = await model({ system, messages: [...messages], tools: menu });
    messages.push({ role: 'assistant', content: reply.content });

    // 2. No tool wanted? Then this is the end, for good or bad reasons.
    if (reply.stop_reason !== 'tool_use') {
      const answer = reply.content.filter(block => block.type === 'text').map(block => block.text).join('\n');
      return { finished: reply.stop_reason === 'end_turn', reason: reply.stop_reason, answer, steps: step, messages };
    }

    // 3. Run each tool it asked for. The model never runs anything itself.
    const results = [];
    for (const { type, id, name, input } of reply.content) {
      if (type !== 'tool_use') continue;
      log(name, input);
      results.push({ type: 'tool_result', tool_use_id: id, ...await runTool(tools[name], name, input) });
    }

    // 4. Hand back what happened, and go around again.
    messages.push({ role: 'user', content: results });
  }
  return { finished: false, reason: 'step limit', answer: '', steps: maxSteps, messages };
}

// A failed tool is news for the model, not a crash. It can often fix the call and try again.
async function runTool(tool, name, input) {
  try {
    if (!tool) throw Error(`There is no tool called ${name}.`);
    return { content: JSON.stringify(await tool.run(input)) };
  } catch (error) {
    return { content: error.message, is_error: true };
  }
}
