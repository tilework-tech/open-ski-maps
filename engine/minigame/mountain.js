import { EXAGGERATION as scale, DETAIL, clamp } from "../pack.js";
import { CENTI } from "../survey-tile.js";
import { endpoints } from "../navigation.js";
import { trees, surfaceType } from "./physics.js";

function relief(fine, radius) {
  if (!fine) return;
  const slots = [],
    { tile } = DETAIL;
  const { count, disc, share } = fine.observe((a, b, lift) => {
    slots[b * count + a] = lift;
  });
  const nodes = new Float64Array(4);
  return (p) => {
    const x = p[0],
      z = p[1],
      d = Math.sqrt((x - disc.x) ** 2 + (z - disc.y) ** 2);
    if (d >= disc.z || Math.max(Math.abs(x), Math.abs(z)) >= radius) return;
    const u = x + radius,
      v = z + radius,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    // Match the diagonal of the near triangles and their fade into the DEM.
    const col = i % tile,
      row = j % tile;
    if (col < tile - 1 && row < tile - 1) {
      const pixels =
        slots[
          (Math.floor(j / tile) % count) * count +
            (Math.floor(i / tile) % count)
        ];
      if (!pixels) return;
      const start = row * tile + col;
      nodes[0] = pixels[start];
      nodes[1] = pixels[start + 1];
      nodes[2] = pixels[start + tile];
      nodes[3] = pixels[start + tile + 1];
    } else
      for (let k = 0; k < 4; k++) {
        const x = i + (k & 1),
          z = j + (k >> 1),
          pixels =
            slots[
              (Math.floor(z / tile) % count) * count +
                (Math.floor(x / tile) % count)
            ];
        nodes[k] = pixels ? pixels[(z % tile) * tile + (x % tile)] : 0;
      }
    const lift =
      nodes[1] * Math.min(a, 1 - b) +
      nodes[2] * Math.min(b, 1 - a) +
      (a + b < 1 ? nodes[0] * (1 - a - b) : nodes[3] * (a + b - 1));
    p[2] += lift * CENTI * share(d);
  };
}

// The instance transform includes the grade along and across each ramp.
function park(jumps) {
  if (!jumps) return;
  const profile = [
    -15, -0.7, -12, 0.08, -9, 0.39, -6, 1, -4, 1.65, -2, 2.55, -0.5, 3.55, 0,
    3.95, 0.32, 4, 0.62, 3.76, 1.1, 2.55, 1.68, 2.16, 2.5, 2.1, 6.12, 2.07, 7.5,
    1.91, 10, 1.18, 12, 0.47, 14, 0.05, 16, -0.68,
  ];
  return (p) => {
    if (!jumps.visible) return;
    const x = p[0],
      z = p[1];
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
      p[2] = Math.max(
        p[2],
        m[i + 13] +
          m[i + 1] * u +
          m[i + 9] * v +
          (profile[k - 1] * (1 - t) + profile[k + 1] * t) *
            clamp(5 - Math.abs(u)),
      );
    }
  };
}

// Reuse a numeric probe across the simulation and terrain call boundary.
// Decode the four corners as in drawnNodes. Keeping this in the lazy chunk
// avoids another export on the map entry and keeps numeric heights unboxed.
function baseSampler(pack) {
  const { size, radius, spacing, datum, demScale } = pack;
  const corners = new Float64Array(4);
  return (p) => {
    const u = Math.max(0, Math.min(size - 1 - 1e-9, (p[0] + radius) / spacing)),
      v = Math.max(0, Math.min(size - 1 - 1e-9, (p[1] + radius) / spacing)),
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j;
    const { drawn, dem } = pack,
      start = j * size + i;
    for (let k = 0; k < 4; k++) {
      const index = start + (k & 1) + (k >> 1) * size;
      corners[k] = drawn
        ? (drawn.levels[index] >> 1) * drawn.rise[0] + drawn.rise[1]
        : (dem[index] * demScale - datum) * scale;
    }
    const falls = drawn ? drawn.levels[start] & 1 : (i + j + 1) & 1;
    p[2] = falls
      ? corners[0] * (1 - Math.max(a, b)) +
        corners[3] * Math.min(a, b) +
        (a > b ? corners[1] : corners[2]) * Math.abs(a - b)
      : corners[1] * Math.min(a, 1 - b) +
        corners[2] * Math.min(b, 1 - a) +
        (a + b < 1 ? corners[0] * (1 - a - b) : corners[3] * (a + b - 1));
  };
}

// Read the same four bays and cross slope as the instanced ski decks.
// Bin them once, so a query never searches the whole mountain.
function decks(bridges) {
  if (!bridges) return;
  const { ends, turn, run } = bridges.geometry.attributes,
    cells = new Map();
  for (let i = 0; i < ends.count; i++) {
    const x = ends.getX(i),
      z = ends.getY(i),
      u = ends.getZ(i),
      v = ends.getW(i),
      length = Math.hypot(u - x, v - z);
    const span = {
      x,
      z,
      length,
      dx: (u - x) / length,
      dz: (v - z) / length,
      tilt: turn.getW(i),
      grade: [
        run.getZ(i),
        turn.getX(i),
        turn.getY(i),
        turn.getZ(i),
        run.getW(i),
      ],
    };
    const left = Math.floor((Math.min(x, u) - 6) / 32),
      right = Math.floor((Math.max(x, u) + 6) / 32),
      top = Math.floor((Math.min(z, v) - 6) / 32),
      bottom = Math.floor((Math.max(z, v) + 6) / 32);
    for (let j = top; j <= bottom; j++)
      for (let k = left; k <= right; k++) {
        const key = j * 65536 + k;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(span);
      }
  }
  return (p) => {
    const here = cells.get(
      Math.floor(p[1] / 32) * 65536 + Math.floor(p[0] / 32),
    );
    if (!here) return;
    for (let i = 0; i < here.length; i++) {
      const b = here[i],
        u = p[0] - b.x,
        v = p[1] - b.z,
        side = v * b.dx - u * b.dz,
        t = (4 * (u * b.dx + v * b.dz)) / b.length;
      if (t < 0 || t > 4 || Math.abs(side) >= 5.6) continue;
      const bay = Math.min(3, Math.floor(t)),
        f = t - bay;
      p[2] = Math.max(
        p[2],
        b.grade[bay] * (1 - f) + b.grade[bay + 1] * f + side * b.tilt + 0.21,
      );
      break;
    }
  };
}

export function mountain({ land, scene, state, pack }) {
  const { radius, ops } = pack,
    probe = new Float64Array(3),
    passes = [
      baseSampler(pack),
      decks(scene.getObjectByName("Ski bridges")),
      relief(land.fine, radius),
      park(scene.getObjectByName("takeoff")),
    ].filter(Boolean),
    distance = trees(land.forest),
    { base_m, summit_m } = pack.mountain.elevation;
  // Keep one call boundary for all layers. Nested numeric callbacks box
  // coordinates when the full survey and park path exceeds the JIT inline budget.
  function sample(p) {
    for (let i = 0; i < passes.length; i++) passes[i](p);
  }
  return {
    radius,
    ground(x, z) {
      probe[0] = x;
      probe[1] = z;
      sample(probe);
      return probe[2];
    },
    height(x, z) {
      probe[0] = x;
      probe[1] = z;
      sample(probe);
      return probe[2] / scale;
    },
    proximity(s) {
      s.distance = state.layers.trees ? distance(s.x, s.z) : Infinity;
    },
    surface({ x, z }) {
      const report = ops.snow(state.previous),
        w = state.weather,
        low = report?.base_in ?? report?.baseMax_in,
        high = report?.baseMax_in ?? low,
        level =
          low === high && !state.weatherCurrent
            ? 0
            : clamp(
                (pack.elevation(x, z) - base_m) /
                  Math.max(1, summit_m - base_m),
              );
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
