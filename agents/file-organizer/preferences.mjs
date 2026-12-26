const MAX_QUESTIONS = 2;

// Decides whether the agent may put a question to the user during one run.
export function createPreferences(ask) {
  let looked = false, saved = false, asked = 0, unsaved = [];
  return {
    // Answers the agent has not saved yet.
    get unsaved() { return unsaved; },
    // Once anything is known, the next session is told not to ask at all.
    get skipQuestions() { return saved || asked > 0; },
    toolFinished(name, args, result) {
      if (name === 'memory_search' && !args?.query?.trim() && Array.isArray(result?.memories)) {
        looked = true;
        // Answers saved earlier in this same run do not count as preferences from a past run.
        if (!asked && result.memories.length) saved = true;
      }
      if (['memory_remember', 'memory_update'].includes(name) && result?.memory) unsaved = [];
    },
    // Returns null when the question must not be shown. The harness accepts only one of the offered options.
    async answer(question, options) {
      const choices = [...new Set(options ?? [])];
      if (!looked || saved || asked >= MAX_QUESTIONS || choices.length < 2) return null;
      asked++;
      const choice = await ask({ question, options: choices });
      unsaved = [...unsaved, { question, answer: choice }];
      return choice;
    },
  };
}
