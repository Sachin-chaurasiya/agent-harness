// Every limit of a case, in one place, so you can see at a glance what a case may cost.

export const LIMITS = {
  // What each side may do in round 1 and in round 2.
  // Round 2 is smaller because it is for answering the other side, not for starting over.
  1: { searches: 3, points: 3 },
  2: { searches: 2, points: 2 },

  // How often one side may go around the agent loop in one round.
  steps: 10,

  // The judge reads twice, and each time may go around this often. A ruling that doesn't hold up is
  // sent back, but not forever.
  judgeSteps: 4,
  refusedRulings: 2,

  // What one side may read and write in the whole case, and the judge as well. This caps the bill.
  tokens: 200_000,
};

// The other side and the judge read these texts too, so one long text would cost money many times.
export const MAX_CHARACTERS = { claim: 400, answer: 800, fact: 500 };
