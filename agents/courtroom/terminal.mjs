// Writing to the terminal and asking the person something there.

import { createInterface } from 'node:readline/promises';
import { stripVTControlCharacters, styleText } from 'node:util';

// Web pages and models write some of this text. Hidden characters in it could otherwise move the
// cursor, change colors or rewrite what is already on the screen.
export const clean = text =>
  stripVTControlCharacters(String(text)).replace(/[\p{Cc}\p{Cf}]+/gu, ' ');

export const say = (line = '', style = 'reset') => console.log(styleText(style, line));

// Returns what the person typed, or nothing if they stop the program or don't start typing in time.
export async function ask(label, { stop, seconds }) {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  // While a question is open, Ctrl+C reaches the question and not the program.
  input.on('SIGINT', () => stop.abort());

  const timeUp = new AbortController();
  const timer = seconds && setTimeout(() => timeUp.abort(), seconds * 1000);
  // Someone who has started typing should never be cut off in the middle of a sentence.
  const stopClock = () => clearTimeout(timer);
  process.stdin.once('keypress', stopClock);

  try {
    const signal = AbortSignal.any([stop.signal, timeUp.signal]);
    const answer = await input.question(label, { signal });
    return answer.trim();
  } catch {
    console.log();
    return '';
  } finally {
    stopClock();
    process.stdin.off('keypress', stopClock);
    input.close();
  }
}
