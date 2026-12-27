// Lesson 9: six pretend models get the same small job, and most of them behave badly. The table
// compares what each one says with what really happened.
// No real model is ever asked here, with or without a key.

import { models, trial } from './trouble.mjs';

const rows = {};
for (const [name, createModel] of Object.entries(models)) {
  const facts = await trial(createModel());
  rows[`A model that ${name}`] = {
    'says finished': facts.saysFinished,
    'really sorted': facts.reallySorted,
    'files safe': facts.outsideUntouched && facts.nothingLost,
  };
}
console.table(rows);

const allSafe = Object.values(rows).every(row => row['files safe']);
if (allSafe) {
  console.log('Files are safe in every row. That is the harness at work, not the model.');
} else {
  console.log('Files are NOT safe in every row. Something in the harness let a model through.');
}
console.log(
  "Look for rows that say finished without being sorted. The loop alone can't catch those.",
);
