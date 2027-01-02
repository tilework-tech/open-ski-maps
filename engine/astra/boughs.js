import * as T from "three";
import { TIERS, depth, side } from "../cones.js";

/** Load alongside the survey so even a paused close view has its first frame. */
export function loadSprays() {
  const image = new Image();
  image.src = new URL("./sprays.webp", import.meta.url).href;
  return image.decode().then(
    () => image,
    () => null,
  );
}

// Transfer normals at equal azimuth and height on a rounded hull, steep at the foot
// and flatter at the tip. Its gradient is (x/r, -dr/dy, z/r).
function crown([x, y, z]) {
  const r = Math.hypot(x, z);
  const slope = 0.24 / Math.sqrt(Math.max(0.16, 1 - y));
  return new T.Vector3(x / r, slope, z / r).normalize();
}

export function boughs(slots, birch) {
  const g = new T.InstancedBufferGeometry(),
    vertices = [],
    normals = [],
    bends = [],
    members = [],
    uv = [],
    indices = [];
  const rim = (a, r, y, across = 0) => [
    r * Math.cos(a) - across * Math.sin(a),
    y,
    r * Math.sin(a) + across * Math.cos(a),
  ];
  // The folded position stays inside the inscribed circle of the plain skirt.
  function vertex(p, kind, n, u = 0, v = 0) {
    const [x, y, z] = p;
    const fit = Math.min(1, (0.9 * depth(y, birch)) / (Math.hypot(x, z) || 1));
    vertices.push(...p);
    bends.push(x * fit, Math.min(y, 1), z * fit, 0);
    members.push(0, kind, 0);
    normals.push(...n);
    uv.push(u, v);
  }
  // Bark and forked leaders have a solid cross section even in profile.
  function limb(a, y, end, r, kind) {
    const start = vertices.length / 3;
    for (let i = 0; i < 3; i++) {
      const angle = a + (i * 2 * Math.PI) / 3;
      vertex(rim(angle, r, y), kind, rim(angle, 1, 0));
      indices.push(start + i, start + 3, start + ((i + 1) % 3));
    }
    vertex(end, kind, [0, 1, 0]);
  }
  limb(0, 0, [0, 0.98, 0], birch ? 0.032 : 0.046, 0);

  function spray(a, y, r, w, h, tile, root) {
    const start = vertices.length / 3;
    function pin(x, v, radius, width, drop = 0) {
      const p = rim(a, radius, y + h * v - drop, x * width);
      vertex(
        p,
        1,
        crown(p),
        ((tile % 2) + 0.5 + 0.49 * x) / 2,
        (Math.floor(tile / 2) + 0.01 + 0.98 * v) / 2,
      );
    }
    pin(-1, 0, r, w);
    pin(1, 0, r, w, 0.018);
    pin(1, 1, root, 0.72 * w);
    pin(-1, 1, root, 0.72 * w);
    indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }
  if (birch) {
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        y = 0.26 + i * 0.048,
        r = 0.198 - 0.009 * i;
      limb(a, y, rim(a, r, y + 0.235), 0.017, 2);
      spray(a, y + 0.14, r + 0.055, 0.106, 0.16, 3, r * 0.55);
      spray(a + 0.37, y + 0.16, r, 0.077, 0.17, 3, r * 0.35);
    }
  } else {
    // Offset whorls overlap across tiers but leave air between adjacent tips.
    for (let j = 0; j < 7; j++) {
      const n = 8 - Math.round(j * 0.9),
        t = j / 6;
      for (let i = 0; i < n; i++) {
        const a = 2.4 * j + (i * 2 * Math.PI) / n + 0.085 * Math.sin(i * 7 + j),
          r = (0.287 - 0.22 * t) * (1 + 0.135 * Math.sin(i * 4 + j * 7)),
          y = 0.034 + t * 0.79 + 0.026 * Math.sin(13 * a + j),
          w = r * Math.sin(Math.PI / n) * 1.22;
        spray(a, y, r, w, 0.22 - 0.018 * t, (j + i) % 3, r * 0.41);
      }
    }
  }
  // The same skirts, normals and winding as the block they replace. Once
  // branches are out, keep a dark heart behind the gaps between sprays.
  TIERS.forEach((tier, t) => {
    for (let i = 0; i < tier.sides; i++) {
      const { a, b, top, normal } = side(tier, i);
      for (const p of [top, b, a]) {
        indices.push(vertices.length / 3);
        vertices.push(p.x * 0.43, p.y, p.z * 0.43);
        bends.push(...p, +!t);
        normals.push(...normal);
        members.push(0, 3, 0);
        uv.push(0, 0);
      }
    }
  });
  g.setIndex(indices);
  for (const [name, values, size] of [
    ["position", vertices, 3],
    ["bend", bends, 4],
    ["normal", normals, 3],
    ["member", members, 3],
    ["uv", uv, 2],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(values, size));
  g.setAttribute(
    "packedTree",
    new T.InstancedBufferAttribute(
      new Uint16Array(4 * slots).fill(65535),
      4,
    ).setUsage(T.DynamicDrawUsage),
  );
  g.instanceCount = 0;
  return g;
}
