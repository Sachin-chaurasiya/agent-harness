// Asks the person about each confidential file, once, and remembers what they said for this run.

import { join, relative } from 'node:path';
import { confidentialReason } from './confidential.mjs';
import { record } from './current-record.mjs';
import { pathInside, statOrNull } from './paths.mjs';

/**
 * @param {string} root
 * @param {object} options
 * @param {Function} options.ask Shows a card to the person. Answers true, false or "all".
 * @param {AbortSignal} options.signal Stops the run.
 * @param {string[]} options.declined Files the person already kept out, in an earlier part of this run.
 */
export function createApprovals(root, { ask, signal, declined: declinedBefore }) {
  const declined = new Set(declinedBefore);
  const allowed = new Set();
  // Every confidential file found so far. A card also names the others, so "all" can cover them.
  const known = [];

  async function decide(path) {
    try {
      const file = await pathInside(root, path);
      const name = relative(root, file);
      const reason = await confidentialReason(file);
      if (!reason || declined.has(name)) return false;
      if (allowed.has(name)) return true;

      const others = await stillUndecided(name);
      const answer = await ask({ path: name, reason, others });
      if (!answer) {
        declined.add(name);
        // Noted, so a run that is continued later doesn't ask again.
        await record({ op: 'keep', path: file });
      }
      // "all" covers exactly the names the user was shown, not files found later.
      if (answer === 'all') for (const other of others) allowed.add(other);
      return Boolean(answer);
    } catch (error) {
      if (signal.aborted) throw error;
      // When in doubt, the file stays where it is.
      return false;
    }
  }

  async function stillUndecided(name) {
    const others = [];
    for (const other of known) {
      if (other === name || declined.has(other)) continue;
      if (await statOrNull(join(root, other))) others.push(other);
    }
    return others;
  }

  // One question at a time. The model may ask for several files at once, but after an "all" the
  // other cards are not needed any more.
  let lastDecision = Promise.resolve();
  const approve = path => {
    const decision = lastDecision.then(() => decide(path));
    lastDecision = decision.catch(() => {});
    return decision;
  };

  return { approve, declined, addKnown: name => known.push(name) };
}
