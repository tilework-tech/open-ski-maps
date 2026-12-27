// Illustrative status, so the open, closed and queue styling can be seen
// before a real feed exists. The same mountain always gets the same sample.
function seed(text) {
  let n = 0;
  for (const c of text) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
  return n;
}
export function sampleOperations(config, trails, lifts) {
  function day(previous) {
    const chosen = config.operations?.[previous ? "previous" : "today"] ?? {};
    const key = (f) => seed(f.name || f.id);
    const shut = (l) =>
      chosen.closedLifts
        ? chosen.closedLifts.includes(l.id)
        : lifts.length > 3 && key(l) % 6 === (previous ? 1 : 3);
    return {
      lifts: Object.fromEntries(
        lifts.map((l) => [
          l.id,
          shut(l)
            ? { open: false }
            : {
                open: true,
                wait_min:
                  chosen.waits?.[l.id] ??
                  (l.archetype === "carpet"
                    ? previous
                      ? 3
                      : 1
                    : (key(l) + (previous ? 5 : 0)) % 16),
              },
        ]),
      ),
      closedTrails: trails
        .filter((t) => (key(t) + (previous ? 2 : 4)) % 5 === 0)
        .map((t) => t.id),
    };
  }
  return {
    illustrative: true,
    source: "Generated sample. Not resort data",
    today: day(false),
    previous: day(true),
  };
}
