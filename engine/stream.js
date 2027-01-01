// Which tiles of streamed ground a map needs now, and how far around a point
// all of them are there. No DOM or WebGL, so that Node tests use the same code.
import { DETAIL } from "./pack.js";

const { tile } = DETAIL;
/** Tiles that may be on their way at the same time. */
const LANES = 4;
/** How long a tile that failed is left alone, in ms. */
const PATIENCE = 15000;

/** How far a point is from the nearest edge of a tile, or 0 inside it. */
function gap(x, z, i, j) {
  const u = Math.max(i * tile - x, 0, x - (i + 1) * tile),
    v = Math.max(j * tile - z, 0, z - (j + 1) * tile);
  return Math.hypot(u, v);
}

/**
 * A window of `count` by `count` tiles that wraps around. Tile i, j always goes
 * to slot [i % count, j % count], so it takes the place of one that is at least
 * the whole window away. Positions count meters from the north-west corner of a
 * terrain, whose sides measure `width` meters.
 *
 * `load(i, j, signal)` brings a tile, and `ready(slot, made, i, j)` gets it.
 */
export function tileStream({ count, width, load, ready, now = Date.now }) {
  const wrap = (i, j) => (i % count) + count * (j % count),
    // The farthest that a window can reach around any point.
    most = ((count - 1) * tile) / 2,
    // The last tile may reach past the edge.
    across = Math.ceil(width / tile);
  // What each slot holds, and what is on its way there.
  const held = Array(count * count).fill(null),
    coming = new Map(),
    failed = new Map();
  let reach = 0,
    needed = [];
  const here = ({ i, j, key }) => held[wrap(i, j)] === key;
  function next() {
    for (const want of needed) {
      if (coming.size >= LANES) return;
      if (here(want) || coming.has(want.key)) continue;
      if (now() - (failed.get(want.key) ?? -Infinity) < PATIENCE) continue;
      bring(want);
    }
  }
  async function bring({ i, j, key }) {
    const stop = new AbortController();
    coming.set(key, stop);
    try {
      const made = await load(i, j, stop.signal);
      if (stop.signal.aborted) return;
      held[wrap(i, j)] = key;
      failed.delete(key);
      ready([i % count, j % count], made, i, j);
    } catch {
      // Without the tile, the map keeps its own ground there.
      if (!stop.signal.aborted) failed.set(key, now());
    } finally {
      if (coming.get(key) === stop) {
        coming.delete(key);
        next();
      }
    }
  }
  function drop(wanted = new Set()) {
    for (const [key, stop] of coming)
      if (!wanted.has(key)) {
        coming.delete(key);
        stop.abort(new Error("No longer needed"));
      }
  }
  return {
    most,
    /** Ask for the ground up to `far` meters around a point. */
    aim(x, z, far) {
      reach = Math.min(far, most);
      needed = [];
      if (reach > 0) {
        const range = (v) => [
          Math.max(0, Math.floor((v - reach) / tile)),
          Math.min(across - 1, Math.floor((v + reach) / tile)),
        ];
        const [west, east] = range(x),
          [north, south] = range(z);
        for (let j = north; j <= south; j++)
          for (let i = west; i <= east; i++) {
            const away = gap(x, z, i, j);
            if (away < reach)
              needed.push({
                i,
                j,
                key: i + "-" + j,
                away,
                middle: Math.hypot((i + 0.5) * tile - x, (j + 0.5) * tile - z),
              });
          }
        needed.sort((a, b) => a.away - b.away || a.middle - b.middle);
      }
      drop(new Set(needed.map((want) => want.key)));
      next();
    },
    /** How far around the point every tile is there. */
    safe: () =>
      needed.reduce(
        (least, want) => (here(want) ? least : Math.min(least, want.away)),
        reach,
      ),
    /** Forget every tile, for a graphics context that lost them. */
    forget() {
      drop();
      held.fill(null);
    },
    stop() {
      needed = [];
      drop();
    },
  };
}
