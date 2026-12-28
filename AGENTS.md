# Working on this repository

Rules for anyone who changes code here, whether a person or an AI agent.

**People come here to learn by reading the code.** If a newcomer has to decode a line, it is wrong, even when it works. Shorter is not better. Easier to follow is better.

For what makes a good lesson or agent, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Write code that reads from top to bottom

- **One step per line.** Don't check, change and report something in the same line.
- **Name the steps.** If a condition or a chain of calls needs a second look, give its parts names.
- **Use whole words.** `opponent`, not `opp`. `attempt`, not `n`. A single letter is fine only for `x` and `y`, or `a` and `b` when sorting.
- **Keep functions short.** One job each, and about 40 lines at most. A long function is several short ones waiting to be named. (One that only holds a few small functions together may be longer.)
- **Main story first.** The function a reader should start with comes near the top, and its helpers follow.
- **No tricks.** No nested `? :`, no assignment inside an expression, no `&&` or `,` in place of `if`. Return early instead of nesting.
- **No unexplained numbers.** Give a limit a name, and say why it has that value if it isn't obvious.

## Split by responsibility

- **One subject per file.** If you need "and" to say what a file does, split it.
- About 200 lines is a good time to ask whether a file does too much. The answer may be no.
- Keep the rules apart from the outside world: what is allowed goes in one file, and the web, the disk and the screen go in others. Then the rules can be tested alone.
- Don't build for a future that isn't here. No options nobody uses, and no layer with only one thing behind it.

## Comments say why

- **Start each file with what it is for.** If the folder has several files, the main one says where to start and what the others do.
- **Before a step that could surprise someone, say why it is there:** the danger it prevents, what went wrong without it, or why the simpler way doesn't work.
- **Don't repeat the code in words.** If a comment says *what* a line does, a better name can usually replace it.
- Use plain words and full sentences. Explain a term the first time it appears.
- When you move or change code, move or change its comment too. A wrong comment is worse than none.

```js
// Avoid: three things happen at once, and nothing says why.
const out = people.find(({ points, failed, cut }) => !points.length && (cut || failed));

// Prefer: each step has a name, and the comment gives the reason.
// Having no evidence is a fair reason to lose. Never having had the chance to find any is not.
function hadNoFairChance(side) {
  const hasNoEvidence = side.points.length === 0;
  const wasBlocked = side.cutShortBy !== null || side.everySearchFailed;
  return hasNoEvidence && wasBlocked;
}
```

## Tests are for reading too

- The name says what is promised, in plain words.
- Prepare, act, check, with a blank line between them.
- Test what the code promises, not how it is written.

## Before you say it is done

```bash
npm run format        # lays out the code the same way everywhere
npm test              # the lessons
npm --prefix agents/courtroom test
npm --prefix agents/file-organizer test
npm --prefix agents/support-desk test
```

- If you only made code easier to read, its behaviour must not change. Don't edit a test to make it pass.
- Read your change once more as someone who has never seen this repository.
- If a file moved or was split, update the READMEs that link to it.
- Never commit keys, `.env` files or real personal files.
