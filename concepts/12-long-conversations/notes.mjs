// What to show the model when a conversation gets long.
//
// The model remembers nothing, so every request has to bring along what it needs to know. This file
// has two ways to do that. Both leave the loop from lesson 1 as it is.
//
//   withHistory   sends everything that was ever said and looked up, again and again
//   createNotes   sends the facts that were saved, the latest messages, and nothing else

// The simple way. Nothing is lost, but every request is longer than the one before.
export function withHistory(model) {
  const history = [];

  const modelWithHistory = request =>
    model({ ...request, messages: [...history, ...request.messages] });

  // Call this after every run, with the messages of that run.
  modelWithHistory.remember = messages => history.push(...messages);
  return modelWithHistory;
}

/**
 * The careful way. Every message starts a new, short conversation, and you decide what goes in.
 *
 * @param {object} options
 * @param {number} options.maxRecentCharacters How much of the latest messages to show.
 */
export function createNotes({ maxRecentCharacters }) {
  const facts = new Map();
  const said = [];

  return {
    // A new value replaces the old one. So the model never sees that an order is "packed" and also
    // "shipped", and never has to guess which of the two is still true.
    saveFact: (name, value) => facts.set(name, value),

    // Only what people read. What the tools returned is left out: if it matters later, it is a fact,
    // or it can be looked up again.
    addExchange(customer, assistant) {
      said.push({ customer });
      said.push({ assistant });
    },

    // The task for the next run of the loop. The new message is always there in full.
    taskFor(newMessage) {
      const parts = [
        describeFacts(facts),
        describeRecent(said, maxRecentCharacters),
        `The customer now writes:\n${JSON.stringify(newMessage)}`,
      ];
      return parts.filter(part => part !== '').join('\n\n');
    },
  };
}

function describeFacts(facts) {
  if (facts.size === 0) return '';
  const lines = [...facts].map(([name, value]) => `- ${name}: ${JSON.stringify(value)}`);
  return `What is known so far:\n${lines.join('\n')}`;
}

function describeRecent(said, maxCharacters) {
  if (said.length === 0) return '';
  const recent = latestThatFit(said.map(asLine), maxCharacters);

  const leftOut = said.length - recent.length;
  // Without this, the model takes the first line it sees for the start of the conversation.
  const gap = leftOut > 0 ? [`(${leftOut} earlier messages are left out.)`] : [];
  return ['The latest messages:', ...gap, ...recent].join('\n');
}

// As JSON, a message stays on one line. Otherwise a customer could write a message that continues
// with "What is known so far", and the model could take it for our own words.
const asLine = message => JSON.stringify(message);

// Goes backwards from the newest. Whole messages only, because half a sentence can say the opposite.
function latestThatFit(lines, maxCharacters) {
  const fitting = [];
  let length = 0;
  for (const line of lines.toReversed()) {
    length += line.length;
    if (length > maxCharacters) break;
    fitting.unshift(line);
  }
  return fitting;
}
