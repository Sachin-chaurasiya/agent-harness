// One list of what happened. Everything a person sees is drawn from it, so the screen can't disagree with the facts.
export function createFeed() {
  const events = [], viewers = new Set();
  return {
    events,
    add(event) {
      events.push(event);
      // A screen that breaks must not disturb the work.
      for (const viewer of viewers) try { viewer(event); } catch (error) { viewers.delete(viewer); console.error(error); }
    },
    // Someone who joins late, or reloads the page, first gets everything they missed.
    watch(viewer) { events.forEach(viewer); viewers.add(viewer); return () => viewers.delete(viewer); },
  };
}

// Reports each tool before and after it runs, whether it works or fails.
export const withFeed = (tools, feed) => Object.fromEntries(Object.entries(tools).map(([name, tool]) => [name, {
  ...tool,
  run: async input => {
    const id = feed.events.length;
    feed.add({ id, name, input, status: 'started' });
    try {
      const result = await tool.run(input);
      feed.add({ id, name, input, status: 'done' });
      return result;
    } catch (error) {
      feed.add({ id, name, input, status: 'failed', error: error.message });
      throw error;
    }
  },
}]));

// People should not have to read tool names. An unknown tool is still shown, never hidden.
const WORDS = {
  move_file: ({ name, folder }) => [`Moving ${name} to ${folder}`, `Moved ${name} to ${folder}`, `Could not move ${name}`],
};
export function inWords({ name, input, status, error }) {
  const [now, done, failed] = WORDS[name]?.(input) ?? [`Using ${name}`, `Used ${name}`, `${name} did not work`];
  return { started: `${now}...`, done, failed: `${failed}: ${error}` }[status];
}

export const count = (events, status, name) => events.filter(event => event.status === status && (!name || event.name === name)).length;
