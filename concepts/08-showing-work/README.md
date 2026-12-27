# 8. Showing the work

**How do you let people trust something they can't see?** Show each action as it happens, in plain words, and take every number from what happened, not from what the model says about it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-showing-dark.png">
  <img alt="The harness drawing with Showing work highlighted: so people can trust it." src="../../docs/images/harness-showing-light.png">
</picture>

## Run it

```bash
npm run lesson:8
```

Three files should be moved, but one of them does not exist. You see each step live. Then a second viewer joins late and gets the same story.

## How it works

[feed.mjs](feed.mjs) keeps one list of events, and everything on screen is drawn from it:

- **Started, done, failed.** Showing the start matters: it tells people what the agent is busy with now.
- **Plain words.** "Moved bill.pdf to Papers", not `move_file {"name":...}`.
- **Show failures too**, and any tool that has no words of its own yet.
- **Late viewers catch up.** Reloading a page should not lose the story, or stop the work.

The feed knows only what a tool reports. A tool the model made up never runs, so it is not shown. A tool that moves many files and lists its own failures, as in [lesson 2](../02-tools/), still counts as done.

Real Claude reported the missing file correctly in our run. The counts still come from the feed, because "usually right" is not good enough for a number people act on.

## Try breaking it

- Remove the `failed` event. Does anything on screen still tell you that a file is missing?
- Add a second tool without adding words for it, and a call to it in the prepared replies. What do people see?
- Count successes from the model's own summary instead. How would you even do that reliably?

## In a real agent

After sorting 48 files, the [file organizer](../../agents/file-organizer/) once closed with "I sorted all eight items". The model only knew about its last round. The page now counts for itself, and the model's words are kept as a comment in the log.

Before: [7. Recovery](../07-recovery/). Next: [9. Testing](../09-testing/)
