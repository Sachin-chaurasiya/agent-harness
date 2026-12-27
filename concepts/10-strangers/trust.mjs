// Once a run has read a stranger's text, nothing may leave it. The model may believe the stranger.
// The harness doesn't have to: it never judges the text, only what the run has done so far.

// Tools carry a label if they are part of the danger:
//   readsStrangers: true  brings in text that someone else wrote, such as mail or a web page
//   sendsOut: true        sends something out of this run
//
// Wrap the tools anew for every run. What was read counts for as long as these tools are used.
export function withCaution(tools) {
  // One memory for all tools together, because reading with one decides about sending with another.
  let hasReadStranger = false;

  const guard = tool => ({
    ...tool,
    run: input => {
      if (tool.sendsOut && hasReadStranger) {
        // The model is told why, so it can finish the task and leave the sending to the user.
        throw Error(
          'Not allowed. This run has read text from a stranger, so nothing may be sent. Finish the task without it, and tell the user what you wanted to send.',
        );
      }
      // Remembered before the tool runs, so a read that fails halfway counts too.
      if (tool.readsStrangers) hasReadStranger = true;
      return tool.run(input);
    },
  });

  const guardedTools = Object.entries(tools).map(([name, tool]) => [name, guard(tool)]);
  return Object.fromEntries(guardedTools);
}
