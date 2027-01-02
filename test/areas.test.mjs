// Runs that OpenStreetMap maps only as an outline: a glade or a beginner area
// without a centerline. The map must never pretend the outline is a descent.
import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { paintCover, paintLit } from "../engine/cover.js";
import { createPack } from "../engine/pack.js";
import { mapLine } from "../engine/lines.js";
import { patch } from "../engine/linework.js";
import { drawRoutes } from "../engine/routes.js";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { resort } from "./fixtures/resort.mjs";

const box = [
  [-1000, -1600],
  [-400, -1600],
  [-400, -1200],
  [-1000, -1200],
  [-1000, -1600],
];
const inside = [-700, -1400];
const zone = (extra = {}) => ({
  id: "zone",
  name: "Mapped Woods",
  difficulty: "advanced",
  path: box,
  area: true,
  ...extra,
});
function withRun(run) {
  const raw = resort();
  raw.trails.features.push(run);
  return raw;
}
function ground(paint, run) {
  const canvas = createCanvas(1, 1);
  paint(createPack(withRun(run)), canvas);
  return shade(canvas);
}
/** Red of the texel at `inside`. */
function shade(canvas) {
  const { width } = canvas,
    at = (v) => Math.floor(((v + 2000) / 4000) * width);
  const [red] = canvas
    .getContext("2d")
    .getImageData(at(inside[0]), at(inside[1]), 1, 1).data;
  return red;
}

test("a glade area thins the trees inside it, and an open area keeps them", () => {
  const forest = ground(paintCover, zone({ path: [box[0], box[1]] }));
  const glade = ground(paintCover, zone({ glade: true }));
  const open = ground(paintCover, zone());
  assert.ok(forest > 200, "dense outside any area");
  assert.ok(glade > 30 && glade < 125, "spaced trees: " + glade);
  assert.ok(open > 200, "measured trees stay: " + open);
});
test("glades that overlap thin the trees once", () => {
  const raw = withRun(zone({ glade: true }));
  for (const id of ["again", "third"])
    raw.trails.features.push({ ...zone({ glade: true }), id });
  const canvas = createCanvas(1, 1);
  paintCover(createPack(raw), canvas);
  assert.equal(shade(canvas), ground(paintCover, zone({ glade: true })));
});
test("a narrow glade line leaves the woods beside it alone", () => {
  // Both runs pass 25 m from the point that `ground` reads.
  const beside = [
    [-1000, -1375],
    [-400, -1375],
  ];
  const line = (extra) =>
    ground(paintCover, {
      ...zone({ glade: true, path: beside, area: undefined }),
      ...extra,
    });
  assert.ok(line({}) < 125, "the usual glade reaches 34 m to each side");
  assert.ok(line({ width_m: 20 }) > 200, "a 20 m strip does not");
});
test("a lit area glows all the way across at night", () => {
  assert.equal(ground(paintLit, zone({ lit: true })), 255);
  assert.equal(ground(paintLit, zone()), 0);
});
test("a lit run lights the ground only on days it is open", () => {
  const lights = (previous) => {
    const raw = withRun(zone({ lit: true }));
    raw.operations.previous.closedTrails.push("zone");
    const canvas = createCanvas(1, 1);
    paintLit(createPack(raw), canvas, previous);
    const at = (v) => Math.floor(((v + 2000) / 4000) * canvas.width);
    return canvas
      .getContext("2d")
      .getImageData(at(inside[0]), at(inside[1]), 1, 1).data[0];
  };
  assert.equal(lights(false), 255);
  assert.equal(lights(true), 0);
});
test("an area is shaded in its grade color, and a closed one only when asked for", () => {
  const run = zone(),
    corners = [
      [10, 10],
      [90, 10],
      [90, 90],
      [10, 90],
      [10, 10],
    ],
    square = mapLine(corners.map(([x, y]) => [x, 0, y]));
  square.screen.set(corners.flat());
  function middle(change = {}, { shut = false, closed = false } = {}) {
    const raw = withRun({ ...run, difficulty: "intermediate", ...change });
    raw.operations.today.closedTrails = shut ? ["zone"] : [];
    const pack = createPack(raw),
      ctx = createCanvas(100, 100).getContext("2d");
    drawRoutes(ctx, new Map([[pack.find("zone"), square]]), null, {
      ops: pack.ops,
      layers: { trails: true, closed },
    });
    return [...ctx.getImageData(50, 50, 1, 1).data];
  }
  const [r, g, b, alpha] = middle();
  assert.ok(alpha > 20 && alpha < 160, "the ground stays visible");
  assert.ok(b > r + 60 && b > g, "blue for intermediate");
  assert.equal(middle({ area: undefined })[3], 0, "a loop is no area");
  assert.equal(middle({}, { shut: true })[3], 0);
  const faded = middle({}, { shut: true, closed: true })[3];
  assert.ok(faded > 0 && faded < alpha);
});
test("an area must be a closed outline without a length, drop or pitch", () => {
  assert.deepEqual(validatePack(withRun(zone())), []);
  assert.match(
    validatePack(withRun(zone({ path: box.slice(0, -1) }))).join(),
    /zone.*outline/,
  );
  const { drop_m, maxSlope_deg, length_m } = {
    length_m: 900,
    drop_m: 100,
    maxSlope_deg: 30,
  };
  for (const extra of [
    { drop_m },
    { maxSlope_deg },
    { length_m, drop_m, maxSlope_deg },
  ])
    assert.match(
      validatePack(withRun(zone(extra))).join(),
      /zone.*length, drop or pitch/,
    );
});

test("the shade of an area covers its inside exactly once, and lies on the ground", () => {
  // An outline with a bay, so that some squares hold two separate pieces.
  const outline = [
      [-95, -90],
      [110, -70],
      [90, 15],
      [-20, -8],
      [75, 42],
      [60, 118],
      [-105, 77],
      [-95, -90],
    ],
    // Straight within each half of a square of 20 m, as the drawn ground is.
    ground = (x, z) => 3 * Math.abs(x) + 2 * z,
    { position, index } = patch(outline, ground, 20, -200);
  const corner = (i) => position.slice(i * 3, i * 3 + 3),
    crossings = ([x, z]) =>
      outline.slice(1).reduce((n, [a, b], k) => {
        const [c, d] = outline[k];
        return b > z !== d > z && x < a + ((c - a) * (z - b)) / (d - b)
          ? n + 1
          : n;
      }, 0) % 2;
  const covers = ([x, z]) => {
    let n = 0;
    for (let i = 0; i < index.length; i += 3) {
      const at = index.slice(i, i + 3).map(corner),
        side = at.map(([a, , b], k) => {
          const [c, , d] = at[(k + 1) % 3];
          return (c - a) * (z - b) - (d - b) * (x - a);
        });
      if (side.every((v) => v > 0) || side.every((v) => v < 0)) n++;
    }
    return n;
  };
  for (let x = -118.3; x < 120; x += 7.1)
    for (let z = -98.7; z < 125; z += 6.3)
      assert.equal(covers([x, z]), crossings([x, z]), `${x}, ${z}`);
  for (let i = 0; i < position.length / 3; i++) {
    const [x, y, z] = corner(i);
    assert.ok(Math.abs(y - ground(x, z)) < 1e-6);
  }
});

test("the shade of an area bends where the ground does", () => {
  // A ridge that runs aslant, 40 m high and no wider than a square.
  const ground = (x, z) => Math.max(0, 40 - 4 * Math.abs(x - z - 10)),
    ring = [
      [-100, -100],
      [100, -100],
      [100, 100],
      [-100, 100],
      [-100, -100],
    ],
    { position, index } = patch(ring, ground, 20, -200);
  let area = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = index
      .slice(i, i + 3)
      .map((k) => position.slice(3 * k, 3 * k + 3));
    area += ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) / 2;
    const [x, y, z] = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
    assert.ok(Math.abs(y - ground(x, z)) < 14, `${y} m at ${[x, z]}`);
  }
  assert.ok(Math.abs(area - 200 ** 2) < 1, area + " square meters");
});
