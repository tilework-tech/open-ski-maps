// Does a mountain have backcountry worth a layer? The answer comes from terrain
// and mapped ski routes. A logging road or a park path near a hill never counts.
const RESORT = 200, // meters that the lifts must climb, or a slope beside them does not count
  ROUTE = 200, // meters that a mapped ski route must descend
  TOUR = 0.1, // and how steeply on average, because flat tours are Nordic
  SLOPE = 350, // meters from top to bottom of one continuous slope off the runs
  GLADES = 5, // with this many mapped glades,
  GLADED = 200, // a shorter slope is enough
  WOODED = 2, // mapped glades that show that people ski the trees,
  AIRY = 0.2, // or else the share of the slope that is not closed forest
  HECTARES = 20,
  SKIABLE = [15, 40], // degrees
  BESIDE = 40, // meters from a run that still belong to it
  NEAR = 1000; // meters from a lift
const RUN = 1,
  LIFT = 2;

/** Mark every cell within `reach` meters of a path. */
function mark(cells, { size, spacing }, path, reach, bit) {
  const r = Math.ceil(reach / spacing),
    mid = (size - 1) / 2;
  path.forEach(([x, z], i) => {
    const [a, b] = path[Math.max(0, i - 1)],
      steps = Math.max(
        1,
        Math.ceil(Math.hypot(x - a, z - b) / Math.max(spacing, reach / 3)),
      );
    for (let k = 0; k <= steps; k++) {
      const u = Math.round((a + ((x - a) * k) / steps) / spacing + mid),
        v = Math.round((b + ((z - b) * k) / steps) / spacing + mid);
      for (let j = Math.max(0, v - r); j <= Math.min(size - 1, v + r); j++)
        for (let i = Math.max(0, u - r); i <= Math.min(size - 1, u + r); i++)
          if ((i - u) ** 2 + (j - v) ** 2 <= r * r) cells[j * size + i] |= bit;
    }
  });
}
/** The tallest continuous slope that is skiable, near a lift and off the runs. */
function tallest(pack, cells) {
  const { size, spacing, demScale, dem, slope, flags, canopy, mountain } = pack,
    woods = mountain.terrain.canopy.size,
    closed = (k) => {
      const at = (v) => Math.floor(((v + 0.5) * woods) / size);
      return canopy[at(Math.floor(k / size)) * woods + at(k % size)] === 2;
    };
  const [gentle, steep] = SKIABLE,
    fits = (k) =>
      cells[k] === LIFT &&
      slope[k] >= gentle &&
      slope[k] <= steep &&
      !(flags[k] & 8),
    seen = new Uint8Array(size * size);
  let best = { drop: 0, hectares: 0, airy: 0 };
  for (let k = 0; k < seen.length; k++) {
    if (seen[k] || !fits(k)) continue;
    const queue = [k];
    let low = Infinity,
      high = 0,
      count = 0,
      airy = 0;
    seen[k] = 1;
    while (queue.length) {
      const at = queue.pop(),
        x = at % size;
      count++;
      if (!closed(at)) airy++;
      low = Math.min(low, dem[at]);
      high = Math.max(high, dem[at]);
      for (const next of [
        x && at - 1,
        x < size - 1 && at + 1,
        at >= size && at - size,
        at + size < seen.length && at + size,
      ])
        if (next !== false && !seen[next] && fits(next)) {
          seen[next] = 1;
          queue.push(next);
        }
    }
    const drop = Math.round((high - low) * demScale),
      hectares = Math.round((count * spacing ** 2) / 1e4);
    if (hectares >= HECTARES && drop > best.drop)
      best = { drop, hectares, airy: airy / count };
  }
  return best;
}
/** `{ available, because }` for a pack from `createPack`. */
export function eligibility(pack) {
  const { trails, lifts, offmap, elevation, size, spacing } = pack,
    cells = new Uint8Array(size * size),
    mid = (size - 1) / 2,
    because = [];
  for (const t of trails) if (!t.glade) mark(cells, pack, t.path, BESIDE, RUN);
  const away = ([x, z]) => {
    const i = Math.round(x / spacing + mid),
      j = Math.round(z / spacing + mid);
    return !(cells[j * size + i] & RUN);
  };
  const exits = offmap.filter((f) => ["exit", "hazard"].includes(f.kind));
  if (exits.length) because.push(`${exits.length} reviewed exits or hazards`);
  const routes = offmap
    .filter((f) => ["tour", "cut"].includes(f.kind) && f.path.length > 1)
    .map((f) => {
      const heights = f.path.map((p) => elevation(...p)),
        length = f.path.reduce(
          (sum, [x, z], i) =>
            i
              ? sum + Math.hypot(x - f.path[i - 1][0], z - f.path[i - 1][1])
              : 0,
          0,
        );
      return {
        name: f.name,
        drop: Math.round(Math.max(...heights) - Math.min(...heights)),
        length,
        off: f.path.filter(away).length / f.path.length,
        area: f.area,
      };
    })
    .filter(
      (r) =>
        r.drop >= ROUTE && r.off > 0.5 && (r.area || r.drop >= TOUR * r.length),
    )
    .sort((a, b) => b.drop - a.drop);
  if (routes.length)
    because.push(
      `${routes.length} mapped ski routes, up to ${routes[0].drop} m of descent`,
    );
  const rises = lifts
    .filter((l) => !l.retired)
    .flatMap((l) => {
      mark(cells, pack, l.path, NEAR, LIFT);
      return [l.path[0], l.path.at(-1)].map((p) => elevation(...p));
    });
  const { drop, hectares, airy } = tallest(pack, cells),
    glades = trails.filter((t) => t.glade).length;
  if (
    Math.max(...rises) - Math.min(...rises) >= RESORT &&
    drop >= (glades >= GLADES ? GLADED : SLOPE) &&
    (glades >= WOODED || airy >= AIRY)
  )
    because.push(
      `a continuous slope of ${drop} m and ${hectares} ha off the runs`,
    );
  return { available: because.length > 0, because };
}
