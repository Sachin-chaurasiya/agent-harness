// Short helpers for describing a tool's input to the model, in the JSON Schema format it expects.

export const text = description => ({ type: 'string', ...(description && { description }) });

// Every field is required. A model tends to skip optional ones, and then the tool has to guess.
export const object = properties => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
});
