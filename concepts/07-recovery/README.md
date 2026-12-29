# 7. Recovery

**What if the agent did the wrong thing, or stopped halfway?** Permission prevents some mistakes. For the rest, write down every change, so that each can be taken back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-recovery-dark.png">
  <img alt="The harness drawing with Recovery highlighted: undo and continue." src="../../docs/images/harness-recovery-light.png">
</picture>

## Run it

```bash
npm run lesson:7
```

An agent moves three files. In the meantime you write a new file with the same name as one of them. Then everything is undone, except what would destroy your new work.

## How it works

[journal.mjs](journal.mjs) keeps a plain list of moves, one per line:

- **Write the note first, then move the file.** If the power fails in between, there is a note about a move that never happened, and undo can see that. The other way round, there is a move that nobody knows about.
- **Undo backwards.** Later moves can depend on earlier ones.
- **Check before every step back.** The world may have changed since. If something else is in the old place, leave both files alone and say why.
- **Never overwrite.** Not while moving, and not while undoing.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/undo-dark.png">
  <img alt="Two rows. While the agent works: write a note, then move the file, for each file in turn. During undo, from the last note to the first: look at both places, then put the file back, or leave it alone if something new is in its old place." src="../../docs/images/undo-light.png">
</picture>

## Try breaking it

- Undo from first to last instead of backwards, and run `npm test`. Which file never gets home?
- Remove the check for something in the old place. Run the lesson. The list of files looks fine, but what does the letter say now?
- Think of an action that can't be undone, such as sending an email. Which lesson helps there instead?

## In a real agent

The [file organizer](../../agents/file-organizer/) can undo a whole run, or continue one that was stopped, from a similar list. It used to write each note after the move, the very mistake this lesson warns about. Now it writes the note first, and checks after a crash whether the last moves really happened. After an undo in testing, every one of its 48 files was back in its old place, unchanged.

Before: [6. Limits](../06-limits/). Next: [8. Showing the work](../08-showing-work/)
