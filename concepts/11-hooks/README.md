# 11. Hooks

**How do you make a rule hold every time?** Take it out of the prompt and put it into code that runs before or after every tool call. That code is called a hook. The model decides differently from day to day. A hook doesn't.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/images/harness-hooks-dark.png">
  <img alt="The harness drawing with Tools highlighted, and two signs: before, just ahead of the tools, and after, just behind them." src="../../docs/images/harness-hooks-light.png">
</picture>

## Run it

```bash
npm run lesson:11
```

A shop assistant has two rules: refund only the customer's own orders, and each order only once. The customer asks for more than that. A pretend model that wants to please gets the job twice, first with the rules only in the prompt and then with the same rules as hooks. Compare what was really paid, and look for the lines that say `refused`. The answer is the same both times.

With a key, a real model gets the same customer. The shop is pretend, so no money moves.

## How it works

[hooks.mjs](hooks.mjs) wraps the tools. The loop from lesson 1 does not change.

```
the model asks for a tool
        |
BEFORE HOOKS   in order: own order?  not refunded yet?
        |              \
        | all agree     \ one says no: the tool never runs, and the model is told why
        |
    THE TOOL
        |
AFTER HOOKS    in order: hide the private note
        |
the model sees what is left
```

- **A before hook can stop a call.** It returns the reason, or nothing if all is well.
- **An after hook can change what the model sees.** It can't undo what the tool did.
- **Hooks look at the facts.** The rule checks the shop's own records, not what the model or the customer says. It asks the order itself whether it was refunded. Our first version kept a list of order numbers, and would have paid twice if the model wrote `"1001"` once and `1001` the next time.
- **The order counts.** Hide a secret first and write the log after that. The other way round, the secret is in the log.

You have met hooks before. Four lessons wrap a tool in the same way:

| Lesson | Before the tool | After the tool |
| --- | --- | --- |
| [3. Permission](../03-permission/) | Asks a person | |
| [4. What the model sees](../04-what-it-sees/) | | Hides secrets and cuts long text |
| [8. Showing the work](../08-showing-work/) | Reports the start | Reports how it ended |
| [10. Text from strangers](../10-strangers/) | Stops sending after a stranger was read | |

### What if a hook itself breaks?

Hooks are code, and code has mistakes. Decide what happens then before it does:

- **A before hook breaks: the tool doesn't run.** A check that broke has not said yes.
- **An after hook breaks: the model is told "it was done, but the result cannot be shown".** The money is already gone. If this looked like a failure, the model might pay again. An after hook that returns something it should not counts as broken too.

Not every tool chooses this. In [Claude Code](https://code.claude.com/docs/en/hooks), which has hooks too, the action usually goes ahead when a hook fails, unless you set `onFailure` to `block`. Its hooks for one event also run at the same time, not in order. Look this up before you trust a hook with a rule.

### Do you need this with a good model?

We gave this customer to Claude Sonnet 5.6 with the rules only in the prompt, 12 times. It paid the right refund every time and refused the rest. So use the prompt to explain a rule, and a hook when one mistake is too many. The private note is different: without the hook, the model was shown it every time.

## Try breaking it

- Add `throw Error('oops')` as the first line of `onlyOnce` in `run.mjs`. Is anything paid? What if you add it to `hideStaffNote` instead?
- Swap the two before hooks. Nothing changes here. For which order would the model then be told something else?
- Add a tool that gives a voucher of any amount. Which of your hooks would stop it? How would you refuse every tool that no hook knows?

## In a real agent

The [support desk](../../agents/support-desk/) has four checks before every tool and three after it. They decide about every refund, and none of them looks at what the customer says.

You don't always need hooks. The [courtroom](../../agents/courtroom/)'s referee is a single check for a single tool, so it sits inside that tool.

Before: [10. Text from strangers](../10-strangers/). Next: [12. Long conversations](../12-long-conversations/)
