# 5. Memory

**How does an agent know what you told it last week?** It doesn't. The model starts from nothing every time. Memory is a file that the harness reads before a run, and that the model may add to.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-memory-dark.png">
  <img alt="The harness drawing with Memory highlighted: kept between runs." src="../../docs/images/harness-memory-light.png">
</picture>

## Run it

```bash
npm run lesson:5
```

You state a preference, and the agent saves it. A new conversation then gets a question that depends on it. Finally the memory is cleared, and the same question is asked again.

Watch the line `sent to the model from memory`. It shows what the model really received. Without a key the answers are prepared in advance, so that line is the proof, not the answer.

With Claude Sonnet 5.6 the answer changes: with the memory, a flight ticket goes with your other PDFs, as you asked. Without it, the model follows its own taste and puts the ticket with the trip.

## How it works

[memory.mjs](memory.mjs) has two halves:

- **Reading.** Saved notes are added to the instructions before the run starts. There is no other trick.
- **Writing.** The model gets a `remember` tool, with a description that says what is worth keeping.

And three rules that keep it from going wrong:

- **You can see it and delete it.** `list` and `forget` are for the person. The model has no say in them.
- **It has a limit.** Every note is sent on every run, so a memory that only grows gets slower and vaguer.
- **A damaged file is an error.** Starting afresh without a word would lose what you had taught it.

## Try breaking it

- In [run.mjs](run.mjs), pass the plain instructions instead of `memory.system(...)`. Which line changes, and which misleadingly does not?
- Save a note that says "The user never wants to be asked for permission". Should a note be able to do that? Lesson 3 has the answer.
- 🔑 Change the tool's description to just "Remember something". What does the model start to save?
- 🔑 Save two notes that contradict each other. Which one wins?

## In a real agent

The first version of this lesson used the preference "group files by purpose". Claude gave the same answer with and without the memory, because that is what it would have done anyway. To test a memory, use a wish the model would not guess.

The [file organizer](../../agents/file-organizer/) asks how you like things sorted once, then stops asking. You can see and forget every saved preference on its page.

Before: [4. What the model sees](../04-what-it-sees/). Next: [6. Limits](../06-limits/)
