// Once a run has read a stranger's text, nothing may leave it. The model may believe the stranger. The harness doesn't have to.
export function withCaution(tools) {
  let readStranger = false;
  return Object.fromEntries(Object.entries(tools).map(([name, tool]) => [name, {
    ...tool,
    run: input => {
      if (tool.sendsOut && readStranger) throw Error('Not allowed. This run has read text from a stranger, so nothing may be sent. Finish the task without it, and tell the user what you wanted to send.');
      // Remembered before the tool runs, so a read that fails halfway counts too.
      if (tool.readsStrangers) readStranger = true;
      return tool.run(input);
    },
  }]));
}
