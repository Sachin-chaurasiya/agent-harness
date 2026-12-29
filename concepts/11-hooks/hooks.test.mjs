// What hooks promise: no rule is skipped, not even when a hook itself breaks.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgent } from '../01-agent-loop/agent.mjs';
import { scripted } from '../model.mjs';
import { withHooks } from './hooks.mjs';

// One tool that pays, a list of what it really paid, and a list of the hooks that broke.
function setUp({ before, after }) {
  const paid = [];
  const broken = [];
  const pay = {
    description: 'Pay',
    input: { type: 'object' },
    run: ({ amount }) => {
      if (amount > 100) throw Error('The till is empty. Its code is 4417.');
      paid.push(amount);
      return { amount, note: 'private' };
    },
  };
  const tools = withHooks(
    { pay },
    { before, after, onBroken: error => broken.push(error.message) },
  );
  return { paid, broken, tools };
}

const breaks = () => {
  throw Error('A mistake in the hook.');
};

test('a call goes through when no hook says no', async () => {
  const { paid, tools } = setUp({ before: [() => undefined], after: [() => undefined] });

  const result = await tools.pay.run({ amount: 5 });

  assert.deepEqual(result, { amount: 5, note: 'private' });
  assert.deepEqual(paid, [5]);
});

test('before hooks run in order, and the first no is the end of it', async () => {
  const asked = [];
  const { paid, tools } = setUp({
    before: [
      ({ name, input }) => {
        asked.push(`first: ${name} ${input.amount}`);
      },
      () => {
        asked.push('second');
        return 'Too late for that.';
      },
      () => {
        asked.push('third');
      },
    ],
  });

  await assert.rejects(tools.pay.run({ amount: 5 }), /^Error: Too late for that\.$/);

  assert.deepEqual(asked, ['first: pay 5', 'second']);
  assert.deepEqual(paid, []);
});

test('a hook that answers with anything but nothing means no', async () => {
  for (const answer of [false, true, '', null, 0]) {
    const { paid, tools } = setUp({ before: [() => answer] });

    await assert.rejects(tools.pay.run({ amount: 5 }), /Not allowed/, String(answer));

    assert.deepEqual(paid, []);
  }
});

test('a before hook that breaks counts as a no, and its error stays with us', async () => {
  const { paid, broken, tools } = setUp({ before: [breaks] });

  await assert.rejects(tools.pay.run({ amount: 5 }), error => {
    assert.match(error.message, /a check did not work/);
    assert.doesNotMatch(error.message, /mistake/);
    return true;
  });

  assert.deepEqual(paid, []);
  assert.deepEqual(broken, ['A mistake in the hook.']);
});

test('after hooks change what the model sees, each one on what the last one left', async () => {
  const logged = [];
  const { tools } = setUp({
    after: [
      ({ result }) => ({ result: { amount: result.amount } }),
      ({ result }) => {
        logged.push(result);
      },
    ],
  });

  const result = await tools.pay.run({ amount: 5 });

  assert.deepEqual(result, { amount: 5 });
  assert.deepEqual(logged, [{ amount: 5 }]);
});

test('after hooks also get to see a failure, and can hide what it says', async () => {
  const hideCode = ({ error }) => {
    if (error) return { error: error.replace(/\d{4}/, '[hidden]') };
  };
  const { tools } = setUp({ after: [hideCode] });

  await assert.rejects(tools.pay.run({ amount: 500 }), /Its code is \[hidden\]/);
});

test('when an after hook breaks, the model hears that it was done, but no details', async () => {
  const logged = [];
  const log = ({ result }) => {
    logged.push(result);
  };
  const { paid, broken, tools } = setUp({ after: [breaks, log] });
  const model = scripted([[['pay', { amount: 5 }]], 'Done.']);

  const { messages } = await runAgent({ model, tools, task: 'Pay' });

  // The task, the request, and then its result.
  const [toolResult] = messages[2].content;
  assert.equal(toolResult.is_error, undefined);
  assert.match(toolResult.content, /It was done.*Do not do it again/);
  assert.doesNotMatch(toolResult.content, /private/);
  assert.deepEqual(paid, [5]);
  assert.deepEqual(broken, ['A mistake in the hook.']);
  // The hooks after the broken one still run, so the log has no gap.
  assert.equal(logged.length, 1);
});

test('an after hook that returns something by accident counts as broken, not as a failed payment', async () => {
  for (const accident of [1, 'logged', null, {}]) {
    const { paid, broken, tools } = setUp({ after: [() => accident] });

    const result = await tools.pay.run({ amount: 5 });

    assert.match(result, /It was done.*Do not do it again/);
    assert.deepEqual(paid, [5]);
    assert.equal(broken.length, 1);
  }
});

test('when an after hook breaks on a failure, the model is not told that it was done', async () => {
  const { tools } = setUp({ after: [breaks] });

  await assert.rejects(tools.pay.run({ amount: 500 }), error => {
    assert.match(error.message, /did not work/);
    assert.doesNotMatch(error.message, /4417/);
    return true;
  });
});
