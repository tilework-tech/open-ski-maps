import {
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  CylinderGeometry,
  TubeGeometry,
  PlaneGeometry,
  BoxGeometry,
  CatmullRomCurve3,
  BufferGeometry,
  Float32BufferAttribute,
  DoubleSide,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const vec = (a) => new Vector3(...a);
const mat = (color, metalness, roughness) =>
  new MeshStandardMaterial({ color, metalness, roughness });
const zinc = mat(0xb8c3cd, 0.62, 0.36);
const steel = mat(0x667381, 0.72, 0.31);
const rubber = mat(0x14191f, 0.08, 0.58);
const vinyl = mat(0x343943, 0.11, 0.47);
const trim = mat(0x232932, 0.31, 0.31);
const white = mat(0xf4f7fb, 0.21, 0.33);
const tinted = new MeshStandardMaterial({
  color: 0x085af8,
  transparent: true,
  opacity: 0.61,
  metalness: 0.14,
  roughness: 0.14,
  side: DoubleSide,
  depthWrite: false,
});

function add(parent, object, pos) {
  object.position.set(...pos);
  parent.add(object);
  return object;
}
function group(parent, name, pos) {
  const g = add(parent, new Group(), pos);
  g.name = name;
  return g;
}
function box(parent, material, pos, size, radius = 0, angle = 0) {
  const geometry = radius
    ? new RoundedBoxGeometry(...size, 1, radius)
    : new BoxGeometry(...size);
  const mesh = add(parent, new Mesh(geometry, material), pos);
  mesh.rotation.z = angle;
  return mesh;
}
// Crossed metal strips read from above and beside the cable for four triangles per rail.
function rail(parent, material, pos, [w, h, d], angle = 0) {
  const faces = [
    new PlaneGeometry(w, h),
    new PlaneGeometry(w, d).rotateX(Math.PI / 2),
    new PlaneGeometry(d, h).rotateY(Math.PI / 2),
  ];
  const longest = Math.max(w, h, d);
  faces.splice(longest === w ? 2 : longest === h ? 1 : 0, 1);
  const mesh = add(parent, new Mesh(mergeGeometries(faces), material), pos);
  mesh.rotation.z = angle;
  return mesh;
}
function rod(parent, material, start, end, radius, sides = 10) {
  const delta = vec(end).sub(vec(start));
  const geometry = new CylinderGeometry(radius, radius, delta.length(), sides);
  const mesh = add(
    parent,
    new Mesh(geometry, material),
    vec(start).lerp(vec(end), 0.5).toArray(),
  );
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  return mesh;
}
function pipe(parent, material, points, radius, segments) {
  const path = new CatmullRomCurve3(points.map(vec));
  const geometry = new TubeGeometry(path, segments, radius, 8, false);
  return add(parent, new Mesh(geometry, material), [0, 0, 0]);
}

function hanger(root, width) {
  const assembly = group(root, "Grip and suspension", [0, 0, 0]);
  box(assembly, steel, [0, 0.005, 0], [0.41, 0.132, 0.13], 0.024);
  rod(assembly, zinc, [0, 0, -0.075], [0, 0, 0.29], 0.073, 16);
  rod(assembly, steel, [0, 0.02, 0.09], [0, 0.24, 0.47], 0.033);
  // Spring stack on the detachable grip actuator
  for (let i = 0; i < 9; i++) {
    const z = 0.184 + i * 0.031,
      y = 0.02 + (z - 0.09) * 0.579;
    rod(assembly, rubber, [0, y, z], [0, y + 0.011, z + 0.019], 0.078, 12);
  }
  rod(assembly, steel, [0, -0.02, 0.21], [0, -0.02, 0.6], 0.026);
  rod(assembly, rubber, [-0.042, -0.02, 0.6], [0.042, -0.02, 0.6], 0.061, 14);
  for (const s of [-1, 1]) {
    rod(assembly, zinc, [s * 0.145, 0.04, 0], [s * 0.385, 0.04, 0], 0.023);
    rod(
      assembly,
      rubber,
      [s * 0.307, 0.022, -0.045],
      [s * 0.307, 0.022, 0.045],
      0.063,
      14,
    );
    rod(
      assembly,
      steel,
      [s * 0.307, 0.022, -0.05],
      [s * 0.307, 0.022, 0.05],
      0.029,
    );
  }
  const grip = group(root, "Grip assembly", [0, 0, 0]);
  grip.add(...assembly.children.slice());
  pipe(
    assembly,
    zinc,
    [
      [0, 0, 0.22],
      [0, -0.25, 0.42],
      [0, -0.55, 0.44],
      [0, -0.77, 0.34],
      [0, -0.916, 0],
    ],
    0.065,
    18,
  );
  rod(assembly, steel, [-0.12, -0.916, 0], [0.12, -0.916, 0], 0.09, 16);
  rod(assembly, zinc, [-0.135, -0.916, 0], [0.135, -0.916, 0], 0.043, 6);
  for (const s of [-1, 1]) {
    box(
      assembly,
      steel,
      [s * 0.069, -0.48, 0.43],
      [0.018, 0.135, 0.111],
      0.007,
    );
    for (const y of [-0.518, -0.442])
      rod(assembly, zinc, [s * 0.075, y, 0.43], [s * 0.09, y, 0.43], 0.018, 6);
  }
  const bracket = width * 0.62;
  box(assembly, steel, [0, -1.058, 0], [0.093, 0.065, bracket * 2]);
  for (const s of [-1, 1]) {
    box(
      assembly,
      zinc,
      [0, -0.99, s * bracket * 0.5],
      [0.111, 0.11, bracket + 0.04],
    ).rotation.x = s * Math.atan(0.15 / bracket);
    box(
      assembly,
      steel,
      [0, -1.103, s * bracket],
      [0.165, 0.208, 0.153],
      0.014,
    );
    for (const y of [-1.046, -1.166])
      rod(
        assembly,
        zinc,
        [-0.09, y, s * bracket],
        [0.09, y, s * bracket],
        0.028,
        6,
      );
  }
  pipe(
    assembly,
    rubber,
    [
      [0.064, -0.145, 0.35],
      [0.067, -0.63, 0.45],
      [0.07, -0.922, 0.55],
      [0.074, -1.022, width - 0.26],
      [0.073, -1.17, width],
      [0, -1.61, width + 0.045],
      [-0.26, -2.12, width],
    ],
    0.009,
    30,
  );
}

function canopy(root, width, color, tier) {
  const glass = tinted.clone();
  if (color) glass.color.set(color);
  const hood = group(root, "Hood", [-0.26, -2.12, 0]);
  // Sweep an elliptical section across the cabin, curling it around each hinge.
  const side = [
    [0.019, width],
    [0.57, width],
    [0.81, width - 0.003],
    [0.89, width - 0.016],
    [0.95, width - 0.049],
    [0.98, width - 0.099],
    [0.995, width - 0.174],
    [1, width - 0.31],
  ];
  const rows =
    tier !== "near"
      ? [
          [0.02, -width],
          [0.9, -width],
          [1, -width + 0.18],
          [1, width - 0.18],
          [0.9, width],
          [0.02, width],
        ]
      : [
          ...side.map(([r, z]) => [r, -z]),
          [1.017, -0.81],
          [1.023, 0],
          [1.017, 0.81],
          ...side.reverse(),
        ];
  const steps = tier === "near" ? 20 : tier !== "far" ? 8 : 4,
    vertices = [],
    indices = [];
  const point = ([r, z], i) => {
    const angle = -0.72 + (2.36 * i) / steps;
    return [0.89 * r * Math.cos(angle), 0.835 * r * Math.sin(angle), z];
  };
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i <= steps; i++) {
      vertices.push(...point(rows[j], i));
      if (i && j) {
        const k = j * (steps + 1) + i;
        indices.push(k - steps - 2, k - steps - 1, k, k - steps - 2, k, k - 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  add(hood, new Mesh(geometry, glass), [0, 0, 0]);
  if (tier !== "near") {
    if (tier !== "far")
      for (const edge of [0, steps])
        rod(hood, rubber, point(rows[2], edge), point(rows[3], edge), 0.029, 4);
    return;
  }
  for (const edge of [0, steps])
    pipe(
      hood,
      rubber,
      rows.map((row) => point(row, edge)),
      edge ? 0.019 : 0.026,
      42,
    );
  for (const s of [-1, 1]) {
    const z = s * width;
    rod(hood, trim, [0, 0, z - 0.038], [0, 0, z + 0.038], 0.107, 16);
    rod(hood, steel, [0, 0, z - 0.051], [0, 0, z + 0.051], 0.063, 16);
    rod(hood, zinc, [0, 0, z - 0.062], [0, 0, z + 0.062], 0.029, 6);
  }
}

function bench(root, count, pitch, accent) {
  const six = count === 6;
  const span = count * pitch;
  box(root, trim, [0, -2.795, 0], [0.59, 0.089, span + 0.075], 0.035);
  for (const x of [-0.215, 0.213])
    rod(
      root,
      zinc,
      [x, -2.84, -span / 2 - 0.08],
      [x, -2.84, span / 2 + 0.08],
      0.034,
    );
  for (const y of [-2.5, -2.087]) {
    const x = -0.35 - (y + 2.5) * 0.18;
    rod(root, steel, [x, y, -span / 2 - 0.06], [x, y, span / 2 + 0.06], 0.031);
  }
  for (let i = 0; i < count; i++) {
    const z = (i + 0.5 - count / 2) * pitch;
    const seat = group(root, "Seat " + (i + 1), [0, -2.707, z]);
    const cushion = box(
      seat,
      vinyl,
      [0.019, 0, 0],
      [0.59, 0.134, pitch - 0.008],
      0.048,
      0.055,
    );
    const back = box(
      seat,
      vinyl,
      [-0.281, 0.337, 0],
      [0.129, 0.677, pitch - 0.008],
      0.049,
      0.18,
    );
    for (const part of [cushion, back]) {
      const p = part.geometry.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const rise = 0.026 * Math.pow((2 * p.getZ(j)) / pitch, 4);
        if (part === back) p.setX(j, p.getX(j) + rise);
        else p.setY(j, p.getY(j) + rise);
      }
      part.geometry.computeVertexNormals();
    }
    box(
      seat,
      trim,
      [-0.344, 0.687, 0],
      [0.14, 0.149, pitch - 0.006],
      0.041,
      0.18,
    );
    box(
      seat,
      accent,
      [-0.275, 0.638, 0],
      [0.009, 0.016, pitch - 0.061],
      0,
      0.18,
    );
    if (!six) {
      for (const side of [-1, 1]) {
        const z = side * (pitch / 2 - 0.054);
        box(seat, trim, [-0.223, 0.343, z], [0.063, 0.56, 0.067], 0.029, 0.18);
        box(seat, trim, [0.04, 0.067, z], [0.479, 0.041, 0.067], 0.018, 0.055);
      }
    }
    box(seat, rubber, [0.308, 0.023, 0], [0.034, 0.068, pitch - 0.031], 0.016);
  }
  // Backboard with a geometric mountain shield and two stripes
  const board = group(root, "Backboard", [-0.442, -2.316, 0]);
  board.rotation.z = 0.18;
  box(board, trim, [0, 0, 0], [0.049, six ? 0.573 : 0.36, span], 0.024);
  for (const s of [-1, 1]) {
    box(
      board,
      accent,
      [-0.026, 0, s * span * 0.277],
      [0.007, 0.032, span * 0.396],
    );
    box(
      board,
      white,
      [-0.031, 0.022, s * 0.051],
      [0.008, 0.028, 0.137],
    ).rotation.x = s * 0.61;
    box(
      board,
      accent,
      [-0.031, -0.036, s * 0.051],
      [0.008, 0.037, 0.137],
    ).rotation.x = s * 0.61;
  }
}

function restraint(root, count, pitch) {
  const half = (count * pitch) / 2 + 0.02;
  const bar = group(root, "Bar", [-0.26, -2.12, 0]);
  pipe(
    bar,
    steel,
    [
      [0, 0, -half],
      [0.21, -0.15, -half],
      [0.604, -0.229, -half],
      [0.68, -0.23, -half + 0.091],
      [0.68, -0.23, 0],
      [0.68, -0.23, half - 0.091],
      [0.604, -0.229, half],
      [0.21, -0.15, half],
      [0, 0, half],
    ],
    0.024,
    40,
  );
  for (let i = 0; i < count / 2; i++) {
    const z = Math.min(2 * i + 1 - count / 2, count / 2 - 1) * pitch;
    rod(
      bar,
      steel,
      [0.68, -0.23, z - 0.048],
      [0.68, -0.23, z + 0.048],
      0.047,
      16,
    );
    pipe(
      bar,
      zinc,
      [
        [0.68, -0.23, z],
        [0.676, -0.54, z],
        [0.714, -0.67, z],
        [0.85, -1.13, z],
      ],
      0.021,
      10,
    );
    rod(
      bar,
      steel,
      [0.85, -1.13, z - 0.04],
      [0.85, -1.13, z + 0.04],
      0.036,
      12,
    );
    rod(bar, steel, [0.85, -1.13, z - 0.3], [0.85, -1.13, z + 0.3], 0.022);
    for (const s of [-1, 1]) {
      rod(
        bar,
        rubber,
        [0.68, -0.23, z + s * 0.055],
        [0.68, -0.23, z + s * (pitch - 0.055)],
        0.037,
      );
      box(
        bar,
        rubber,
        [0.85, -1.123, z + s * 0.164],
        [0.142, 0.042, 0.293],
        0.016,
      );
      for (let j = -1; j <= 1; j++)
        box(
          bar,
          trim,
          [0.85 + j * 0.04, -1.1, z + s * 0.164],
          [0.012, 0.007, 0.25],
        );
    }
  }
}

/** `color` paints the bubble, or the seat trim when there is none. */
export function chair(n, bubble, color, tier = "near") {
  const six = n === 6,
    pitch = six ? 0.54 : 0.545,
    half = (n * pitch) / 2,
    width = half + 0.173;
  const root = new Group();
  root.name = n + "-seat chair";
  const accent = mat(
    color && !bubble ? color : bubble ? 0x1883ea : 0xe43632,
    0.13,
    0.33,
  );
  if (tier !== "near") {
    // Open yoke, canted backs and paired footrests follow the same pivots.
    box(root, steel, [0, -0.055, 0.13], [0.64, 0.16, 0.32]);
    rail(root, zinc, [0, -0.56, 0.2], [0.105, 1.14, 0.12]).rotation.x = -0.31;
    if (tier !== "far")
      for (const s of [-1, 1])
        rail(
          root,
          zinc,
          [0, -1.03, s * 0.31 * width],
          [0.092, 0.095, 0.68 * width],
        ).rotation.x = s * 0.24;
    rail(root, zinc, [0, -1.14, 0], [0.117, 0.105, width * 2]);
    for (const s of [-1, 1]) {
      rail(
        root,
        zinc,
        [-0.15, -1.98, s * (width - 0.044)],
        [0.095, 1.78, 0.092],
        -0.19,
      );
    }
    if (tier !== "far") {
      for (const s of [-1, 1]) {
        box(
          root,
          zinc,
          [-0.22, -2.84, s * (width - 0.099)],
          [0.36, 0.076, 0.18],
        );
        box(root, steel, [s * 0.25, -0.06, 0.11], [0.105, 0.22, 0.34]);
      }
      for (const y of [-2.51, -2.195])
        box(
          root,
          steel,
          [-0.399 - (y + 2.51) * 0.18, y, 0],
          [0.049, 0.05, 2 * half + 0.12],
        );
    }
    box(root, vinyl, [0, -2.75, 0], [0.65, 0.23, half * 2 + 0.16]);
    box(root, vinyl, [-0.29, -2.34, 0], [0.18, 0.77, half * 2], 0, 0.18);
    box(root, accent, [-0.342, -2.05, 0], [0.235, 0.074, half * 2], 0, 0.18);
    if (tier !== "far")
      for (let i = 1; i < n; i++)
        box(
          root,
          trim,
          [-0.292, -2.35, i * pitch - half],
          [0.206, 0.69, 0.035],
          0,
          0.18,
        );
    const bar = group(root, "Bar", [-0.26, -2.12, 0]);
    rail(bar, steel, [0.68, -0.23, 0], [0.069, 0.07, half * 2]);
    for (const s of [-1, 1])
      rail(bar, steel, [0.34, -0.115, s * half], [0.725, 0.069, 0.055], -0.326);
    for (let i = 0; i < n / 2; i++) {
      const z = Math.min(2 * i + 1 - n / 2, n / 2 - 1) * pitch;
      rail(bar, zinc, [0.765, -0.68, z], [0.052, 0.94, 0.05], 0.187);
      rail(bar, rubber, [0.85, -1.13, z], [0.15, 0.065, 0.61]);
    }
    if (bubble) canopy(root, width - 0.092, color, tier);
    return root;
  }
  hanger(root, width);
  rod(
    root,
    zinc,
    [0, -1.142, -width + 0.329],
    [0, -1.142, width - 0.329],
    0.05,
  );
  for (const s of [-1, 1]) {
    const z = s * width;
    pipe(
      root,
      zinc,
      [
        [0, -1.142, z - s * 0.33],
        [0, -1.166, z - s * 0.178],
        [0, -1.258, z - s * 0.065],
        [-0.025, -1.432, z],
        [-0.26, -2.12, z],
        [-0.33, -2.51, z],
        [-0.276, -2.74, z - s * 0.021],
        [-0.164, -2.835, z - s * 0.123],
        [0.213, -2.84, z - s * 0.123],
      ],
      0.05,
      32,
    );
    rod(
      root,
      steel,
      [-0.26, -2.12, z - s * 0.173],
      [-0.26, -2.12, z + s * 0.069],
      0.043,
    );
    rod(
      root,
      zinc,
      [-0.26, -2.12, z + s * 0.07],
      [-0.26, -2.12, z + s * 0.084],
      0.031,
      6,
    );
    for (const y of [-1.774, -1.888]) {
      const x = -0.025 - (Math.abs(y) - 1.432) * 0.334;
      rod(
        root,
        steel,
        [x + 0.009, y + 0.027, z],
        [x - 0.009, y - 0.027, z],
        0.062,
        16,
      );
      rod(root, zinc, [x, y, z + s * 0.055], [x, y, z + s * 0.072], 0.018, 6);
    }
    const inner = s * (half + 0.047);
    box(root, trim, [0.008, -2.612, inner], [0.596, 0.325, 0.081], 0.04);
    box(root, rubber, [0.008, -2.45, inner], [0.616, 0.071, 0.104], 0.034);
    rod(root, steel, [-0.26, -2.12, inner], [-0.258, -2.52, inner], 0.03);
    for (const x of [-0.19, 0.16])
      rod(
        root,
        steel,
        [x, -2.59, inner],
        [x, -2.59, inner + s * 0.05],
        0.018,
        6,
      );
  }
  bench(root, n, pitch, accent);
  for (let k = 0; k < n; k++) {
    const z = (k + 0.5 - n / 2) * pitch;
    box(root, accent, [-0.42, -2.03, z], [0.046, 0.046, pitch - 0.16]);
    box(root, trim, [0.033, -2.654, z], [0.49, 0.057, pitch - 0.047], 0.023);
    box(root, accent, [0.279, -2.661, z], [0.014, 0.032, pitch - 0.083]);
    for (const y of [-2.28, -2.39, -2.5])
      box(
        root,
        vinyl,
        [-0.195, y, z],
        [0.065, 0.091, pitch - 0.085],
        0.025,
        -0.11,
      );
  }
  restraint(root, n, pitch);
  if (bubble) canopy(root, width - 0.092, color, tier);
  return root;
}

// A fixed-grip single. The offset hanger leaves the loading side open.
// The wire back, swing bar and bent footrest share the seat's outside rail.
export function singleChair(tier) {
  const detail = tier === "near";
  const g = new Group();
  const teal = mat(0x167d75, 0.37, 0.34);
  box(g, steel, [0, 0, 0], [0.35, 0.11, 0.14]);
  if (tier !== "far")
    for (const x of [-0.21, -0.07, 0.07, 0.21])
      box(g, vinyl, [x, -2.65, 0], [0.11, 0.035, 0.56]);
  if (detail) {
    for (const x of [-0.105, 0.105]) {
      rod(g, trim, [x, -0.067, -0.074], [x, -0.067, 0.074], 0.037, 6);
      rod(g, zinc, [x, -0.067, 0.074], [x, -0.067, 0.096], 0.053, 6);
    }
    pipe(
      g,
      teal,
      [
        [0, 0, 0.04],
        [0, -0.45, 0.04],
        [0, -0.73, 0.02],
        [0, -0.86, -0.15],
        [0, -0.98, -0.34],
        [0, -1.19, -0.38],
        [0, -2.57, -0.38],
        [0, -2.77, -0.3],
        [0, -2.79, 0],
        [0, -2.79, 0.32],
      ],
      0.037,
      34,
    );
    for (const s of [-1, 1]) {
      const z = s * 0.31;
      pipe(
        g,
        teal,
        [
          [0.24, -2.76, z],
          [-0.25, -2.76, z],
          [-0.32, -2.68, z],
          [-0.395, -2.15, z],
          [-0.37, -2.07, z],
          [-0.375, -2.07, 0],
        ],
        0.022,
        16,
      );
      rod(g, teal, [-0.3, -2.57, z], [0.14, -2.57, z], 0.02);
      rod(g, teal, [0.14, -2.57, z], [0.21, -2.76, z], 0.02);
    }
    for (let j = -2; j <= 2; j++) {
      const z = 0.098 * j;
      rod(g, teal, [-0.305, -2.72, z], [-0.395, -2.07, z], 0.013, 6);
    }
    box(g, vinyl, [-0.365, -2.28, 0], [0.031, 0.125, 0.24], 0.01, 0.14);
    box(g, zinc, [-0.383, -2.28, 0], [0.009, 0.095, 0.216], 0, 0.14);
    rod(g, steel, [0, -2.4, -0.43], [0, -2.4, -0.32], 0.064);
    pipe(
      g,
      teal,
      [
        [0, -2.4, -0.38],
        [0.32, -2.4, -0.38],
        [0.38, -2.4, -0.31],
        [0.38, -2.4, 0.31],
      ],
      0.023,
      14,
    );
    rod(g, rubber, [0.38, -2.4, -0.18], [0.38, -2.4, 0.26], 0.037);
    pipe(
      g,
      teal,
      [
        [0.28, -2.4, -0.38],
        [0.41, -2.63, -0.38],
        [0.61, -3.14, -0.38],
        [0.685, -3.18, -0.3],
        [0.685, -3.18, 0.34],
      ],
      0.025,
      18,
    );
    rod(g, rubber, [0.685, -3.18, -0.26], [0.685, -3.18, 0.31], 0.032);
  } else {
    box(g, teal, [0, -0.4, 0], [0.08, 0.8, 0.08]);
    box(g, teal, [0, -0.9, -0.19], [0.083, 0.47, 0.08]).rotation.x = 1.04;
    box(g, teal, [0, -1.89, -0.38], [0.08, 1.82, 0.08]);
    for (const z of [-0.31, 0, 0.31])
      box(g, teal, [-0.35, -2.41, z], [0.054, 0.72, 0.045], 0, 0.15);
    box(g, teal, [-0.4, -2.07, 0], [0.06, 0.055, 0.67]);
    box(g, teal, [0.37, -2.4, 0], [0.065, 0.06, 0.72]);
    box(g, teal, [0.18, -2.4, -0.38], [0.4, 0.06, 0.06]);
    box(g, teal, [0.315, -2.78, -0.38], [0.068, 1.06, 0.068], 0, 0.66);
    box(g, teal, [0.63, -3.18, 0], [0.08, 0.08, 0.8]);
  }
  box(g, rubber, [0, -2.72, 0], [0.579, 0.13, 0.592], detail ? 0.043 : 0);
  return g;
}
