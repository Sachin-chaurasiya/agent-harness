# 6. Limits

**When should an agent stop, and what about the work that is left?** Every agent needs a limit, or a model that keeps asking can cost a lot of money. But a limit that cuts work off must say so, and the rest must not be forgotten.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-limits-dark.png">
  <img alt="The harness drawing with Limits highlighted: when to stop." src="../../docs/images/harness-limits-light.png">
</picture>

## Run it

```bash
npm run lesson:6
```

First, a pretend model never stops asking for the same tool. Its budget ends the run.

Then twelve files are sorted in rounds of five. Each run is cut off on purpose, right after it acts and before it can say "done". Watch the two answers disagree: the run says it is not finished, while the folder shows the files have moved.

## How it works

[limits.mjs](limits.mjs) has two small parts:

- **`withBudget`** counts the tokens used and stops asking when they are spent. A token is a piece of a word, and it is what you pay for. The loop from lesson 1 then reports `finished: false`, without a single change.
- **`inRounds`** splits a big job into rounds, and gives whatever is left to the next one.

The important line is the one that calls `left()` after every round. It looks at the folder itself. Neither "done" nor "cut off" tells you what really happened.

A round that achieves nothing ends the job. Trying the same files again would only cost more. The price is that files after them are not tried either, even if they would have worked.

Two more reasons to stop belong in every real agent:

- **A person wants it to stop.** Check for that before every model call and before every action. The [file organizer](../../agents/file-organizer/) once said "stopped" while files were still moving.
- **The model is busy or out of reach.** Wait a little, try again once or twice, then give up and say why. Don't try again with a wrong key, because it won't get better. Asking the model twice is harmless, but paying twice is not. So before you repeat an action, look whether it already happened. The [courtroom](../../agents/courtroom/) stops at once and tries again once, both in [model-guards.mjs](../../agents/courtroom/model-guards.mjs).

## Try breaking it

- 🔑 Set `MAX_TOKENS` to `500`. Where does it stop, and what is left?
- Make `move_file` always fail. Does the job end, and does it say so honestly?
- Remove the check for progress and make `move_file` fail again. Without a key, the prepared replies run out and it ends in an error. With one, be ready to press Ctrl+C: the budget stops the model, but what stops the rounds?

## In a real agent

The [file organizer](../../agents/file-organizer/) used to give up on leftovers after a single round and put them in a folder called "Other". Now it works in rounds of up to 40 files, and a round that is cut off is followed by another. Only files that a finished round missed still go to "Other".

Before: [5. Memory](../05-memory/). Next: [7. Recovery](../07-recovery/)
