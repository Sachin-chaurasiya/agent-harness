// Puts a person between the model's wish and the action. The loop does not change, and neither does the tool.
export const withPermission = (tool, ask) => ({
  ...tool,
  run: async input => {
    if (await ask(input) === true) return tool.run(input);
    // Said plainly, so the model moves on instead of trying again or finding another way.
    throw Error('The user said no. Do not try again. Carry on with the rest.');
  },
});
