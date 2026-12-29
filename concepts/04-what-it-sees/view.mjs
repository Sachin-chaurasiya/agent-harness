// Whatever a tool returns is sent to the model. This is the last place to decide what it may see:
// secrets are hidden, long text is cut, and the model is told about both.

// Everything the model reads costs time and money, on every later step too.
const MAX_CHARACTERS = 500;

// Text that looks like a key by itself, such as "sk-" and then at least 12 more characters.
const KEYS = /\b(?:sk|pk|key|token)[-_][A-Za-z0-9_-]{12,}/g;

// Text that is a secret because of the name in front of it, such as the value in "password: ...".
// The name stays, so the model can still tell what was there: (?<=...) means "only right after
// this". And (?!...) means "but not this", so what is already hidden isn't counted twice.
const NAMED_SECRETS =
  /(?<=(?:password|secret|token|(?:api|access)[_-]?key)["']?\s*[:=]\s*["']?)(?!\[hidden\])[^\s"',}]+/gi;

// Wraps a tool, so that neither the tool nor the loop has to know about any of this.
export const withView = (tool, limit = MAX_CHARACTERS) => ({
  ...tool,
  run: async input => {
    const result = await runWithSafeErrors(tool, input, limit);

    // Hide first, then cut. The other way round, half a key at the cut no longer looks like a key
    // and slips through.
    const { text, found } = redact(asText(result));
    const view = { text: text.slice(0, limit) };

    // Without these notes, the model may take half a file for the whole truth.
    if (text.length > limit) {
      view.cut = `Only the first ${limit} of ${text.length} characters are shown.`;
    }
    if (found > 0) view.hidden = `${found} secret values were hidden.`;
    return view;
  },
});

// A tool may return a list or an object. String() would turn that into "[object Object]".
function asText(result) {
  if (typeof result === 'string') return result;
  return JSON.stringify(result) ?? '';
}

// The model reads error messages too, and those can quote the very line that holds the secret.
async function runWithSafeErrors(tool, input, limit) {
  try {
    return await tool.run(input);
  } catch (error) {
    const { text } = redact(error.message);
    throw Error(text.slice(0, limit));
  }
}

// Replaces every secret it recognizes, and counts them. Patterns only catch what they know, so this
// lowers the risk and does not remove it.
export function redact(text) {
  let found = 0;
  const hide = () => {
    found++;
    return '[hidden]';
  };

  const withoutKeys = text.replace(KEYS, hide);
  const withoutSecrets = withoutKeys.replace(NAMED_SECRETS, hide);
  return { text: withoutSecrets, found };
}
