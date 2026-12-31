import * as T from "three";

// Folded fans of needles with a second, irregular lip of snow. The third
// member component carries the shade for the existing forest palette.
export function boughs(slots) {
  const g = new T.InstancedBufferGeometry(),
    vertices = [],
    members = [];
  function face(a, b, c, shade, kind = 0) {
    vertices.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) members.push(0, kind, shade);
  }
  const rim = (angle, r, y) => [r * Math.cos(angle), y, r * Math.sin(angle)];
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7,
      b = ((i + 1) * Math.PI * 2) / 7;
    const p = rim(a, 0.035, 0),
      q = rim(b, 0.035, 0),
      r = rim(a, 0.012, 0.85),
      s = rim(b, 0.012, 0.85);
    face(p, r, q, -1);
    face(q, r, s, -1);
  }
  for (let j = 0; j < 5; j++) {
    const y = 0.235 + j * 0.138,
      r = 0.274 - 0.041 * j,
      n = 14 - j * 2;
    const edge = (i) =>
      rim(
        j * 1.37 + (i * Math.PI * 2) / n,
        r * (i % 2 ? 0.64 : 1 + 0.065 * Math.sin(i * 7 + j)),
        y + (i % 2 ? 0.076 : 0.015 * Math.sin(i + j)),
      );
    const cap = (i) => edge(i).map((v, k) => (k === 1 ? v + 0.04 : v * 0.94));
    for (let i = 0; i < n; i++) {
      const p = edge(i),
        q = edge(i + 1),
        a = cap(i),
        b = cap(i + 1);
      face(p, [0, y + 0.212, 0], q, 0.16, 1);
      face(p, a, q, 0.27, 1);
      face(q, a, b, 0.32, 1);
      face(a, [0, Math.min(1.03, y + 0.31), 0], b, i % 3 === 0 ? 0.76 : 1.2, 1);
    }
  }
  // Bare forks and narrow clumps of snow on the pale hardwoods.
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      y = 0.28 + i * 0.062,
      r = 0.19 - i * 0.01;
    const p = rim(a, 0.01, y),
      q = rim(a, r, y + 0.22),
      b = rim(a + 0.19, r * 0.88, y + 0.15);
    face(p, q, b, 0.12, 2);
    face(p, b, q, 0.12, 2);
    const top = rim(a, r * 0.89, y + 0.289);
    for (let k = 0; k < 6; k++) {
      const pt = (j) =>
        rim((j * Math.PI) / 3, 0.072, 0).map((v, m) => v + q[m]);
      face(pt(k), top, pt(k + 1), 1, 2);
      face(pt(k + 1), p, pt(k), 0.38, 2);
    }
  }
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("member", new T.Float32BufferAttribute(members, 3));
  g.computeVertexNormals();
  const ids = new T.InstancedBufferAttribute(
    new Float32Array(4 * slots),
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
