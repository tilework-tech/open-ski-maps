import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { letters } from "./text.js";

const paint = (color, metalness = 0.28, roughness = 0.51) =>
  new MeshStandardMaterial({ color, metalness, roughness });
const steel = paint(0xa8b6bf, 0.48),
  light = paint(0xd1d9dc, 0.38);
const grey = paint(0x5c707c),
  slate = paint(0x31414d),
  dark = paint(0x18242e);
const rubber = paint(0x131920, 0),
  cement = paint(0x928d83, 0.02);
const amber = paint(0xffad27),
  white = paint(0xf9fcfa),
  blue = paint(0x36affe);
const pane = paint(0x234362, 0.38, 0.17),
  red = paint(0xff3531);
const lamp = paint(0xfff9ca);
lamp.emissive.setHex(0xffba61);
const unitY = new Vector3(0, 1, 0);
const sides = [-1, 1];

function place(g, child, x, y, z) {
  child.position.set(x, y, z);
  g.add(child);
  return child;
}
const group = (g, ...xyz) => place(g, new Group(), ...xyz);
const mesh = (g, m, geo, ...xyz) => place(g, new Mesh(geo, m), ...xyz);
const box = (g, m, x, y, z, a, b, c) =>
  mesh(g, m, new BoxGeometry(a, b, c), x, y, z);
const round = (g, m, x, y, z, r, h, n = 16, top = r) =>
  mesh(g, m, new CylinderGeometry(top, r, h, n), x, y, z);
function beam(g, m, start, end, width, depth = width) {
  const a = new Vector3(...start),
    b = new Vector3(...end);
  const center = a.clone().lerp(b, 0.5);
  const bar = box(g, m, ...center.toArray(), width, a.distanceTo(b), depth);
  bar.quaternion.setFromUnitVectors(unitY, b.sub(a).normalize());
  return bar;
}
function lettering(g, str, m, h, x, y, z, side, limit = Infinity) {
  const geo = letters(str, h);
  if (!geo) return;
  const label = mesh(g, m, geo, x, y, z);
  label.scale.x = Math.min(1, limit / geo.userData.width);
  if (side < 0) label.rotation.y = Math.PI;
}
function ladder(g, x, lo, hi) {
  for (const s of sides) {
    box(g, steel, x, (lo + hi) / 2, 0.245 * s, 0.057, hi - lo, 0.045);
    for (let y = lo + 0.35; y < hi - 0.4; y += 1.9)
      box(g, grey, x * 0.69, y, 0.245 * s, 0.39, 0.06, 0.054);
  }
  for (let y = lo + 0.12; y < hi; y += 0.305)
    box(g, light, x, y, 0, 0.035, 0.036, 0.49);
}
function bogie(g, s, x) {
  const axle = (parent, mat, u, v, w, r, len, n = 12) => {
    round(parent, mat, u, v, w, r, len, n).rotation.x = Math.PI / 2;
  };
  const truck = group(g, x, 0, 0);
  const wheel = group(truck, 0, 0, 0);
  wheel.name = "Wheel";
  axle(wheel, rubber, 0, 0, 0, 0.25, 0.125, 20);
  for (const j of sides) axle(wheel, steel, 0, 0, 0.079 * j, 0.265, 0.036, 20);
  axle(wheel, grey, 0, 0, 0.103 * s, 0.197, 0.024, 16);
  axle(wheel, light, 0, 0, 0.129 * s, 0.083, 0.062);
  for (let k = 0; k < 5; k++) {
    const a = (k * 2 * Math.PI) / 5;
    axle(
      wheel,
      slate,
      0.142 * Math.cos(a),
      0.142 * Math.sin(a),
      0.118 * s,
      0.034,
      0.015,
      6,
    );
  }
  axle(truck, grey, 0, 0, -0.15 * s, 0.064, 0.19);
}

/** Without `detail`, small parts go and each row of wheels is one block. */
export function tower(detail) {
  const root = new Group();
  root.name = "Line tower";
  box(root, cement, 0, -7.8, 0, 1.53, 0.4, 1.53);
  round(root, steel, 0, -4.01, 0, 0.396, 7.0, detail ? 20 : 7, 0.323);
  for (const s of sides) {
    box(root, dark, 0, -1.36, s * 0.398, 0.78, 0.61, 0.11);
    box(root, amber, 0, -1.36, s * 0.46, 0.69, 0.52, 0.035);
  }
  if (detail) {
    box(root, grey, 0, -7.55, 0, 1, 0.1, 1);
    for (const y of [-7.45, -4.65, -1.9, -0.59])
      round(root, grey, 0, y, 0, 0.412 + (y + 7.45) * -0.009, 0.065);
    for (const s of sides)
      for (const j of sides) {
        round(root, steel, 0.42 * s, -7.44, 0.42 * j, 0.055, 0.125, 6);
        beam(
          root,
          steel,
          [0.42 * s, -7.5, 0.32 * j],
          [0.23 * s, -7.05, 0.23 * j],
          0.084,
        );
      }
    ladder(root, -0.535, -7.4, 1.72);
  } else box(root, steel, -0.535, -2.84, 0, 0.05, 9.12, 0.3);
  box(root, steel, 0, -0.52, 0, 0.54, 0.329, 4.96);
  box(root, light, 0, 1.47, 0, 0.15, 0.137, 6.58);
  for (const s of sides) {
    if (detail) {
      box(root, grey, s * 0.328, -0.33, 0, 0.23, 0.073, 4.59);
      for (const z of [-2.2, -1.12, 1.12, 2.2])
        box(root, light, s * 0.45, 0.212, z, 0.043, 1.1, 0.043);
      for (const y of [0.21, 0.73])
        box(root, light, s * 0.45, y, 0, 0.045, 0.04, 4.44);
      box(root, dark, 0, 1.34, s * 2.98, 0.16, 0.145, 0.076);
      box(root, amber, 0.09 * s, 1.285, 0.66, 0.035, 0.3, 0.4);
    }
    beam(root, steel, [0, -0.41, 2.31 * s], [0, 1.48, 2.86 * s], 0.153);
    beam(root, steel, [0, -0.4, 0.08 * s], [0, 1.45, 2.64 * s], 0.093);
    // Tread tangent to the 60 mm haul rope on the inclined span.
    const bank = group(root, 0, 0, s * 3);
    bank.rotation.z = Math.atan(0.24);
    const chassis = group(bank, 0, -0.28, 0);
    box(chassis, grey, 0, -0.32, -0.39 * s, 0.29, 0.36, 0.59);
    if (!detail) {
      box(chassis, steel, 0, -0.12, -0.212 * s, 4.4, 0.34, 0.11);
      box(chassis, slate, 0, 0, 0, 4.15, 0.5, 0.16);
      box(chassis, grey, 0, 0.29, -0.54 * s, 4.62, 0.06, 0.36);
      box(chassis, steel, 0, 1.143, -0.69 * s, 4.62, 0.05, 0.05);
      continue;
    }
    box(chassis, slate, 0, -0.338, -0.235 * s, 2.67, 0.166, 0.116);
    for (const a of sides) {
      const x = 1.21 * a;
      box(chassis, steel, x, -0.19, -0.212 * s, 1.41, 0.145, 0.101);
      box(chassis, grey, x, -0.26, -0.215 * s, 0.22, 0.253, 0.116);
      for (const b of sides) {
        const pivot = x + 0.605 * b;
        box(chassis, steel, pivot, -0.032, -0.195 * s, 0.811, 0.165, 0.1);
        box(chassis, grey, pivot, -0.115, -0.205 * s, 0.145, 0.21, 0.124);
        for (const c of sides) bogie(chassis, s, pivot + 0.293 * c);
      }
      box(chassis, light, x, 0.254, -0.55 * s, 2.37, 0.08, 0.32);
      for (const j of [0.31, 1.54, 2.29]) {
        box(chassis, steel, a * j, 0.69, -0.69 * s, 0.042, 0.928, 0.042);
        beam(
          chassis,
          grey,
          [a * j, 0.25, -0.616 * s],
          [a * j, -0.07, -0.21 * s],
          0.064,
        );
      }
    }
    for (let i = -11; i <= 11; i++)
      box(
        chassis,
        i % 5 ? grey : amber,
        i * 0.199,
        0.307,
        -0.533 * s,
        0.146,
        0.046,
        0.39,
      );
    for (const y of [0.746, 1.143])
      box(chassis, steel, 0, y, -0.69 * s, 4.62, 0.042, 0.045);
  }
  return root;
}

// Connect successive longitudinal strips to form the vaulted roof and raked ends.
function strip(g, m, a, b, c, d) {
  const geo = new BufferGeometry();
  geo.setAttribute(
    "position",
    new Float32BufferAttribute([...a, ...b, ...c, ...d], 3),
  );
  const corners = [a, b, c, d].map((p) => new Vector3(...p));
  const triangles = [];
  for (const [u, v, w] of [
    [0, 2, 1],
    [0, 3, 2],
  ]) {
    if (
      corners[v]
        .clone()
        .sub(corners[u])
        .cross(corners[w].clone().sub(corners[u]))
        .lengthSq() > 1e-12
    )
      triangles.push(u, v, w);
  }
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  return mesh(g, m, geo, 0, 0, 0);
}
function enclosure(g, style, sign, tint, detail) {
  const competition = style === "flat",
    dome = style === "dome";
  const radius = 5.29,
    eave = 1.89;
  const height = dome ? 2.83 : competition ? 2.39 : 1.95;
  const roofMaterial = dome ? steel : slate;
  const front = -11,
    rear = 6,
    center = (front + rear) / 2;
  const lip = competition ? 0 : 0.7;
  const n = detail ? 24 : 12,
    trim = detail ? 2 : 1;
  box(g, steel, center, 0.562, 0, 17 - 2 * lip, 0.225, 10.46);
  box(g, dark, center, 0.742, 0, 17 - 2 * lip, 0.138, 10.52);
  box(g, dark, center, 1.349, 0, 16.92 - 2 * lip, 1.08, 10.53);
  for (const s of sides) {
    const x = center + s * 8.5;
    const base = x - s * lip;
    strip(
      g,
      slate,
      [base, 0.63, -radius * s],
      [base, 0.63, radius * s],
      [x, eave, radius * s],
      [x, eave, -radius * s],
    );
    for (const j of sides) {
      const z = radius * j;
      beam(g, steel, [base, 0.612, z], [x, eave, z], 0.094);
      if (lip) {
        const pts = [
          [base, 0.63, z],
          [x, eave, z],
          [base, eave, z],
        ];
        if (j * s > 0) pts.reverse();
        strip(g, dark, ...pts, pts[2]);
      }
    }
    for (let k = 0; k < n; k++) {
      const profile = (t) => [
        x,
        eave + height * Math.sin((t * Math.PI) / n),
        radius * Math.cos((t * Math.PI) / n) * s,
      ];
      const a = profile(k),
        b = profile(k + 1);
      const rake = competition ? 0 : 0.39;
      a[0] -= (s * rake * (a[1] - eave)) / height;
      b[0] -= (s * rake * (b[1] - eave)) / height;
      // End glazing, trim, and curved longitudinal roof panels.
      strip(g, pane, a, b, [b[0], eave, b[2]], [a[0], eave, a[2]]);
      if (detail) beam(g, light, a, b, 0.105);
      else {
        // The trim of the end, as a flat band.
        const inner = (p) => [p[0], eave + (p[1] - eave) * 0.95, p[2] * 0.98];
        strip(
          g,
          light,
          ...[a, b, inner(b), inner(a)].map(([u, v, w]) => [
            u + 0.03 * s,
            v,
            w,
          ]),
        );
      }
      if (s > 0) {
        const left = (p) => [2 * center - p[0], p[1], p[2]];
        strip(
          g,
          k < trim || k >= n - trim ? dark : roofMaterial,
          a,
          left(a),
          left(b),
          b,
        );
        for (let r = 1; detail && r < 14; r++) {
          const ribX = front + 0.5 + (16 * r) / 14;
          beam(g, grey, [ribX, a[1], a[2]], [ribX, b[1], b[2]], 0.052, 0.057);
        }
      }
    }
    box(g, steel, x, eave, 0, 0.1, 0.112, 10.6);
    box(g, grey, center, eave, radius * s, 17, 0.089, 0.115);
    box(g, light, center, 0.603, radius * s, 17 - 2 * lip, 0.214, 0.104);
    const badge = group(g, center - 5.52 * s, 1.33, 5.31 * s);
    if (s < 0) badge.rotation.y = Math.PI;
    box(badge, white, 0, 0.04, 0, 0.66, 0.689, 0.05);
    box(badge, dark, 0, 0.04, 0.029, 0.568, 0.593, 0.025);
    if (!detail) continue;
    for (let z = -4.5; z <= 4.5; z += 0.9) {
      const rise = height * Math.sqrt(1 - (z / radius) ** 2);
      beam(
        g,
        grey,
        [x, eave, z],
        [x - ((competition ? 0 : 0.39) * s * rise) / height, eave + rise, z],
        0.074,
      );
    }
    for (let row = 1; row <= 2; row++) {
      const z = radius * Math.sqrt(1 - (row / 3) ** 2);
      box(
        g,
        grey,
        x - (s * (competition ? 0 : 0.39) * row) / 3,
        eave + (height * row) / 3,
        0,
        0.069,
        0.071,
        z * 2,
      );
    }
    for (let u = front + lip + 0.09; u < rear - lip; u += 0.158)
      box(g, slate, u, 1.34, 5.275 * s, 0.029, 1.047, 0.032);
    for (const j of sides) {
      beam(badge, white, [0, 0.015, 0.055], [j * 0.244, -0.131, 0.055], 0.059);
      beam(
        badge,
        paint(0x83be40),
        [0, 0.183, 0.055],
        [j * 0.244, 0.044, 0.055],
        0.066,
      );
    }
    if (sign) fascia(g, sign, tint, s);
  }
}
/** The lettering on one side of a terminal, centered along its enclosure. */
const fascia = (g, sign, tint, s) =>
  lettering(g, sign, tint, 0.56, -2.5 + 0.1 * s, 1.33, 5.34 * s, s, 10);
/** Only a terminal's lettering, for stations that share one body. */
export function terminalSign(sign = "", color) {
  const g = new Group();
  for (const s of sides) fascia(g, sign, color ? brighten(color) : blue, s);
  return g;
}

function drive(g, detail) {
  if (!detail) {
    round(g, grey, 0, 0.03, 0, 2.97, 0.166, 16);
    for (const s of sides)
      box(g, slate, -5.45, 0.33, 2.67 * s, 10.92, 0.2, 0.36);
    return;
  }
  const wheel = group(g, 0, 0.03, 0);
  wheel.name = "Bullwheel";
  round(wheel, grey, 0, 0.135, 0, 0.51, 0.48, 24);
  for (let k = 0; k < 36; k++) {
    const arm = group(wheel, 0, 0, 0);
    arm.rotation.y = (k * Math.PI) / 18;
    box(arm, grey, 2.906, 0, 0, 0.134, 0.166, 0.51);
    for (const s of sides)
      box(arm, steel, 2.9, 0.104 * s, 0, 0.185, 0.042, 0.508);
    if (k % 3 === 0) box(arm, steel, 1.6, 0, 0, 2.54, 0.198, 0.139);
  }
  for (const s of sides) {
    box(g, grey, -5.45, 0.382, 2.79 * s, 10.92, 0.128, 0.154);
    for (let j = 0; j < 18; j++) {
      const x = -0.33 - 0.6 * j;
      round(g, rubber, x, 0.286, 2.54 * s, 0.252, 0.121);
      round(g, steel, x, 0.215, 2.54 * s, 0.119, 0.057, 8);
    }
    for (const x of [-9, -5, -1, 3]) {
      box(g, grey, x, 0.411, s * 4.58, 1.41, 0.084, 0.224);
      box(g, lamp, x, 0.36, s * 4.58, 1.25, 0.034, 0.171);
    }
  }
}
// Keep dark brand colors readable on the slate fascia.
const brighten = (color) =>
  paint(new Color(color).lerp(new Color(0xffffff), 0.4));
/**
 * `style` picks the roof, `sign` is the lettering and `color` its paint. Without
 * `detail` only parts go that are too small to see from a distance, so that the
 * two versions look alike there.
 */
export function terminal(style, sign = "", color, detail = true) {
  const station = new Group();
  station.name = style + " terminal";
  enclosure(station, style, sign, color ? brighten(color) : blue, detail);
  drive(station, detail);
  box(station, grey, -2.55, -4.56, 0, 16.8, 0.34, 11.14);
  box(station, light, -2.55, -4.37, 0, 16.75, 0.04, 11.08);
  for (const s of sides) {
    box(station, slate, -5.12, -4.345, 3 * s, 11.48, 0.014, 3.64);
    box(station, amber, -5.12, -4.334, 4.76 * s, 11.44, 0.013, 0.089);
    box(station, steel, -2.55, -4.82, 4.26 * s, 16.37, 0.23, 0.26);
    for (const x of [-9.46, -2.55, 4.36]) {
      box(station, cement, x, -10.46, 4.26 * s, 0.59, 11.08, 0.59);
      if (!detail) continue;
      beam(
        station,
        grey,
        [x, -5.98, 4.26 * s],
        [x + 1.28, -4.78, 4.26 * s],
        0.137,
      );
      beam(
        station,
        grey,
        [x, -5.98, 4.26 * s],
        [x - 1.28, -4.78, 4.26 * s],
        0.137,
      );
    }
  }
  for (let j = -1; j <= 1; j++)
    box(station, steel, 5.66, -3.83, 1.33 * j, 0.065, 1.06, 0.065);
  for (const y of [-3.79, -3.31])
    box(station, steel, 5.66, y, 0, 0.065, 0.065, 2.72);
  for (const s of sides) {
    const x = -4.42 + 4.19 * s;
    const foot = x - (style === "wedge" ? 1.76 : 0) * s;
    box(station, cement, foot, -10.11, 0, 1.67, 11.78, 1.71);
    box(station, grey, foot, -4.19, 0, 1.36, 0.14, 1.32);
    if (style === "flat") round(station, steel, x, -1.996, 0, 0.47, 4.45, 20);
    else beam(station, steel, [foot, -4.22, 0], [x, 0.224, 0], 1.025, 0.93);
    box(station, grey, x, 0.295, 0, 1.62, 0.325, 1.28);
    for (const j of sides) {
      beam(station, grey, [x, -0.65, 0], [x + j * 1.14, 0.37, 0], 0.231, 0.394);
      for (const k of detail ? sides : [])
        round(
          station,
          light,
          foot + 0.57 * j,
          -4.08,
          0.57 * k,
          0.073,
          0.102,
          6,
        );
    }
  }
  return station;
}

// Vintage lattice towers flare towards the concrete footing. Like the tube
// tower they end eight units below the cable before fitting to terrain.
const teal = paint(0x167d75);
const cream = paint(0xecd9a0);
export function lattice(detail) {
  const g = new Group();
  box(g, cement, 0, -7.75, 0, 1.84, 0.5, 1.84);
  box(g, teal, 0, -0.54, 0, 0.38, 0.31, 5.81);
  for (const s of sides) {
    beam(g, teal, [0, -1.78, 0.42 * s], [0, -0.59, 2.72 * s], 0.115);
    box(g, dark, 0, -0.31, 2.89 * s, 3.15, 0.18, 0.2);
    if (detail)
      for (let j = 0; j < 4; j++)
        bogie(group(g, 0, -0.265, 3 * s), s, (j - 1.5) * 0.82);
    else box(g, slate, 0, -0.28, 3 * s, 3.31, 0.46, 0.25);
  }
  const bays = detail ? 5 : 2;
  for (let i = 0; i < bays; i++) {
    const v = i / bays,
      w = (i + 1) / bays;
    const a = 0.76 - 0.43 * v,
      b = 0.76 - 0.43 * w,
      y = -7.5 + 7 * v,
      t = -7.5 + 7 * w;
    for (const s of sides)
      for (const j of sides) {
        beam(
          g,
          teal,
          [a * s, y, a * j],
          [b * s, t, b * j],
          detail ? 0.096 : 0.15,
        );
        beam(g, teal, [a * s, y, a * j], [-b * s, t, b * j], 0.065);
        beam(g, teal, [a * s, y, a * j], [b * s, t, -b * j], 0.065);
        if (detail) box(g, teal, 0, t, b * j, 2 * b, 0.079, 0.07);
      }
  }
  return g;
}

export function vintageStation(kind, detail, sign = "") {
  const g = new Group();
  if (kind === "unload") {
    box(g, light, 0, -3.67, 3.7, 4.8, 0.27, 3.7);
    box(g, white, 0, -3.52, 3.7, 4.8, 0.05, 3.7);
    for (const x of [-1.9, 1.9])
      for (const z of [2.3, 5.04]) box(g, grey, x, -9, z, 0.2, 10.8, 0.2);
    box(g, cream, 0, -2.09, 5.35, 1.97, 2.86, 1.77);
    box(g, pane, 0, -1.39, 5.35, 2, 1.01, 1.8);
    box(g, white, 0, -0.62, 5.35, 2.23, 0.16, 2.02);
    return g;
  }
  round(g, dark, 0, 0, 0, 2.975, 0.18, 24);
  round(g, teal, 0, 0.1, 0, 2.88, 0.13, 24);
  if (detail)
    for (let i = 0; i < 8; i++)
      box(g, steel, 0, -0.11, 0, 5.82, 0.08, 0.128).rotation.y =
        (i * Math.PI) / 8;
  if (kind === "vault") {
    // Open end faces -X toward the incoming cable.
    box(g, cream, 4.18, -4, 0, 0.18, 11, 8.14);
    box(g, cream, 0, 0.966, 0, 8.39, 1.062, 8.14);
    for (const x of [-4.18, 4.18]) {
      const peak = [x, 2.69, 0];
      strip(g, cream, [x, 1.49, -4.07], [x, 1.49, 4.07], peak, peak);
    }
    for (const s of sides) {
      box(g, cream, 0, -4, s * 4, 8.32, 11, 0.16);
      box(g, white, 0, 2.07, s * 2.11, 9.1, 0.22, 4.64).rotation.x = s * 0.28;
      box(g, white, 0, 1.47, s * 4.1, 8.45, 0.17, 0.15);
      box(g, white, 0, -3.62, s * 4.1, 8.45, 0.16, 0.15);
      if (detail) {
        for (const x of [-4.15, 4.15])
          box(g, white, x, -1.1, s * 4.1, 0.19, 5.22, 0.15);
        for (const x of [-2.99, -1.01, 1.01, 2.99]) {
          box(g, white, x, 0.17, 4.112 * s, 1.37, 1.19, 0.09);
          box(g, pane, x, 0.17, 4.17 * s, 1.17, 1, 0.052);
        }
      }
    }
    box(g, cream, -2.78, -4, 0, 2.8, 9.6, 1.63);
    box(g, pane, -4.22, -1.29, 0, 0.06, 1.12, 1.11);
    box(g, white, -4.27, -4, 0, 0.12, 3.82, 1.03);
    box(g, grey, 0, -3.76, 0, 8.42, 0.24, 8.08);
    box(g, cement, 0, -9, 0, 8, 10.24, 7.8);
    if (detail) {
      box(g, white, 4.28, -2.5, 0, 0.122, 3.65, 4.2);
      box(g, grey, 4.37, -2.5, 0, 0.12, 3.29, 3.88);
      for (let i = 0; i < 6; i++)
        box(g, light, 4.445, -0.93 - i * 0.57, 0, 0.06, 0.04, 3.86);
      const panel = group(g, 4.36, 0.52, 0);
      panel.rotation.y = Math.PI / 2;
      lettering(panel, sign, dark, 0.64, 0, 0, 0, 1, 3.1);
    }
  } else {
    // Open truss with a weighted return carriage behind the bullwheel.
    for (const s of sides) {
      box(g, teal, 1, 0.58, s * 1.42, 10, 0.18, 0.16);
      box(g, teal, 1, 2.15, s * 1.42, 10, 0.16, 0.16);
      for (let i = 0; i < 6; i++) {
        beam(
          g,
          teal,
          [-4 + 1.65 * i, 0.58, 1.42 * s],
          [-2.35 + 1.65 * i, 2.15, 1.42 * s],
          0.108,
        );
        box(g, teal, -4 + 1.65 * i, 1.34, 1.42 * s, 0.13, 1.67, 0.13);
      }
      beam(g, teal, [-4, 2.15, 1.42 * s], [-4, -14, 1.72 * s], 0.18);
      beam(g, teal, [5, 0.58, 1.42 * s], [5, -14, 1.42 * s], 0.18);
      box(g, teal, 6, -4.5, s * 1.42, 0.18, 19, 0.18);
    }
    for (const s of sides) {
      for (const x of [-4, 5]) {
        beam(g, teal, [x, 2.15, s * 1.42], [x, 0.58, -s * 1.42], 0.12);
        beam(g, teal, [x, 0.58, s * 1.42], [x + 1.2, -14, s * 1.62], 0.15);
      }
      beam(g, teal, [6, 4.98, s * 1.42], [6, 0.58, -s * 1.42], 0.13);
    }
    box(g, teal, 6, 4.98, 0, 0.24, 0.24, 3);
    for (const z of [-0.78, 0.78]) box(g, steel, 5.56, 1, z, 0.052, 7.8, 0.052);
    box(g, teal, 0, 0.57, 0, 0.56, 0.28, 3);
    box(g, grey, 0, 0.25, 0, 0.41, 0.62, 0.41);
    box(g, dark, 5.5, -3.29, 0, 1, 1.82, 2.59);
  }
  return g;
}

// Both pads use the carrier heading. A wide stripe marks the chair line.
export function landing(end) {
  const g = new Group(),
    sign = end === "base" ? 1 : -1;
  box(g, slate, sign * 2, -0.49, 0, 15, 0.94, 4.84);
  box(g, dark, sign * 2, -0.015, 0, 15, 0.03, 4.79);
  for (const s of sides) {
    box(g, amber, sign * 2, 0.002, s * 2.29, 15, 0.012, 0.056);
    box(g, light, sign * 2, -0.081, s * 2.43, 15, 0.09, 0.05);
  }
  box(g, white, sign * 2.5, 0.004, 0, 0.19, 0.012, 4.5);
  for (let j = -4; j <= 6; j++)
    box(g, grey, sign * j, 0.003, 0, 0.032, 0.008, 4.46);
  const hut = group(g, sign * 3, 0, -4.3);
  box(hut, grey, 0, -0.63, 0, 1.89, 1.26, 1.63);
  box(hut, slate, 0, 0.45, 0, 1.91, 0.9, 1.65);
  box(hut, pane, 0, 1.465, 0, 1.88, 1.15, 1.62);
  for (const s of sides)
    for (const k of sides)
      box(hut, steel, 0.916 * s, 1.46, 0.79 * k, 0.063, 1.2, 0.062);
  for (const s of sides) {
    box(hut, steel, 0, 1.46, 0.81 * s, 0.04, 1.2, 0.04);
    box(hut, steel, 0.94 * s, 1.46, 0, 0.04, 1.2, 0.04);
  }
  box(hut, amber, 0, 0.88, 0, 1.94, 0.066, 1.69);
  box(hut, dark, 0, 2.12, 0, 2.24, 0.18, 1.93);
  box(hut, white, 0, 2.24, 0, 2.16, 0.09, 1.86);
  box(hut, lamp, 0, 2.01, 0.87, 1.6, 0.06, 0.05);
  box(hut, blue, 0, 0.517, 0.841, 1.83, 0.56, 0.036);
  lettering(
    hut,
    end === "base" ? "LOAD" : "EXIT",
    white,
    0.27,
    0,
    0.52,
    0.87,
    1,
    1.62,
  );
  return g;
}
