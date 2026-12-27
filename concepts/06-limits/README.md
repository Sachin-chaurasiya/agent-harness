# 6. Limits

**When should an agent stop, and what about the work that is left?** Every agent needs a limit, or one bad day becomes a large bill. But a limit that cuts work off must say so, and the rest must not be forgotten.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-limits-dark.png">
  <img alt="The harness drawing with Limits highlighted: when to stop." src="../../docs/images/harness-limits-light.png">
</picture>

## Run it

```bash
npm run lesson:6
```

Twelve files are sorted in rounds of five. Each run is cut off on purpose, right after it acts and before it can say "done". Watch the two answers disagree: the run says it is not finished, while the folder shows the files have moved.

## How it works

[limits.mjs](limits.mjs) has two small parts:

- **`withBudget`** counts the tokens used and stops asking when they are spent. The loop from lesson 1 then reports `finished: false`, without a single change.
- **`inRounds`** splits a big job into rounds, and gives whatever is left to the next one.

The important line is the one that calls `left()` after every round. It looks at the folder itself. Neither "done" nor "cut off" tells you what really happened.

A round that achieves nothing ends the job. Trying the same thing again would only cost more.

## Try breaking it

- Set the budget to `500`. Where does it stop with a real model, and what is left?
- Make `move_file` always fail. Does the job end, and does it say so honestly?
- Remove the check for progress and make `move_file` fail again. Be ready to press Ctrl+C.

## In a real agent

The [file organizer](../../agents/file-organizer/) used to give up on leftovers after a single round and put them in a folder called "Other". Now it works in rounds of up to 40 files, and a round that is cut off is followed by another. Only files that a finished round missed still go to "Other".

Before: [5. Memory](../05-memory/). Next: [7. Recovery](../07-recovery/)
