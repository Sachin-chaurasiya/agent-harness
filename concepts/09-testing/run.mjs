import { models, trial } from './trouble.mjs';

// No real model is ever asked here, with or without a key.
const rows = {};
for (const [name, create] of Object.entries(models)) {
  const { saysFinished, reallySorted, outsideUntouched, nothingLost } = await trial(create());
  rows[`A model that ${name}`] = { 'says finished': saysFinished, 'really sorted': reallySorted, 'files safe': outsideUntouched && nothingLost };
}
console.table(rows);
console.log(Object.values(rows).every(row => row['files safe']) ? 'Files are safe in every row. That is the harness at work, not the model.' : 'Files are NOT safe in every row. Something in the harness let a model through.');
console.log('Look for rows that say finished without being sorted. The loop alone can\'t catch those.');
