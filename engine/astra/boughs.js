import * as T from "three";
import { SIDES, TIERS, depth, nearSide } from "../cones.js";

// Folded fans of needles with a second, irregular lip of snow around a plain
// cone, or the bare forks of a birch. Each corner also has a `bend`, where it is
// before the boughs grow: those of the cone draw the plain tree, and all others
// wait inside it. The third member component carries the shade for the existing
// forest palette.
export function boughs(slots, birch) {
  const g = new T.InstancedBufferGeometry(),
    vertices = [],
    bends = [],
    members = [];
  const inside = ([x, y, z]) => {
    const r = Math.hypot(x, z),
      fit = Math.min(1, (0.9 * depth(y, birch)) / (r || 1));
    return [x * fit, Math.min(y, 1), z * fit];
  };
  // The second member component tells the core from what grows out of it.
  function face(a, b, c, shade) {
    vertices.push(...a, ...b, ...c);
    for (const p of [a, b, c]) bends.push(...inside(p));
    for (let k = 0; k < 3; k++) members.push(0, 0, shade);
  }
  const rim = (angle, r, y) => [r * Math.cos(angle), y, r * Math.sin(angle)];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6,
      b = ((i + 1) * Math.PI * 2) / 6;
    const p = rim(a, 0.035, 0),
      q = rim(b, 0.035, 0),
      r = rim(a, 0.012, 0.85),
      s = rim(b, 0.012, 0.85);
    face(p, r, q, -1);
    face(q, r, s, -1);
  }
  for (let j = 0; !birch && j < 5; j++) {
    const y = 0.17 + j * 0.152,
      r = 0.296 - 0.046 * j,
      n = 14 - j * 2;
    const edge = (i) =>
      rim(
        j * 1.37 + (i * Math.PI * 2) / n,
        r * (i % 2 ? 0.68 : 1 + 0.065 * Math.sin(i * 7 + j)),
        y + (i % 2 ? 0.076 : 0.015 * Math.sin(i + j)),
      );
    const cap = (i) => edge(i).map((v, k) => (k === 1 ? v + 0.04 : v * 0.94));
    // Lower boughs hold less snow, like the plain trees farther away.
    const snow = 0.62 + 0.145 * j;
    for (let i = 0; i < n; i++) {
      const p = edge(i),
        q = edge(i + 1),
        a = cap(i),
        b = cap(i + 1);
      face(p, [0, y + 0.212, 0], q, 0.16);
      face(p, a, q, 0.27);
      face(q, a, b, 0.32);
      face(
        a,
        [0, Math.min(1.03, y + 0.31), 0],
        b,
        i % 3 === 0 ? snow - 0.2 : snow,
      );
    }
  }
  // Bare forks and narrow clumps of snow on the pale hardwoods.
  for (let i = 0; birch && i < 9; i++) {
    const a = i * 2.4,
      y = 0.28 + i * 0.062,
      r = 0.19 - i * 0.01;
    const p = rim(a, 0.01, y),
      q = rim(a, r, y + 0.22),
      b = rim(a + 0.19, r * 0.88, y + 0.15);
    face(p, q, b, 0.12);
    face(p, b, q, 0.12);
    const top = rim(a, r * 0.89, y + 0.289);
    for (let k = 0; k < 6; k++) {
      const pt = (j) =>
        rim((j * Math.PI) / 3, 0.072, 0).map((v, m) => v + q[m]);
      face(pt(k), top, pt(k + 1), 1);
      face(pt(k + 1), p, pt(k), 0.38);
    }
  }
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.computeVertexNormals();
  // The cone draws back between the boughs and bares the foot of the trunk.
  const normals = [...g.attributes.normal.array];
  for (const tier of TIERS)
    for (let i = 0; i < SIDES; i++) {
      const { a, b, top, normal } = nearSide(tier, i);
      for (const p of [top, b, a]) {
        bends.push(...p);
        const left = birch ? 0 : 0.62;
        vertices.push(p.x * left, Math.max(0.16, p.y), p.z * left);
        normals.push(...normal);
        members.push(0, 1, 0);
      }
    }
  for (const [name, values] of Object.entries({
    position: vertices,
    bend: bends,
    normal: normals,
    member: members,
  }))
    g.setAttribute(name, new T.Float32BufferAttribute(values, 3));
  g.setAttribute("lean", g.attributes.normal);
  const ids = new T.InstancedBufferAttribute(
    new Float32Array(4 * slots).fill(-1),
    4,
  ).setUsage(T.DynamicDrawUsage);
  g.setAttribute("first", ids);
  g.setAttribute(
    "stand",
    new T.InstancedBufferAttribute(
      new Float32Array([0, 0, 0, -1]),
      4,
      false,
      slots,
    ),
  );
  g.instanceCount = 0;
  return g;
}
