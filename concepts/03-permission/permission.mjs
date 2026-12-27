// Puts a person between the model's wish and the action. The loop does not change, and neither does
// the tool: it gets a wrapper that looks just like it, but asks first.

// `ask` gets exactly what the tool would get, so the person decides about the real request and not
// about how the model describes it.
export const withPermission = (tool, ask) => ({
  ...tool,
  run: async input => {
    const answer = await ask(input);

    // Only a real yes counts. An empty or unexpected answer must never delete a file.
    if (answer === true) return tool.run(input);

    // Said plainly, so the model moves on instead of trying again or finding another way.
    throw Error('The user said no. Do not try again. Carry on with the rest.');
  },
});
