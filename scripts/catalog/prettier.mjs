import { parsers as babel } from "prettier/plugins/babel";

// Prettier preserves a newline after an opening brace. Force it through the
// product level and let printWidth decide how to wrap editions and inclusions.
/** @param {string} source */
function preprocess(source) {
  let depth = 0;
  return source.replace(/"(?:[^"\\]|\\.)*"|\{\s*|\}/g, (token) => {
    if (token.startsWith("{")) return ++depth <= 3 ? "{\n" : "{";
    if (token === "}") depth--;
    return token;
  });
}

export const parsers = { json: { ...babel.json, preprocess } };
