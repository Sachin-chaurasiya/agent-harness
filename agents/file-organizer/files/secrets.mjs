// Finds API keys and passwords in a text and blacks them out.
//
// It knows common formats only. A password in an ordinary sentence gets through.

const MARK = '[REDACTED]';

// Keys that can be recognized by their own shape.
const KEY_FORMATS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g,
  /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{20,}/g, // Anthropic, OpenAI
  /(?<![A-Za-z0-9])(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g, // Stripe
  /(?<![A-Za-z0-9])whsec_[A-Za-z0-9+/=]{20,}/g, // Webhooks
  /(?<![A-Za-z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])/g, // AWS
  /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g, // GitHub
  /(?<![A-Za-z0-9])glpat-[A-Za-z0-9_-]{20,}/g, // GitLab
  /(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]{35}/g, // Google
  /(?<![A-Za-z0-9])(?:xox[abeprs]|xapp)-[A-Za-z0-9-]{10,}/g, // Slack
  /(?<![A-Za-z0-9])(?:hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{36})/g, // Hugging Face, npm
  /(?<![A-Za-z0-9])SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{30,}/g, // SendGrid
  /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
];

// Any other long value counts as a secret if the words before it say so, as in `API_KEY=...` or
// `my api key is ...`. Two limits keep these patterns honest:
// - The value must have a digit in it. Otherwise "API_KEY=your-api-key-goes-here" would match.
// - They look for that digit in the next 200 characters only. Without a limit, a file full of
//   half-written secrets takes far too long to check.
const NAMED_SECRET =
  /((?:api|access|secret|private|auth)[ _-]?(?:key|token)|client[ _-]?secret|(?:bearer|auth|access)[ _-]?token|secret|passw(?:or)?d)(["'`]?\s*(?:[:=]+>?|\bis\b)\s*["'`]?(?:bearer\s+)?)(?=[A-Za-z_+/=.~-]{0,200}\d)([A-Za-z0-9_+/=.~-]{16,})/gi;
const BEARER_TOKEN = /(\bbearer\s+)(?=[A-Za-z_+/=.~-]{0,200}\d)([A-Za-z0-9_+/=.~-]{20,})/gi;

export function redactKeys(text) {
  let count = 0;
  const blackOut = () => {
    count++;
    return MARK;
  };

  let redacted = text;
  for (const format of KEY_FORMATS) redacted = redacted.replace(format, blackOut);
  // The words before the value stay, so the reader can still tell what was there.
  redacted = redacted.replace(NAMED_SECRET, (match, name, gap) => name + gap + blackOut());
  redacted = redacted.replace(BEARER_TOKEN, (match, word) => word + blackOut());

  return { text: redacted, count };
}
