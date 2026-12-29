// Reads a robots.txt file as RFC 9309 describes.

/** One spelling for a path, whether or not its characters are percent-encoded. */
function plain(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path.replace(/%[0-9a-f]{2}/gi, (code) => code.toUpperCase());
  }
}

/** Whether a rule covers a path. A star is any text. It takes one pass, whatever the rule. */
function matcher(rule) {
  const end = rule.endsWith("$"),
    [first, ...rest] = plain(end ? rule.slice(0, -1) : rule).split("*"),
    last = end ? rest.pop() : undefined;
  return (path) => {
    if (end && last === undefined) return path === first;
    if (!path.startsWith(first)) return false;
    let at = first.length;
    for (const part of rest) {
      const found = path.indexOf(part, at);
      if (found < 0) return false;
      at = found + part.length;
    }
    return !end || (path.length - last.length >= at && path.endsWith(last));
  };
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
          covers: matcher(value),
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
        .filter((rule) => rule.covers(target))
        .sort((a, b) => b.length - a.length || b.allow - a.allow);
      return best ? best.allow : true;
    },
  };
}
