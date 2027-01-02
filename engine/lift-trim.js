// Close fittings in the local coordinates of the tower and terminal models.
// Append to each shared body once, before upload, so the existing fade, picking
// and draw cover the fittings too.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "./compact.js";

const finished = new WeakSet();
export function trim(shape, kind) {
  if (
    !shape ||
    finished.has(shape) ||
    !(kind === "tower" || kind.startsWith("terminal-"))
  )
    return;
  finished.add(shape);
  const parts = [],
    zinc = 0xb6c4cc,
    edge = 0x465869,
    recess = 0x101b26;
  function add(geo, hex, x, y, z) {
    const color = new T.Color(hex),
      n = geo.attributes.position.count;
    const paint = new T.BufferAttribute(new Float32Array(4 * n), 4);
    for (let i = 0; i < n; i++)
      paint.setXYZW(i, color.r, color.g, color.b, hex === zinc ? 0.61 : 0.26);
    parts.push(geo.translate(x, y, z).setAttribute("color", paint));
  }
  const strip = (hex, x, y, z, w, h, d) =>
    add(new T.BoxGeometry(w, h, d), hex, x, y, z);
  for (const side of [-1, 1]) {
    if (kind === "tower") {
      // Locknuts on the sheave hubs follow the inclined battery.
      const pitch = Math.atan(0.24),
        cos = Math.cos(pitch),
        sin = Math.sin(pitch);
      for (const rocker of [-1, 1])
        for (const beam of [-1, 1])
          for (const pair of [-1, 1]) {
            const u = rocker * 1.21 + beam * 0.605 + pair * 0.293;
            add(
              new T.CylinderGeometry(0.052, 0.052, 0.048, 6).rotateX(
                Math.PI / 2,
              ),
              edge,
              u * cos + 0.28 * sin,
              u * sin - 0.28 * cos,
              side * 3.176,
            );
          }
      // Clamp plates either side of the mast at the crossarm.
      strip(edge, side * 0.315, -0.58, 0, 0.085, 0.45, 1.14);
      for (const z of [-0.44, 0.44])
        for (const y of [-0.71, -0.45])
          add(
            new T.CylinderGeometry(0.052, 0.052, 0.05, 6).rotateZ(Math.PI / 2),
            zinc,
            side * 0.37,
            y,
            z,
          );
    } else {
      // Recessed air intake below the end glazing, with projecting blades.
      const lip = kind === "terminal-flat" ? 0 : 0.7;
      const end = -2.5 + side * (8.5 - 0.5 * lip);
      const pitch = -side * Math.atan(lip / 1.26);
      const blade = (hex, y, d, w, h) =>
        add(
          new T.BoxGeometry(d, h, w).rotateZ(pitch),
          hex,
          end + side * (((y - 1.26) * lip) / 1.26 + d * 0.45),
          y,
          0,
        );
      blade(recess, 1.26, 0.065, 4.08, 0.84);
      for (let j = -2; j <= 2; j++)
        blade(edge, 1.26 + j * 0.145, 0.14, 3.92, 0.052);
      for (const z of [-1.98, 0, 1.98])
        add(
          new T.BoxGeometry(0.15, 0.79, 0.046).rotateZ(pitch),
          zinc,
          end + side * 0.075,
          1.26,
          z,
        );
      // Folded edge below the boarding deck and kick plates on the railing.
      strip(recess, -2.55, -4.63, 5.58 * side, 16.78, 0.095, 0.042);
      strip(edge, -2.5, -4.26, 5.44 * side, 14.48, 0.17, 0.048);
      for (let j = -3; j <= 3; j++)
        strip(zinc, -2.5 + 2.4 * j, -4.27, 5.44 * side, 0.19, 0.18, 0.13);
    }
  }
  const fittings = compact(mergeGeometries(parts));
  const combined = mergeGeometries([shape, fittings]);
  // mergeGeometries returns a plain uint16 attribute for half floats.
  combined.setAttribute(
    "color",
    new T.Float16BufferAttribute(combined.attributes.color.array, 4),
  );
  shape.attributes = combined.attributes;
  shape.setIndex(combined.index);
}
