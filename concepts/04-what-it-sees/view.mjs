// Whatever a tool returns is sent to the model. This is the last place to decide what it may see.
const SECRETS = [
  /\b(?:sk|pk|key|token)[-_][A-Za-z0-9_-]{12,}/g,
  /(?<=(?:password|secret|token|(?:api|access)[_-]?key)["']?\s*[:=]\s*["']?)(?!\[hidden\])[^\s"',}]+/gi,
];

export function redact(text) {
  let found = 0;
  for (const pattern of SECRETS) text = text.replace(pattern, () => { found++; return '[hidden]'; });
  return { text, found };
}

export const withView = (tool, limit = 500) => ({
  ...tool,
  run: async input => {
    // Hide first, then cut. The other way round, half a key at the cut no longer looks like a key and slips through.
    // The model reads error messages too, and those can quote the very line that holds the secret.
    let result;
    try { result = await tool.run(input); } catch (error) { throw Error(redact(error.message).text.slice(0, limit)); }
    const { text, found } = redact(String(result));
    const view = { text: text.slice(0, limit) };
    if (text.length > limit) view.cut = `Only the first ${limit} of ${text.length} characters are shown.`;
    if (found) view.hidden = `${found} secret values were hidden.`;
    return view;
  },
});
