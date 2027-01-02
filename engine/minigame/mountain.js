import { EXAGGERATION as scale, DETAIL, clamp } from "../pack.js";
import { CENTI } from "../survey-tile.js";
import { endpoints } from "../navigation.js";
import { trees, surfaceType } from "./physics.js";

function relief(fine, radius, snow) {
  if (!fine) return snow;
  const slots = [],
    { tile } = DETAIL;
  const { count, disc, share } = fine.observe((a, b, lift) => {
    slots[b * count + a] = lift;
  });
  function at(i, j) {
    const pixels =
      slots[
        (Math.floor(j / tile) % count) * count + (Math.floor(i / tile) % count)
      ];
    return pixels ? pixels[(j % tile) * tile + (i % tile)] : 0;
  }
  return (x, z) => {
    const base = snow(x, z),
      d = Math.sqrt((x - disc.x) ** 2 + (z - disc.y) ** 2);
    if (d >= disc.z || Math.max(Math.abs(x), Math.abs(z)) >= radius)
      return base;
    const u = x + radius,
      v = z + radius,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    // Match the diagonal of the near triangles and their fade into the DEM.
    const lift =
      a + b < 1
        ? at(i, j) * (1 - a - b) + at(i + 1, j) * a + at(i, j + 1) * b
        : at(i + 1, j + 1) * (a + b - 1) +
          at(i + 1, j) * (1 - b) +
          at(i, j + 1) * (1 - a);
    return base + lift * CENTI * share(d);
  };
}

// The instance transform includes the grade along and across each ramp.
function park(ground, jumps) {
  if (!jumps) return ground;
  const profile = [
    -15, -0.7, -12, 0.08, -9, 0.39, -6, 1, -4, 1.65, -2, 2.55, -0.5, 3.55, 0,
    3.95, 0.32, 4, 0.62, 3.76, 1.1, 2.55, 1.68, 2.16, 2.5, 2.1, 6.12, 2.07, 7.5,
    1.91, 10, 1.18, 12, 0.47, 14, 0.05, 16, -0.68,
  ];
  return (x, z) => {
    let h = ground(x, z);
    if (!jumps.visible) return h;
    const m = jumps.instanceMatrix.array;
    for (let i = 0; i < jumps.count * 16; i += 16) {
      const dx = x - m[i + 12],
        dz = z - m[i + 14],
        u = dx * m[i] + dz * m[i + 2],
        v = dx * m[i + 8] + dz * m[i + 10];
      if (Math.abs(u) > 5 || v < -15 || v > 16) continue;
      let k = 2;
      while (profile[k] < v) k += 2;
      const t = (v - profile[k - 2]) / (profile[k] - profile[k - 2]);
      h = Math.max(
        h,
        m[i + 13] +
          m[i + 1] * u +
          m[i + 9] * v +
          (profile[k - 1] * (1 - t) + profile[k + 1] * t) *
            clamp(5 - Math.abs(u)),
      );
    }
    return h;
  };
}

export function mountain({ land, scene, state, snow, pack }) {
  const { radius, ops } = pack,
    ground = park(
      relief(land.fine, radius, snow),
      scene.getObjectByName("takeoff"),
    ),
    distance = trees(land.forest),
    { base_m, summit_m } = pack.mountain.elevation;
  return {
    radius,
    ground,
    height: (x, z) => ground(x, z) / scale,
    nearby: (x, z) => (state.layers.trees ? distance(x, z) : Infinity),
    condition(x, z) {
      const report = ops.snow(state.previous),
        w = state.weather,
        level = clamp(
          (pack.elevation(x, z) - base_m) / Math.max(1, summit_m - base_m),
        ),
        low = report?.base_in ?? report?.baseMax_in,
        high = report?.baseMax_in ?? low;
      const fresh =
        report?.new24h_in ??
        (state.weatherCurrent ? (level > 0.5 ? w.summit : w.base)?.snow : null);
      return surfaceType(
        land.snow.covers(x, z),
        land.snow.uniforms.skied.value,
        fresh,
        low + (high - low) * level,
      );
    },
    dispose: () => land.fine?.observe(null),
  };
}

// Start shortcuts on a high trail in the current view. Honour a click exactly.
export function origin({ point, pack, state, orbit }) {
  if (point) return point;
  const { height, trails, summit } = pack;
  if (state.highlight?.type === "trail")
    return endpoints(state.highlight, height)[0];
  const focus = orbit.getDistance() < 850 ? orbit.target : summit;
  let best = Infinity,
    chosen = [focus.x, focus.z];
  for (const f of trails) {
    if (f.area || f.retired || f.glade) continue;
    const path = f.path,
      penalty = pack.ops.groomedPath(f, state.previous) ? 0 : 180;
    for (let i = 0; i < path.length; i++) {
      const p = path[i],
        x = p[0],
        z = p[1];
      const away = Math.hypot(x - focus.x, z - focus.z);
      const score = away + penalty;
      if (score >= best) continue;
      const slope = Math.hypot(
        height(x + 2, z) - height(x - 2, z),
        height(x, z + 2) - height(x, z - 2),
      );
      if (slope < 1.1 || slope > 4.8) continue;
      best = score;
      chosen = p;
    }
  }
  return chosen;
}
