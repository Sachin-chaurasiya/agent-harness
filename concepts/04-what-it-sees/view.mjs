// Whatever a tool returns is sent to the model. This is the last place to decide what it may see.
const SECRETS = [
  /\b(?:sk|pk|key|token)[-_][A-Za-z0-9_-]{12,}/g,
  /(?<=\b(?:password|secret|api_?key)\s*[:=]\s*)(?!\[hidden\])\S+/gi,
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
    const { text, found } = redact(String(await tool.run(input)));
    const view = { text: text.slice(0, limit) };
    if (text.length > limit) view.cut = `Only the first ${limit} of ${text.length} characters are shown.`;
    if (found) view.hidden = `${found} secret values were hidden.`;
    return view;
  },
});
