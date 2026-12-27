// OpenSkiMountainPack v1 lossless terrain codec.
import { unzlibSync, zlibSync } from "fflate";
// Each plane starts with a predictor byte. The rest is the zigzag difference
// between each cell and its prediction from the west, north and north-west.
function predict(kind, west, north, corner) {
  if (kind === 0) return 0;
  if (kind === 2) {
    if (corner >= Math.max(west, north)) return Math.min(west, north);
    if (corner <= Math.min(west, north)) return Math.max(west, north);
  }
  return west + north - corner;
}
function filter(plane, size, kind, wide) {
  const n = plane.length,
    out = new Uint8Array(1 + n * (wide ? 2 : 1)),
    span = wide ? 0x10000 : 0x100;
  out[0] = kind;
  for (let i = 0; i < n; i++) {
    const x = i % size,
      west = x ? plane[i - 1] : 0,
      north = i >= size ? plane[i - size] : 0,
      corner = x && i >= size ? plane[i - size - 1] : 0;
    let d = (plane[i] - predict(kind, west, north, corner)) & (span - 1);
    if (d >= span / 2) d -= span;
    const zig = ((d << 1) ^ (d >> 31)) & (span - 1);
    out[1 + i] = zig & 255;
    if (wide) out[1 + n + i] = zig >> 8;
  }
  return out;
}
export function encodeGrid(cells, size) {
  const wide = cells instanceof Uint16Array,
    area = size * size;
  if (cells.length % area) throw new Error("Grid size does not match its data");
  const planes = [];
  for (let start = 0; start < cells.length; start += area) {
    const plane = cells.subarray(start, start + area);
    planes.push(
      [0, 1, 2]
        .map((kind) => filter(plane, size, kind, wide))
        .map((bytes) => [zlibSync(bytes, { level: 6 }).length, bytes])
        .sort((a, b) => a[0] - b[0])[0][1],
    );
  }
  const all = new Uint8Array(planes.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of planes) {
    all.set(p, at);
    at += p.length;
  }
  return zlibSync(all, { level: 9 });
}
export function decodeGrid(bytes, { size, type, planes = 1 }) {
  const wide = type === "uint16",
    area = size * size,
    stride = 1 + area * (wide ? 2 : 1),
    raw = unzlibSync(bytes);
  if (raw.length !== planes * stride)
    throw new Error("Grid data does not match size " + size);
  const mask = wide ? 0xffff : 0xff,
    out = new (wide ? Uint16Array : Uint8Array)(area * planes);
  for (let p = 0; p < planes; p++) {
    const kind = raw[p * stride],
      low = p * stride + 1,
      base = p * area;
    for (let i = 0; i < area; i++) {
      const zig = raw[low + i] | (wide ? raw[low + area + i] << 8 : 0),
        x = i % size,
        k = base + i;
      const west = x ? out[k - 1] : 0,
        north = i >= size ? out[k - size] : 0,
        corner = x && i >= size ? out[k - size - 1] : 0;
      out[k] =
        (predict(kind, west, north, corner) + ((zig >>> 1) ^ -(zig & 1))) &
        mask;
    }
  }
  return out;
}
