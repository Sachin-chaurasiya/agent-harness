// The whole agent loop. Everything else in this repository is built around it.
//
// The model can only say what it wants. This loop does it, tells the model what happened, and asks
// again, until the model has nothing left to ask for.
//
// A tool is an object with three parts:
//   description  tells the model what the tool is for
//   input        what the model has to fill in, as a JSON Schema
//   run          the code that really does it

// Returns the answer, and also whether the run really finished. Check `finished` before you trust
// `answer`: a run that was cut off can still leave a few words behind.
export async function runAgent({
  model,
  task,
  tools = {},
  system,
  // A model that never stops asking for tools would otherwise run, and cost money, forever.
  maxSteps = 10,
  // These two are only for watching: what the model asks for, and what it gets back.
  log = () => {},
  logResult = () => {},
}) {
  const messages = [{ role: 'user', content: task }];
  const menu = describeTools(tools);

  for (let step = 1; step <= maxSteps; step++) {
    // 1. Ask the model. It sees the full conversation every time, because it remembers nothing.
    //    It gets a copy of the list, so nothing that happens to it there can change ours.
    const reply = await model({ system, messages: [...messages], tools: menu });
    messages.push({ role: 'assistant', content: reply.content });

    // 2. No tool wanted? Then this is the end, for good or bad reasons.
    if (reply.stop_reason !== 'tool_use') {
      return {
        finished: reply.stop_reason === 'end_turn',
        reason: reply.stop_reason,
        answer: textOf(reply),
        steps: step,
        messages,
      };
    }

    // 3. Run each tool it asked for. The model never runs anything itself.
    const results = await runRequestedTools(reply, tools, { log, logResult });

    // 4. Hand back what happened, and go around again. Results go in as a "user" message, because
    //    a conversation has only two roles, and everything the model didn't write is ours.
    messages.push({ role: 'user', content: results });
  }

  return { finished: false, reason: 'step limit', answer: '', steps: maxSteps, messages };
}

// What the model gets to see of each tool. The code in `run` stays here.
function describeTools(tools) {
  return Object.entries(tools).map(([name, { description, input }]) => ({
    name,
    description,
    input_schema: input,
  }));
}

// A reply can mix text and tool requests. This keeps the text.
function textOf(reply) {
  const textBlocks = reply.content.filter(block => block.type === 'text');
  return textBlocks.map(block => block.text).join('\n');
}

async function runRequestedTools(reply, tools, { log, logResult }) {
  const results = [];
  for (const { type, id, name, input } of reply.content) {
    if (type !== 'tool_use') continue;
    log(name, input);
    const outcome = await runTool(tools[name], name, input);
    logResult(name, outcome);
    // The id tells the model which of its requests this result belongs to.
    results.push({ type: 'tool_result', tool_use_id: id, ...outcome });
  }
  return results;
}

// A failed tool is news for the model, not a crash. It can often fix the call and try again.
async function runTool(tool, name, input) {
  try {
    // Models sometimes make up a tool. That is treated like any other failure.
    if (!tool) throw Error(`There is no tool called ${name}.`);
    const result = await tool.run(input);
    return { content: JSON.stringify(result) };
  } catch (error) {
    return { content: error.message, is_error: true };
  }
}
