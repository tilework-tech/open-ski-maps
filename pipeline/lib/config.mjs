import { compile } from "./validate.mjs";

const problems = compile(new URL("../config.schema.json", import.meta.url));

/** Check a config.json and fill in its defaults. Throws on unknown keys. */
export function resolveConfig(input) {
  const errors = problems(input);
  if (errors.length) throw new Error("config.json: " + errors.join("; "));
  const { $schema, ...config } = input;
  const state = config.state.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return {
    country: "US",
    id: config.slug + "-" + state,
    ...config,
  };
}
