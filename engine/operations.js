// Open, closed and wait times from operations.sample.json or a live feed with
// the same shape. A feature the file does not mention counts as open.
export function operations(data) {
  const day = (previous) => (previous && data?.previous) || data?.today;
  const shut = new Map();
  function closed(f, previous) {
    if (f.retired) return true;
    const today = day(previous);
    if (!today) return false;
    if (f.type === "lift") return today.lifts[f.id]?.open === false;
    if (!shut.has(today)) shut.set(today, new Set(today.closedTrails));
    return shut.get(today).has(f.id);
  }
  return {
    known: !!data,
    illustrative: data?.illustrative ?? false,
    source: data?.source ?? "",
    hasPrevious: !!data?.previous,
    closed,
    wait: (f, previous) =>
      closed(f, previous)
        ? null
        : (day(previous)?.lifts[f.id]?.wait_min ?? null),
    visible: (f, previous, all) => all || !closed(f, previous),
  };
}
