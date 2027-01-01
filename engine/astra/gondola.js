import * as T from "three";
import { letters } from "./text.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** `brand` is lettered on the end walls, `accent` paints the crest and `color` the cabin. */
export function gondola(
  { brand = "", accent = "#009fea", color } = {},
  tier = "near",
  tram = false,
) {
  const group = new T.Group();
  group.name = "Gondola cabin";
  const v = (...xyz) => new T.Vector3(...xyz);
  const coat = (color, metalness = 0.18, roughness = 0.38, extra = {}) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const midnight = coat(0x192832),
    enamel = coat(color ?? 0x334e60, 0.44, 0.28),
    edge = coat(0x597487, 0.48, 0.26);
  const rubber = coat(0x101922, 0.05, 0.65),
    steel = coat(0xa1b3bb, 0.68, 0.29),
    bright = coat(0xd4deda, 0.56, 0.24);
  const upholstery = coat(0x462f28, 0.08, 0.7, { emissive: 0x371909 });
  const amber = coat(0xffdf9e, 0, 0.4, {
    emissive: 0xffab45,
    emissiveIntensity: 1.4,
  });
  const glass = coat(0x2c536c, 0.36, 0.15, {
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    side: T.DoubleSide,
    emissive: 0x231306,
  });
  const shine = coat(0xa9dff3, 0.05, 0.3, {
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const white = coat(0xfff9df, 0.03, 0.4, {
    emissive: 0x484038,
    side: T.DoubleSide,
  });
  const chevron = coat(accent, 0, 0.5, { side: T.DoubleSide }),
    chevronLight = coat(
      new T.Color(accent).lerp(new T.Color(0xffffff), 0.4),
      0,
      0.5,
      { side: T.DoubleSide },
    );
  let parent = group;
  const doors = [-1, 1].map((s) => {
    const g = new T.Group();
    g.name = s < 0 ? "Left door" : "Right door";
    group.add(g);
    return g;
  });
  function put(geo, m, pos = [0, 0, 0], name = "") {
    const o = new T.Mesh(geo, m);
    o.position.set(...pos);
    o.name = name;
    parent.add(o);
    return o;
  }
  function box(m, p, a, b, c, r = 0, name = "") {
    return put(
      r ? new RoundedBoxGeometry(a, b, c, 1, r) : new T.BoxGeometry(a, b, c),
      m,
      p,
      name,
    );
  }
  function rod(m, a, b, r, n = 8, name = "") {
    const dir = v(...b).sub(v(...a));
    const mesh = put(
      new T.CylinderGeometry(r, r, dir.length(), n),
      m,
      v(...a)
        .lerp(v(...b), 0.5)
        .toArray(),
      name,
    );
    mesh.quaternion.setFromUnitVectors(v(0, 1, 0), dir.normalize());
    return mesh;
  }
  function beam(m, a, b, w, d) {
    const dir = v(...b).sub(v(...a));
    const mesh = box(
      m,
      v(...a)
        .lerp(v(...b), 0.5)
        .toArray(),
      w,
      dir.length() + 0.006,
      d,
    );
    mesh.quaternion.setFromUnitVectors(v(0, 1, 0), dir.normalize());
  }
  const signs = [-1, 1];
  // Every cross-section shares a pair of bowed radii so the glass meets the posts.
  const bulge = (y) => Math.cos((y + 2.5) * 1.5);
  const X = (y) => 1.01 + 0.142 * bulge(y),
    Z = (y) => 0.95 + 0.095 * bulge(y);
  const levels = [
    -3.68, -3.52, -3.3, -3.08, -2.86, -2.65, -2.5, -2.28, -2.08, -1.88, -1.67,
    -1.46, -1.32,
  ];
  const slices = (a, b) => [a, ...levels.filter((y) => a < y && y < b), b];
  function strip(m, rows) {
    const g = new T.BufferGeometry(),
      idx = [];
    g.setAttribute("position", new T.Float32BufferAttribute(rows.flat(2), 3));
    for (let i = 0; i < rows.length * 2 - 2; i += 2)
      idx.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    g.setIndex(idx);
    g.computeVertexNormals();
    return put(g, m);
  }
  // Planar decals on bowed panels are mapped into the same cross-sections.
  function decal(m, xy, map) {
    const shape = new T.Shape(xy.map(([x, y]) => new T.Vector2(x, y)));
    const geo = new T.ShapeGeometry(shape),
      p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...map(p.getX(i), p.getY(i)));
    geo.computeVertexNormals();
    put(geo, m);
  }
  // Curved to the bowed panel, like the crest.
  function wordmark(map) {
    const geo = letters(brand, 0.17);
    if (!geo) return;
    const shrink = Math.min(1, 1.12 / geo.userData.width);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setXYZ(i, ...map(0.08 + p.getX(i) * shrink, p.getY(i) * shrink - 3.07));
    geo.computeVertexNormals();
    put(geo, white);
  }
  // Stepped roof with a ventilated machinery fairing and tram running gear.
  box(edge, [0, -1.22, 0], 1.32, 0.2, 0.82);
  if (tier !== "far")
    for (let i = -3; i <= 3; i++)
      box(midnight, [i * 0.15, -1.11, 0], 0.063, 0.04, 0.74);
  if (tram) {
    box(edge, [0, -0.08, 0], 2.21, 0.18, 0.24);
    for (const x of [-0.94, -0.54, 0.54, 0.94]) {
      rod(
        rubber,
        [x, -0.06, -0.16],
        [x, -0.06, 0.16],
        0.154,
        tier !== "far" ? 10 : 5,
      );
      if (tier !== "far")
        rod(steel, [x, -0.06, -0.18], [x, -0.06, 0.18], 0.09, 6);
    }
  }
  if (tier !== "near") {
    const ys = [-3.68, -3.34, -2.77, -2.71, -1.63, -1.5, -1.32];
    for (const s of signs)
      for (const end of [false, true]) {
        const p = (u, y) =>
          end ? [s * X(y), y, -s * u * Z(y)] : [s * u * X(y), y, s * Z(y)];
        [enamel, midnight, rubber, glass, rubber, enamel].forEach((m, i) => {
          const a = ys[i],
            b = ys[i + 1];
          strip(
            m,
            (tier !== "far" ? slices(a, b) : [a, b]).map((y) => [
              p(-1, y),
              p(1, y),
            ]),
          );
        });
        for (const u of tier !== "far" ? [-0.94, 0] : [-0.97]) {
          const sill = p(u, -2.75),
            lintel = p(u, -1.5);
          beam(edge, sill, lintel, 0.105, 0.105);
        }
        if (tier !== "far") {
          const stripe = (u, y) =>
            p(u, y).map((a, i) => (i === 1 ? a : a * 1.012));
          strip(
            shine,
            slices(-2.68, -1.64).map((y) => [
              stripe(-0.61 + (y + 2.68) * 0.29, y),
              stripe(-0.52 + (y + 2.68) * 0.29, y),
            ]),
          );
        }
      }
    box(edge, [0, -1.32, 0], 1.98, 0.08, 1.88);
    box(midnight, [0, -3.69, 0], 1.96, 0.09, 1.86);
    box(steel, [0, -0.61, 0.22], 0.15, 1.14, 0.22).rotation.x = 0.19;
    for (const s of signs)
      box(bright, [s * 0.54, -3.39, 1.05], 0.68, 0.43, 0.24);
    box(midnight, [0, -0.1, 0.12], 1.32, 0.23, 0.41);
    return group;
  }
  for (const side of signs) {
    // Glazed end walls and the two sliding door leaves.
    for (const end of [true, false]) {
      const point = (u, y, d = 0) =>
        end
          ? [side * (X(y) + d), y, -side * u * Z(y)]
          : [side * u * X(y), y, side * (Z(y) + d)];
      const doorway = !end && side > 0;
      const panel = (m, l, r, a, b, d = 0) => {
        const cuts = doorway
          ? [l, ...[-0.51, 0, 0.51].filter((x) => l < x && x < r), r]
          : [l, r];
        for (let i = 1; i < cuts.length; i++) {
          const u = cuts[i - 1],
            v = cuts[i];
          if (doorway && u >= -0.51 && v <= 0.51) parent = doors[+(u >= 0)];
          strip(
            m,
            slices(a, b).map((y) => [point(u, y, d), point(v, y, d)]),
          );
          parent = group;
        }
      };
      panel(enamel, -1, 1, -3.68, -3.34);
      panel(midnight, -1, 1, -3.34, -2.77);
      panel(rubber, -1, 1, -2.77, -2.71);
      panel(glass, -1, 1, -2.71, -1.63);
      panel(rubber, -1, 1, -1.63, -1.5);
      panel(enamel, -1, 1, -1.5, -1.32);
      panel(edge, -1, 1, -1.35, -1.32, 0.004);
      panel(rubber, -1, 1, -3.57, -3.55, 0.004);
      panel(steel, -0.94, 0.94, -2.758, -2.735, 0.004);
      if (!doorway)
        for (const [a, w] of [
          [-0.67, 0.15],
          [-0.48, 0.035],
          [0.42, 0.09],
        ]) {
          strip(
            shine,
            slices(-2.7, -1.65).map((y) => {
              const u = a + (y + 2.7) * 0.29;
              return [point(u, y, 0.006), point(u + w, y, 0.006)];
            }),
          );
        }
      if (end) {
        wordmark((x, y) => point(x, y, 0.007));
        const badge = (x, y) =>
          point(x * 0.18 - 0.735, y * 0.195 - 3.045, 0.042);
        const shield = [
          [-1, 1],
          [1, 1],
          [1, -0.24],
          [0.85, -0.65],
          [0.55, -0.98],
          [0, -1.2],
          [-0.55, -0.98],
          [-0.85, -0.65],
          [-1, -0.24],
        ];
        decal(white, shield, (x, y) =>
          point(x * 0.18 - 0.735, y * 0.195 - 3.045, 0.014),
        );
        decal(midnight, shield, (x, y) =>
          point(x * 0.15 - 0.735, y * 0.162 - 3.045, 0.029),
        );
        decal(
          chevron,
          [
            [-0.52, 0.57],
            [0.52, 0.57],
            [0.52, 0.21],
            [0, 0.45],
            [-0.52, 0.21],
          ],
          badge,
        );
        decal(
          chevronLight,
          [
            [-0.52, 0.08],
            [0, 0.38],
            [0.52, 0.08],
            [0.52, -0.25],
            [0, 0.05],
            [-0.52, -0.25],
          ],
          badge,
        );
        decal(
          white,
          [
            [-0.52, -0.58],
            [0, -0.24],
            [0.52, -0.58],
          ],
          badge,
        );
      } else {
        for (const s of [-1, 0, 1]) {
          const k = s * 0.51;
          if (doorway && !s) continue;
          panel(enamel, k - 0.049, k + 0.049, -3.68, -1.32, 0.018);
          panel(rubber, k - 0.014, k + 0.014, -3.68, -1.32, 0.026);
          for (const y of [-1.56, -1.92, -2.71, -3.56])
            rod(
              bright,
              point(k + 0.031, y, 0.02),
              point(k + 0.031, y, 0.038),
              0.014,
              6,
            );
        }
        for (const s of signs) {
          const k = s * 0.26;
          panel(steel, k - 0.2, k + 0.2, -1.778, -1.762, 0.012);
          panel(rubber, k - 0.059, k + 0.059, -1.75, -1.7, 0.016);
        }
      }
    }
    for (const s of signs) {
      const post = (y) => [s * X(y), y, side * Z(y)];
      const corners = levels.map((y) => v(...post(y)));
      put(
        new T.TubeGeometry(new T.CatmullRomCurve3(corners), 12, 0.078, 14),
        enamel,
      );
      rod(edge, post(-1.32), [s * 0.86, -0.995, side * 0.835], 0.077);
      box(midnight, post(-2.5), 0.21, 0.33, 0.21, 0.085);
      for (const y of [-2.58, -2.43])
        rod(
          rubber,
          [s * 1.25, y, side * 1.04],
          [s * 1.27, y, side * 1.04],
          0.027,
        );
    }
    // Padded four-place bench, with an aisle rail and under-seat brackets.
    rod(steel, [side * 0.67, -3.28, -0.86], [side * 0.67, -3.28, 0.86], 0.065);
    for (let j = 0; j < 4; j++) {
      const z = (j - 1.5) * 0.432;
      box(
        upholstery,
        [side * 0.77, -3.17, z],
        0.47,
        0.14,
        0.423,
        0.055,
        "Seat " + (j + (side > 0 ? 5 : 1)),
      );
      box(
        upholstery,
        [side * 0.975, -2.89, z],
        0.11,
        0.49,
        0.423,
        0.045,
      ).rotation.z = -side * 0.15;
    }
    for (const s of signs)
      box(rubber, [side * 0.73, -3.44, s * 0.55], 0.31, 0.345, 0.07);
    // Hollow ski pockets with two rows of slots, wear strips and drainage ports.
    parent = doors[+(side > 0)];
    const x = 0.595 * side;
    for (const z of [1.075, 1.206, 1.337]) {
      box(steel, [x, -3.398, z], 0.721, 0.48, 0.022).rotation.x = -0.135;
      box(rubber, [x, -3.145, z - 0.033], 0.746, 0.041, 0.042);
    }
    for (let i = 0; i <= 4; i++) {
      const xx = x + (i - 2) * 0.176;
      box(bright, [xx, -3.397, 1.205], 0.026, 0.51, 0.279).rotation.x = -0.135;
      box(rubber, [xx, -3.145, 1.172], 0.034, 0.042, 0.299);
      if (i === 4) continue;
      for (const y of [-3.21, -3.586]) {
        const z = 1.354 - (y + 3.398) * 0.136;
        rod(
          rubber,
          [xx + 0.088, y, z - 0.013],
          [xx + 0.088, y, z + 0.003],
          0.031,
          6,
        );
      }
    }
    box(bright, [x, -3.655, 1.24], 0.74, 0.044, 0.294);
    for (const y of [-3.17, -3.57])
      box(steel, [x, y, 1.018], 0.535, 0.052, 0.21);
    parent = group;
  }
  box(rubber, [0, -3.697, 0], 2.02, 0.116, 1.93, 0.05);
  box(edge, [0, -3.62, 0], 1.976, 0.06, 1.86);
  box(steel, [0, -3.7, 1.007], 1.72, 0.07, 0.142, 0.016);
  box(midnight, [0, -1.357, 0], 2.08, 0.134, 1.94, 0.055);
  box(enamel, [0, -1.287, 0], 1.91, 0.11, 1.82, 0.047);
  for (const s of signs) {
    box(amber, [s * 0.71, -1.66, 0], 0.056, 0.037, 1.65);
    box(midnight, [s * 0.71, -1.527, 0], 0.085, 0.23, 1.69);
    box(steel, [s * 0.67, -1.144, 0], 0.105, 0.1, 1.763);
    box(steel, [0, -1.083, s * 0.704], 1.805, 0.103, 0.115);
    rod(bright, [-0.863, -1, s * 0.83], [0.863, -1, s * 0.83], 0.018);
    for (const t of signs) {
      rod(
        rubber,
        [s * 0.67, -1.23, t * 0.704],
        [s * 0.67, -1.18, t * 0.704],
        0.085,
      );
      rod(
        bright,
        [s * 0.67, -1.039, t * 0.704],
        [s * 0.67, -1.005, t * 0.704],
        0.043,
        6,
      );
    }
  }
  box(edge, [0, -1.06, 0], 0.3, 0.165, 1.515, 0.035);
  // Offset forged suspension neck and pivot.
  const arm = [
    [0, -1.05, 0],
    [0, -0.95, 0.19],
    [0, -0.79, 0.334],
    [0, -0.63, 0.384],
    [0, -0.48, 0.38],
    [0, -0.14, 0.293],
  ];
  for (let i = 1; i < arm.length; i++)
    beam(steel, arm[i - 1], arm[i], 0.135, 0.122);
  rod(edge, [-0.157, -0.59, 0.38], [0.156, -0.59, 0.38], 0.087, 12);
  rod(bright, [-0.17, -0.59, 0.38], [0.17, -0.59, 0.38], 0.047, 6);
  rod(steel, [0, -0.59, 0.38], [0, -0.18, 0.61], 0.023);
  parent = new T.Group();
  parent.name = "Grip assembly";
  group.add(parent);
  box(steel, [0, -0.158, 0.266], 0.248, 0.177, 0.682, 0.03);
  box(midnight, [0, -0.045, 0], 0.52, 0.215, 0.237, 0.032);
  rod(edge, [-0.37, 0, 0], [0.37, 0, 0], 0.079, 12, "Grip");
  for (const s of signs) {
    beam(edge, [0, 0.03, 0.192], [s * 0.745, -0.24, 0.192], 0.09, 0.103);
    rod(
      rubber,
      [s * 0.537, -0.165, 0.13],
      [s * 0.537, -0.165, 0.267],
      0.092,
      12,
    );
    rod(
      bright,
      [s * 0.537, -0.165, 0.115],
      [s * 0.537, -0.165, 0.285],
      0.038,
      6,
    );
    rod(
      steel,
      [s * 0.218, -0.064, -0.14],
      [s * 0.218, -0.064, 0.327],
      0.041,
      8,
    );
  }
  return group;
}
