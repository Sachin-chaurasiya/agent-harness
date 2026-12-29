# 1. The agent loop

**What makes a model an agent?** Ask a model "What is in my folder?" and it can only guess. It reads text and writes text, and it can't see your computer.

So you give it a list of things it may ask for, called **tools**. A tool is a function in your code, with a description that the model can read. The model asks for one, your code runs it, and you send back the result. Now it may need another one. Repeat until it has nothing left to ask for. That loop is what makes a model an agent.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-loop-dark.png">
  <img alt="The harness drawing with the loop highlighted: what the model sees, the model, the tools, and the result going back around." src="../../docs/images/harness-loop-light.png">
</picture>

## Run it

```bash
npm run lesson:1
```

The model is asked a question about this very folder. It can't see your files, so it has to ask for tools: first to list the files, then to read what looks useful.

## How it works

A request for a tool is only a piece of text in a fixed form. The model writes this:

```js
{ type: 'tool_use', id: 'call-2', name: 'read_file', input: { name: 'agent.mjs' } }
```

Your code runs `read_file` and sends this back:

```js
{ type: 'tool_result', tool_use_id: 'call-2', content: 'what the file says' }
```

The comment at the top of [model.mjs](../model.mjs) shows everything that goes to a model and comes back. Read it first if you have never called one.

The whole loop is `runAgent` in [agent.mjs](agent.mjs), about 40 lines. Each time around:

1. **Ask.** Send the full conversation. The model remembers nothing between calls, so you send it all, every time, and it grows with each step. [Lesson 12](../12-long-conversations/) shows what you can do about that.
2. **Check.** If the model did not ask for a tool, the run is over.
3. **Act.** Run each tool it asked for. The model only *asks*; your code is the only thing that acts.
4. **Report.** Add the results to the conversation and go around again.

Two details:

- **A failed tool goes back as a message, not a crash.** The model can often correct itself.
- **Stopping is not the same as finishing.** Running out of steps, or being cut off mid-sentence, is returned as `finished: false`.

## Try breaking it

- Add `maxSteps: 1` to the call in [run.mjs](run.mjs). What does it say about being finished?
- 🔑 Make `read_file` always throw an error. What does the model do next?
- 🔑 Remove the line that adds the model's reply to `messages`. Why does it now end in an error?

## In a real agent

The [file organizer](../../agents/file-organizer/) once treated a run that hit its limit as complete and swept the leftover files into a folder called "Other". Its harness had reported the status "completed", and the limit was in a separate field nobody read. That is why this loop returns `finished` with every answer.

Next: [2. Tools](../02-tools/)
