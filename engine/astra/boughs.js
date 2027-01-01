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
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6,
      b = ((i + 1) * Math.PI * 2) / 6;
    const p = rim(a, 0.035, 0),
      q = rim(b, 0.035, 0),
      r = rim(a, 0.01, 0.89),
      s = rim(b, 0.01, 0.89);
    face(p, r, q, -1);
    face(q, r, s, -1);
  }
  // A bent shoulder softens each cap. Pinching the lower rim more than
  // its upper fold makes the weight of the snow visible between the tips.
  for (let j = 0; j < 5; j++) {
    const y = 0.202 + j * 0.142,
      radius = 0.276 - 0.044 * j,
      n = 12 - 2 * j;
    function fold(index) {
      const i = index % n,
        a = j * 1.87 + (i * 2 * Math.PI) / n + 0.14 * Math.sin(11 * i + j),
        length = i % 2 ? 0.72 : 1 + 0.119 * Math.sin(7 * i + j),
        low = y + (i % 2 ? 0.086 : 0.029 * Math.sin(i + j));
      return [
        rim(a, radius * length, low),
        rim(
          a + 0.054,
          radius * length * 0.935,
          low + 0.043 + 0.021 * Math.sin(i * 3 + j),
        ),
        rim(a + 0.108, radius * (0.52 + 0.48 * length) * 0.73, low + 0.125),
      ];
    }
    for (let i = 0; i < n; i++) {
      const [p, a, c] = fold(i),
        [q, b, d] = fold(i + 1);
      face(p, [0, y + 0.21, 0], q, 0.16, 1);
      face(p, a, q, 0.23, 1);
      face(q, a, b, 0.32, 1);
      face(a, c, b, (i + j) % 4 ? 0.88 : 0.57, 1);
      face(b, c, d, 0.97, 1);
      face(c, [0, Math.min(1.03, y + 0.29), 0], d, 1.12, 1);
    }
  }
  // Short, forked leaders carry individual clumps, leaving air around the trunk.
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4,
      y = 0.28 + 0.06 * i,
      r = 0.204 - 0.009 * i;
    const q = rim(a, r, y + 0.22),
      b = rim(a + 0.103, r * 0.74, y + 0.149);
    // A triangular taper supports the clump even in profile.
    const base = (k) => rim(a + (k * 2 * Math.PI) / 3, 0.018, y);
    for (let k = 0; k < 3; k++) face(base(k), q, base(k + 1), 0.12, 2);
    const top = rim(a, r * 0.89, y + 0.29);
    const pt = (k) =>
      rim((k * Math.PI) / 2 + a, 0.091, 0).map((v, m) => v + q[m]);
    for (let k = 0; k < 4; k++) {
      face(pt(k), top, pt(k + 1), 1, 2);
      face(pt(k + 1), b, pt(k), 0.38, 2);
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
