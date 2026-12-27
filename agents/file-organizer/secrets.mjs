// Matches well-known key formats, plus long values assigned to a secret-sounding name.
const FORMATS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g,
  /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{20,}/g, // Anthropic, OpenAI
  /(?<![A-Za-z0-9])(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g, // Stripe
  /(?<![A-Za-z0-9])whsec_[A-Za-z0-9+/=]{20,}/g,
  /(?<![A-Za-z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Za-z0-9])/g, // AWS
  /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g,
  /(?<![A-Za-z0-9])glpat-[A-Za-z0-9_-]{20,}/g,
  /(?<![A-Za-z0-9])AIza[A-Za-z0-9_-]{35}/g, // Google
  /(?<![A-Za-z0-9])(?:xox[abeprs]|xapp)-[A-Za-z0-9-]{10,}/g, // Slack
  /(?<![A-Za-z0-9])(?:hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{36})/g,
  /(?<![A-Za-z0-9])SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{30,}/g, // SendGrid
  /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
];
const ASSIGNED = /((?:api|access|secret|private|auth)[ _-]?(?:key|token)|client[ _-]?secret|(?:bearer|auth|access)[ _-]?token|secret|passw(?:or)?d)(["'`]?\s*(?:[:=]+>?|\bis\b)\s*["'`]?(?:bearer\s+)?)(?=[A-Za-z_+/=.~-]{0,200}\d)([A-Za-z0-9_+/=.~-]{16,})/gi;
const BEARER = /(\bbearer\s+)(?=[A-Za-z_+/=.~-]{0,200}\d)([A-Za-z0-9_+/=.~-]{20,})/gi;
const MARK = '[REDACTED]';

export function redactKeys(text) {
  let count = 0;
  const hit = prefix => { count++; return prefix + MARK; };
  for (const format of FORMATS) text = text.replace(format, () => hit(''));
  text = text.replace(ASSIGNED, (_, name, gap) => hit(name + gap)).replace(BEARER, (_, prefix) => hit(prefix));
  return { text, count };
}
