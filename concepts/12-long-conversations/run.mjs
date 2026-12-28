// Lesson 12: the same long chat, held in two ways at the same time. One sends everything again with
// every request. The other sends saved facts and the latest messages. Compare how much the model has
// to read, and whether it still knows what the customer said at the start.

import { runAgent } from '../01-agent-loop/agent.mjs';
import { withHooks } from '../11-hooks/hooks.mjs';
import { chooseModel, scripted } from '../model.mjs';
import { createNotes, withHistory } from './notes.mjs';
import { CHAT, createTools, SYSTEM } from './shop.mjs';

// About the last two or three questions and answers.
const MAX_RECENT_CHARACTERS = 900;

const preparedReplies = CHAT.flatMap(({ replies }) => replies);
const model = chooseModel(preparedReplies);
// A stand-in gives each reply only once, so the second chat needs one of its own.
const secondModel = process.env.ANTHROPIC_API_KEY ? model : scripted(preparedReplies);

const modelForHistory = measured(model);
const modelForNotes = measured(secondModel);

const [everything, factsAndLatest] = await Promise.all([
  chatWithHistory(modelForHistory),
  chatWithNotes(modelForNotes),
]);

console.log('Characters the model had to read, for each message of the customer:');
const rows = CHAT.map(({ message }, index) => ({
  message: `${message.slice(0, 30)}...`,
  everything: everything.sizes[index],
  'facts and latest': factsAndLatest.sizes[index],
}));
console.table(rows);

showEnd('Everything', everything);
showEnd('Facts and latest', factsAndLatest);

async function chatWithHistory(model) {
  const modelWithHistory = withHistory(model);
  const tools = createTools({ saveNote: () => {} });

  return holdChat(model, async message => {
    const result = await runAgent({
      model: modelWithHistory,
      system: SYSTEM,
      task: message,
      tools,
    });
    modelWithHistory.remember(result.messages);
    return result;
  });
}

async function chatWithNotes(model) {
  const notes = createNotes({ maxRecentCharacters: MAX_RECENT_CHARACTERS });
  let noteCount = 0;
  const saveNote = text => {
    noteCount++;
    notes.saveFact(`note ${noteCount}`, text);
  };

  // An after hook from lesson 11. Saving an order is too important to leave to the model.
  const saveOrder = ({ name, result }) => {
    if (name === 'read_order' && result) notes.saveFact(`order ${result.order}`, result);
  };
  const tools = withHooks(createTools({ saveNote }), { after: [saveOrder] });

  return holdChat(model, async message => {
    const result = await runAgent({ model, system: SYSTEM, task: notes.taskFor(message), tools });
    notes.addExchange(message, result.answer);
    return result;
  });
}

// Goes through the whole chat and keeps how much the model read for each message.
async function holdChat(model, ask) {
  const sizes = [];
  let answer;
  for (const { message } of CHAT) {
    const readBefore = model.charactersRead;
    ({ answer } = await ask(message));
    sizes.push(model.charactersRead - readBefore);
  }
  return { sizes, answer, lastRequest: model.lastRequest };
}

// Counts what goes to the model. Characters and not tokens, so that it also works without a key.
function measured(model) {
  const counting = request => {
    counting.lastRequest = JSON.stringify(request);
    counting.charactersRead += counting.lastRequest.length;
    return model(request);
  };
  counting.charactersRead = 0;
  return counting;
}

function showEnd(title, { sizes, lastRequest, answer }) {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const has = text => (lastRequest.includes(text) ? 'yes' : 'no');

  console.log(`\n${title}: ${total} characters in all`);
  console.log(`  At the end, the model could still see:`);
  console.log(`    that Ada is home after 6 pm:  ${has('6 pm')}`);
  console.log(`    what she paid:                ${has('$40')}`);
  console.log(`    the old, wrong status:        ${has('packed')}`);
  console.log(`  Its last answer: ${answer}`);
}
