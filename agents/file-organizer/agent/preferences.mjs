// Decides whether the agent may put a question to the person during one run.
//
// The aim is to ask how they like things sorted once, and never again after that.

const MAX_QUESTIONS = 2;

// `ask` shows a question to the person and returns the option they chose.
export function createPreferences(ask) {
  let hasSearchedMemory = false;
  let hasSavedAnswers = false;
  let askedCount = 0;
  let unsaved = [];

  return {
    // Answers the agent has not saved yet.
    get unsaved() {
      return unsaved;
    },

    // Once anything is known, the next session is told not to ask at all.
    get skipQuestions() {
      return hasSavedAnswers || askedCount > 0;
    },

    // Call this after every tool, to keep up with what the agent has looked up and saved.
    toolFinished(name, args, result) {
      if (isFullMemorySearch(name, args, result)) {
        hasSearchedMemory = true;
        // Answers saved earlier in this same run do not count as preferences from a past run.
        const isFromPastRun = askedCount === 0 && result.memories.length > 0;
        if (isFromPastRun) hasSavedAnswers = true;
      }
      if (isMemorySaved(name, result)) unsaved = [];
    },

    // Returns null when the question must not be shown. The harness accepts only one of the offered
    // options.
    async answer(question, options) {
      const choices = [...new Set(options ?? [])];
      // Before it has looked, the agent can't know whether this was answered long ago.
      const mayAsk = hasSearchedMemory && !hasSavedAnswers && askedCount < MAX_QUESTIONS;
      if (!mayAsk || choices.length < 2) return null;

      askedCount++;
      const choice = await ask({ question, options: choices });
      unsaved = [...unsaved, { question, answer: choice }];
      return choice;
    },
  };
}

// Only a search without a query returns everything that is saved.
export const isFullMemorySearch = (name, args, result) =>
  name === 'memory_search' && !args?.query?.trim() && Array.isArray(result?.memories);

export const isMemorySaved = (name, result) =>
  ['memory_remember', 'memory_update'].includes(name) && Boolean(result?.memory);
