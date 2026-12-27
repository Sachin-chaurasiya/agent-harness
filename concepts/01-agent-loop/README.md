# 1. The agent loop

**What makes a model an agent?** A loop. The model says what it wants to do, your code does it, and the result goes back to the model, until it has nothing left to ask for.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-loop-dark.png">
  <img alt="The harness drawing with the loop highlighted: a tool's result goes back to what the model sees." src="../../docs/images/harness-loop-light.png">
</picture>

## Run it

```bash
npm run lesson:1
```

The model is asked a question about this very folder. It can't see your files, so it has to ask for tools: first to list the files, then to read what looks useful.

## How it works

The whole loop is `runAgent` in [agent.mjs](agent.mjs), about 40 lines. Each time around:

1. **Ask.** Send the full conversation. The model remembers nothing between calls, so you send it all, every time. In a long task that grows with each step, and real agents then replace the oldest part with a summary. These lessons stay short enough not to need that.
2. **Check.** If the model did not ask for a tool, the run is over.
3. **Act.** Run each tool it asked for. The model only *asks*; your code is the only thing that acts.
4. **Report.** Add the results to the conversation and go around again.

Two details:

- **A failed tool goes back as a message, not a crash.** The model can often correct itself.
- **Stopping is not the same as finishing.** Running out of steps, or being cut off mid-sentence, is returned as `finished: false`.

## Try breaking it

- Add `maxSteps: 1` to the call in [run.mjs](run.mjs). What does it say about being finished?
- Make `read_file` always throw an error. What does a real model do next?
- Remove the line that adds the model's reply to `messages`. Why does a real model now refuse to go on?

## In a real agent

The [file organizer](../../agents/file-organizer/) once treated a run that hit its limit as complete and swept the leftover files into a folder called "Other". Its harness had reported the status "completed", and the limit was in a separate field nobody read. That is why this loop returns `finished` with every answer.

Next: [2. Tools](../02-tools/)
