# 9. Testing

**How do you test something that answers differently every time?** Split it. The model is unpredictable, but the harness is ordinary code. Test the harness with pretend models that misbehave on purpose.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-testing-dark.png">
  <img alt="The harness drawing with Testing highlighted: with no model." src="../../docs/images/harness-testing-light.png">
</picture>

## Run it

```bash
npm run lesson:9
```

Six pretend models get the same small job. One does it well. The others reach outside the folder, invent a tool, never stop, are cut off mid-sentence, or claim work they never did. No real model is asked, so this lesson is always free.

## How it works

[trouble.mjs](trouble.mjs) uses the real loop from lesson 1 and the real tools from lesson 2. Only the model is replaced.

- **Check the facts, not the words.** Each trial looks at the folder afterwards. What the model answered does not matter.
- **Test for bad days.** With a real model you can only wait for one. A pretend one has it on demand.
- **Know what your tests can't tell you.** They show that the harness is safe. They say nothing about whether a real model does the job *well*. For that, run it with a real one and look.

Look at the last row of the table: finished, but not sorted. The loop can't catch a false claim. Checking the folder, as in lesson 6, can.

## Try breaking it

- Remove the check in `plain()` in [lesson 2](../02-tools/tools.mjs) and run this again. Which column changes?
- Add a model that moves the same file twice. What do you expect to happen?
- Add a model that puts files in the wrong folder. Can any of these checks notice?

## In a real agent

All 17 tests of the [file organizer](../../agents/file-organizer/) run without a model. But every lesson here was also run with a real one, and that corrected four of them. Prepared replies are what you *think* a model does.

Before: [8. Showing the work](../08-showing-work/). That was the last lesson. Now see them all at work in the [file organizer](../../agents/file-organizer/).
