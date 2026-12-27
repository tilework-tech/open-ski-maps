// Camera views, sector buttons and headline numbers for one resort.
import { distance } from "./geometry.mjs";

const round = (v) => v.map(Math.round);
const quantile = (list, q) =>
  [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * q)];

export function extent(lifts, trails) {
  const points = [...lifts, ...trails].flatMap((f) => f.path);
  if (!points.length) return null;
  const axis = (i) => points.map((p) => p[i]);
  return {
    points,
    low: [0, 1].map((i) => Math.min(...axis(i))),
    high: [0, 1].map((i) => Math.max(...axis(i))),
  };
}
export function views({
  config,
  frame,
  trails,
  lifts,
  lodges,
  places,
  elevation,
  steepest,
}) {
  const span = extent(lifts, trails) ?? {
    points: [[0, 0]],
    low: [-500, -500],
    high: [500, 500],
  };
  const heights = span.points.map((p) => elevation(...p));
  const summit = config.elevation?.summit_m ?? Math.round(Math.max(...heights)),
    base = config.elevation?.base_m ?? Math.round(Math.min(...heights));
  // The way most lifts face, weighted by how far they climb.
  let dx = 0,
    dz = 0;
  for (const { path } of lifts) {
    const [a, b] = [path[0], path.at(-1)],
      climb = Math.max(0, elevation(...b) - elevation(...a)),
      run = distance(a, b) || 1;
    dx += ((a[0] - b[0]) / run) * climb;
    dz += ((a[1] - b[1]) / run) * climb;
  }
  const facing = Math.hypot(dx, dz) || 1;
  const down = dx || dz ? [dx / facing, dz / facing] : [0, 1],
    side = [-down[1], down[0]];
  const middle = [0, 1].map((i) =>
    quantile(
      span.points.map((p) => p[i]),
      0.5,
    ),
  );
  const offsets = span.points.map((p) =>
    Math.abs((p[0] - middle[0]) * side[0] + (p[1] - middle[1]) * side[1]),
  );
  const reach = Math.min(
    5200,
    Math.max(1500, quantile(offsets, 0.95) * 2.3 + 700),
  );
  const eye = (far, up) => round([down[0] * far, up, down[1] * far]);
  const half = Math.max(
    (span.high[0] - span.low[0]) / 2 / 1.5,
    (span.high[1] - span.low[1]) / 2,
    700,
  );
  const cameras = [
    {
      name: config.name,
      icon: "peak",
      target: round(middle),
      elevation_m: Math.round(base + 0.62 * (summit - base)),
      eye: eye(reach, reach * 0.31),
      width_m: Math.round(2.4 * half),
    },
  ];
  const starts = lifts.map((l) => l.path[0]);
  const hub = lodges
    .map((l) => ({
      l,
      n: starts.filter((s) => distance(s, l.point) < 450).length,
    }))
    .sort((a, b) => b.n - a.n)[0]?.l;
  const bottom = [...lifts].sort(
    (a, b) => elevation(...a.path[0]) - elevation(...b.path[0]),
  )[0];
  if (hub || bottom) {
    const target = hub?.point ?? bottom.path[0];
    const nearby = lifts
      .filter((l) => distance(l.path[0], target) < 600)
      .map((l) => l.id);
    cameras.push({
      name: hub?.title ?? hub?.name ?? "Base area",
      icon: "camera",
      target: round([target[0] - down[0] * 180, target[1] - down[1] * 180]),
      eye: eye(1150, 520),
      labels: [...(hub ? [hub.id] : []), ...nearby].slice(0, 8),
      readout: round(target),
      width_m: 1800,
    });
  }
  const sharpest = [...trails].sort(
    (a, b) => (b.maxSlope_deg ?? 0) - (a.maxSlope_deg ?? 0),
  )[0];
  const steep =
    steepest ??
    sharpest?.path[Math.floor(sharpest.path.length / 2)] ??
    round(middle);
  const step = 150,
    gx =
      elevation(steep[0] - step, steep[1]) -
      elevation(steep[0] + step, steep[1]),
    gz =
      elevation(steep[0], steep[1] - step) -
      elevation(steep[0], steep[1] + step),
    g = Math.hypot(gx, gz) || 1;
  cameras.push(
    {
      name: "Backcountry Steepness",
      icon: "angle",
      target: round(steep),
      eye: round([(1500 * gx) / g, 900, (1500 * gz) / g]),
      layers: ["steepness"],
      width_m: 2500,
    },
    {
      name: "Top-Down",
      icon: "focus",
      target: round([0, 1].map((i) => (span.low[i] + span.high[i]) / 2)),
      eye: [
        0,
        Math.min(10200, Math.round((half / Math.tan(Math.PI / 10)) * 1.3)),
        1,
      ],
      narrow: { scale: 1.25 },
      width_m: Math.round(2.6 * half),
    },
  );

  const chosen = [];
  const add = (name, point) => {
    if (
      chosen.length < 8 &&
      name.length < 26 &&
      !chosen.some((a) => a.name === name || distance(a.point, point) < 320)
    )
      chosen.push({ name, point: round(point) });
  };
  if (config.areas)
    for (const { name, place, coordinates } of config.areas) {
      const spot = [...places, ...lodges].find(
        (p) => p.name === (place ?? name),
      );
      if (!coordinates && !spot)
        throw new Error(
          "config areas: no place or lodge is called " + (place ?? name),
        );
      chosen.push({
        name,
        point: coordinates ? frame.project(coordinates) : spot.point,
      });
    }
  else {
    const peaks = places
      .filter((p) => p.kind === "peak")
      .sort((a, b) => elevation(...b.point) - elevation(...a.point));
    for (const p of peaks) add(p.name, p.point);
    for (const l of lodges) add(l.name, l.point);
    for (const l of [...lifts].sort(
      (a, b) => (b.rise_m ?? 0) - (a.rise_m ?? 0),
    ))
      if (chosen.length < 5 && l.name.length > 3) add(l.name, l.path.at(-1));
  }
  // A config can name labels instead of looking up IDs.
  const labeled = [...places, ...lodges, ...lifts];
  const named = (camera) =>
    camera.labels
      ? {
          ...camera,
          labels: camera.labels.map(
            (l) => labeled.find((f) => f.id === l || f.name === l)?.id ?? l,
          ),
        }
      : camera;
  const runs = trails.filter((t) => !t.area),
    count = (d) => runs.filter((t) => d.includes(t.difficulty)).length;
  return {
    cameras: config.cameras?.map(named) ?? cameras,
    areas: chosen,
    elevation: { summit_m: summit, base_m: base },
    top: span.points[heights.indexOf(Math.max(...heights))],
    bottom: span.points[heights.indexOf(Math.min(...heights))],
    stats: {
      lifts: lifts.length,
      trails: runs.length,
      vertical_m: summit - base,
      trailLength_km: +(
        trails.reduce((sum, t) => sum + (t.length_m ?? 0), 0) / 1000
      ).toFixed(1),
      easy: count(["novice", "easy"]),
      intermediate: count(["intermediate"]),
      advanced: count(["advanced"]),
      expert: count(["expert"]),
      glades: trails.filter((t) => t.glade).length,
      lit: trails.filter((t) => t.lit).length,
      longestRun_m: Math.max(0, ...trails.map((t) => t.length_m ?? 0)),
    },
  };
}
