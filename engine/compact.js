import * as T from "three";

const half = T.DataUtils.toHalfFloat;

/**
 * Store a finished model small: corners that are equal share one vertex, and
 * normals and colors take fewer bits. Positions keep every digit. Each
 * attribute fills whole groups of 4 bytes, because Metal copies all others into
 * a second buffer. Colors have half floats, because glass is brighter than 1.
 */
export function compact(geometry) {
  const { position, normal, color } = geometry.attributes,
    n = position.count,
    corners = geometry.index?.array ?? Uint32Array.from({ length: n }, own);
  // One vertex: three words of position, one of normal and two of color.
  const vertex = new Uint32Array(6),
    place = new Float32Array(vertex.buffer, 0, 3),
    side = new Int8Array(vertex.buffer, 12, 4),
    shade = new Uint16Array(vertex.buffer, 16, 4);

  const kept = new Uint32Array(n * 6),
    moved = new Uint32Array(n);
  // An open hash table of vertices. It is never more than half full.
  const slots = new Int32Array(2 ** Math.ceil(Math.log2(2 * n + 1))).fill(-1),
    mask = slots.length - 1;
  let count = 0,
    red,
    green,
    blue;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      // Adding 0 turns -0 into 0, which draws the same.
      place[c] = position.array[i * 3 + c] + 0;
      side[c] = Math.round(normal.array[i * 3 + c] * 127);
    }
    // Neighbors nearly always have the same color.
    const r = color.getX(i),
      g = color.getY(i),
      b = color.getZ(i);
    shade[3] = half(color.itemSize === 4 ? color.getW(i) : 1);
    if (r !== red || g !== green || b !== blue) {
      shade[0] = half((red = r));
      shade[1] = half((green = g));
      shade[2] = half((blue = b));
    }
    let hash = 0;
    for (let k = 0; k < 6; k++) {
      hash = Math.imul(hash ^ vertex[k], 0x9e3779b1);
      hash ^= hash >>> 15;
    }
    let slot = hash & mask;
    for (; slots[slot] >= 0; slot = (slot + 1) & mask) {
      const at = slots[slot] * 6;
      let k = 0;
      while (k < 6 && kept[at + k] === vertex[k]) k++;
      if (k === 6) break;
    }
    if (slots[slot] < 0) {
      kept.set(vertex, count * 6);
      slots[slot] = count++;
    }
    moved[i] = slots[slot];
  }
  const positions = new Uint32Array(count * 3),
    normals = new Uint32Array(count),
    colors = new Uint32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const at = i * 6;
    for (let k = 0; k < 3; k++) positions[i * 3 + k] = kept[at + k];
    normals[i] = kept[at + 3];
    colors[i * 2] = kept[at + 4];
    colors[i * 2 + 1] = kept[at + 5];
  }
  const g = new T.BufferGeometry(),
    Index = count > 65535 ? Uint32Array : Uint16Array;
  g.setAttribute(
    "position",
    new T.BufferAttribute(new Float32Array(positions.buffer), 3),
  );
  g.setAttribute(
    "normal",
    new T.BufferAttribute(new Int8Array(normals.buffer), 4, true),
  );
  g.setAttribute(
    "color",
    new T.Float16BufferAttribute(new Uint16Array(colors.buffer), 4),
  );
  g.setIndex(
    new T.BufferAttribute(
      Index.from(corners, (i) => moved[i]),
      1,
    ),
  );
  geometry.dispose();
  return g;
}
const own = (_, i) => i;
