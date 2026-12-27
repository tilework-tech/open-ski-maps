import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const agent = "OpenSkiMaps-MountainBuilder/1.0 (map pack pipeline)";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fetch with a named agent, a timeout and backoff on busy or failing servers. */
export async function request(url, { body, timeout = 60000, tries = 4 } = {}) {
  for (let attempt = 1; ; attempt++) {
    let failure;
    try {
      const response = await fetch(url, {
        method: body ? "POST" : "GET",
        body,
        headers: { "User-Agent": agent },
        signal: AbortSignal.timeout(timeout),
      });
      if (response.ok) return response;
      failure = new Error(response.status + " from " + url);
      if (![429, 500, 502, 503, 504].includes(response.status)) throw failure;
    } catch (error) {
      if (error === failure) throw error;
      failure ??= error;
    }
    if (attempt >= tries) throw failure;
    await pause(attempt ** 2 * 4000);
  }
}
export const json = async (url, options) =>
  (await request(url, options)).json();

/** Whether a file exists. Refusals and network trouble throw after retries. */
export async function exists(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        method: "HEAD",
        headers: { "User-Agent": agent },
        signal: AbortSignal.timeout(30000),
      });
      if (response.ok) return true;
      // Only a plain "not found" means the file is missing.
      if ([404, 410].includes(response.status)) return false;
      if (attempt >= 4) throw new Error(response.status + " from " + url);
    } catch (error) {
      if (attempt >= 4) throw error;
    }
    await pause(attempt * 2000);
  }
}
/** Save the result of `make` under a name derived from everything it depends on. */
export function cache(folder, fresh = false) {
  mkdirSync(folder, { recursive: true });
  return async (name, inputs, make) => {
    const hash = createHash("sha256")
      .update(JSON.stringify(inputs))
      .digest("hex")
      .slice(0, 10);
    const file = join(folder, name + "-" + hash + ".json");
    if (!fresh && existsSync(file))
      return JSON.parse(readFileSync(file, "utf8"));
    const value = await make();
    writeFileSync(file, JSON.stringify(value));
    return value;
  };
}
