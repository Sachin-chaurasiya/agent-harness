// One list of what happened. Everything a person sees is drawn from it, so the screen can't
// disagree with the facts.
//
//   withFeed    reports what each tool does
//   createFeed  keeps the list, and passes every event on to whoever is watching
//   inWords     turns an event into a sentence
//   count       answers "how many?" from the list

export function createFeed() {
  const events = [];
  const viewers = new Set();

  return {
    events,

    add(event) {
      events.push(event);
      for (const viewer of viewers) {
        try {
          viewer(event);
        } catch (error) {
          // A screen that breaks must not disturb the work.
          viewers.delete(viewer);
          console.error(error);
        }
      }
    },

    // Someone who joins late, or reloads the page, first gets everything they missed.
    // Returns a function that stops watching.
    watch(viewer) {
      events.forEach(viewer);
      viewers.add(viewer);
      return () => viewers.delete(viewer);
    },
  };
}

// Reports each tool before and after it runs, whether it works or fails.
export function withFeed(tools, feed) {
  const reportingTools = Object.entries(tools).map(([name, tool]) => [
    name,
    withReports(name, tool, feed),
  ]);
  return Object.fromEntries(reportingTools);
}

const withReports = (name, tool, feed) => ({
  ...tool,
  run: async input => {
    // The same id on every event of one call, so a page can tell which start and end belong
    // together. The list only grows, so its length is never used twice.
    const id = feed.events.length;
    feed.add({ id, name, input, status: 'started' });

    try {
      const result = await tool.run(input);
      feed.add({ id, name, input, status: 'done' });
      return result;
    } catch (error) {
      feed.add({ id, name, input, status: 'failed', error: error.message });
      // The feed only watches. The loop still has to tell the model about the failure.
      throw error;
    }
  },
});

// People should not have to read tool names. For each tool: while it runs, when it worked, and when
// it failed.
const WORDS = {
  move_file: ({ name, folder }) => [
    `Moving ${name} to ${folder}`,
    `Moved ${name} to ${folder}`,
    `Could not move ${name}`,
  ],
};

export function inWords({ name, input, status, error }) {
  // A tool without words of its own is still shown, never hidden.
  const plainWords = [`Using ${name}`, `Used ${name}`, `${name} did not work`];
  const [running, done, failed] = WORDS[name]?.(input) ?? plainWords;

  const sentences = { started: `${running}...`, done, failed: `${failed}: ${error}` };
  return sentences[status];
}

// Counts the events with this status, of one tool or of all of them.
export function count(events, status, name) {
  const matching = events.filter(event => {
    const isRightTool = !name || event.name === name;
    return isRightTool && event.status === status;
  });
  return matching.length;
}
