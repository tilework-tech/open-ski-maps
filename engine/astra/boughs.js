import * as T from "three";
import { TIERS, TRUNK, depth, side } from "../cones.js";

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
  const slope = (0.2 + 0.19 * y) / Math.sqrt(Math.max(0.15, 1 - y));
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
  // Where a corner of a spray lies in the atlas.
  const at = (tile, x, v) => [
    ((tile % 2) + 0.5 + 0.49 * x) / 2,
    (Math.floor(tile / 2) + 0.01 + 0.98 * v) / 2,
  ];
  // The folded position stays inside the inscribed circle of the plain skirt. The
  // trunk has as many sides as the plain one, and folds onto it.
  function vertex(p, kind, n, u = 0, v = 0) {
    const [x, y, z] = p;
    const r = Math.hypot(x, z) || 1;
    const fit = kind
      ? Math.min(1, (0.9 * depth(y, birch)) / r)
      : TRUNK.radius / r;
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
      // Sample the needle ribs as flecks in the bark, with no alpha cut.
      vertex(rim(angle, r, y), kind, rim(angle, 1, 0), 0.68 + i * 0.07, 0.56);
      indices.push(start + i, start + 3, start + ((i + 1) % 3));
    }
    vertex(end, kind, [0, 1, 0], 0.75, 0.95);
  }
  limb(0, 0, [0, 0.98, 0], birch ? 0.032 : 0.046, 0);

  function spray(a, y, r, w, h, tile, root) {
    const start = vertices.length / 3;
    function pin(x, v, radius, width, drop = 0) {
      const p = rim(a, radius, y + h * v - drop, x * width);
      vertex(p, 1, crown(p), ...at(tile, x, v));
    }
    // Narrow the attachment so adjacent sprays do not slice through one
    // another at the stem. Roll opposite tips out of their common plane.
    const roll = 0.11 * r * Math.sin(3 * a + 17 * y);
    pin(-1, 0, r - roll, w);
    pin(1, 0, r + roll, w, 0.018);
    pin(1, 1, root, 0.4 * w);
    pin(-1, 1, root, 0.4 * w);
    indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
  }
  if (birch) {
    for (let i = 0; i < 10; i++) {
      const a = i * 2.4,
        y = 0.26 + i * 0.053,
        r = 0.204 - 0.008 * i;
      limb(a, y, rim(a, r, y + 0.235), 0.017, 2);
      spray(a, y + 0.11, r + 0.055, 0.141, 0.19, 3, r * 0.42);
      spray(a + 0.61, y + 0.16, r, 0.112, 0.18, 3, r * 0.23);
    }
  } else {
    // Offset whorls overlap across tiers but leave air between adjacent tips.
    for (let j = 0; j < 5; j++) {
      const n = 7 - Math.round(j * 0.8),
        t = j / 5;
      for (let i = 0; i < n; i++) {
        const a = 2.4 * j + (i * 2 * Math.PI) / n + 0.085 * Math.sin(i * 7 + j),
          r = (0.302 - 0.235 * t) * (1 + 0.135 * Math.sin(i * 4 + j * 7)),
          y = 0.063 + t * 0.72 + 0.022 * Math.sin(13 * a + j),
          w = r * Math.sin(Math.PI / n) * 1.56;
        spray(a, y, r, w, 0.3 - 0.058 * t, (j + i) % 3, r * 0.32);
      }
    }
    // At the tip a ring of sprays would split into separate blades in
    // profile. Wrap the snow around a single leader instead.
    const start = vertices.length / 3;
    vertex([0, 1.02, 0], 1, [0, 1, 0], ...at(1, 0, 0.86));
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const p = rim(a, 0.092, 0.764 + 0.017 * Math.sin(5 * a));
      vertex(
        p,
        1,
        crown(p),
        ...at(1, i % 2 ? -0.68 : 0.61, 0.14 + 0.07 * Math.cos(a)),
      );
      indices.push(start, start + 1 + ((i + 1) % 6), start + 1 + i);
    }
  }
  // The same skirts, normals and winding as the block they replace. Once
  // branches are out, each side of a conifer's skirts is one more spray near
  // the trunk, behind the gaps between the others. Left as a skirt, it would show
  // there as a bare wedge. A birch has no heart, so its skirts end in the trunk.
  TIERS.forEach((tier, t) => {
    if (tier === TRUNK) return;
    const { base, sides } = tier,
      r = birch ? 0 : 0.5 * tier.radius,
      w = 1.35 * r * Math.sin(Math.PI / sides);
    for (let i = 0; i < sides; i++) {
      const { a, b, top, normal } = side(tier, i),
        out = ((i + 0.5) * 2 * Math.PI) / sides + base * 7.4,
        tile = 2 + ((i + t) % 2),
        start = vertices.length / 3;
      for (const [p, x, v] of [
        [top, 1, 1],
        [b, 1, 0],
        [a, -1, 0],
        [top, -1, 1],
      ]) {
        const y = v ? Math.min(0.9, base + 0.36) : base - 0.03;
        vertices.push(...rim(out, v ? 0.35 * r : r, y, x * w * (v ? 0.4 : 1)));
        bends.push(...p, +!t);
        normals.push(...normal);
        members.push(0, 3, 0);
        uv.push(...at(tile, x, v));
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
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
