import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "../compact.js";

// Bake rigid, painted parts once. All instances then share one indexed mesh.
export function prop() {
  const pieces = [];
  function part(
    hex,
    x,
    y,
    z,
    w,
    h,
    d,
    tilt = 0,
    shape = new T.BoxGeometry(),
    yaw = 0,
  ) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.scale(w, h, d).rotateZ(tilt).rotateY(yaw).translate(x, y, z);
    g.deleteAttribute("uv");
    const n = g.attributes.position.count,
      colors = new Float32Array(n * 3),
      c = new T.Color(hex);
    for (let i = 0; i < n; i++) c.toArray(colors, 3 * i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(g);
  }
  function finish() {
    const g = compact(mergeGeometries(pieces));
    // These painted parts use no HDR colors. A packed word suffices.
    const c = g.attributes.color,
      paint = new T.Uint8BufferAttribute(new Uint8Array(c.count * 4), 4, true);
    for (let i = 0; i < c.count; i++)
      paint.setXYZW(i, c.getX(i), c.getY(i), c.getZ(i), 1);
    g.setAttribute("color", paint);
    return g;
  }
  return { part, finish };
}
