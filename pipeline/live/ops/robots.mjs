// Reads a robots.txt file as RFC 9309 describes.

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One spelling for a path, whether or not its characters are percent-encoded. */
function plain(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path.replace(/%[0-9a-f]{2}/gi, (code) => code.toUpperCase());
  }
}

function matcher(rule) {
  const end = rule.endsWith("$");
  const body = plain(end ? rule.slice(0, -1) : rule);
  return new RegExp(
    "^" + body.split("*").map(escape).join(".*") + (end ? "$" : ""),
  );
}

/** What a robots.txt file allows one agent to fetch. Paths include the query. */
export function robots(text, agent) {
  const groups = [];
  let group;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const [, key, value] =
      line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!key) continue;
    const field = key.toLowerCase();
    if (field === "user-agent") {
      if (!group || group.closed)
        groups.push((group = { agents: [], rules: [], closed: false }));
      // Some files add a version, as in "ExampleBot/1.0".
      group.agents.push(value.toLowerCase().split("/")[0].trim());
    } else if (group && ["allow", "disallow", "crawl-delay"].includes(field)) {
      group.closed = true;
      if (field === "crawl-delay") group.delay = Number(value) || 0;
      else if (value)
        group.rules.push({
          allow: field === "allow",
          length: plain(value).length,
          pattern: matcher(value),
        });
    }
  }
  const named = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
  const chosen = named.length
    ? named
    : groups.filter((g) => g.agents.includes("*"));
  const rules = chosen.flatMap((g) => g.rules);
  return {
    delay: Math.max(0, ...chosen.map((g) => g.delay ?? 0)),
    allows(path) {
      const target = plain(path);
      const [best] = rules
        .filter((rule) => rule.pattern.test(target))
        .sort((a, b) => b.length - a.length || b.allow - a.allow);
      return best ? best.allow : true;
    },
  };
}
