// A pack stores the natural forest under a glade, and the renderer thins it once.
// A pack that was thinned before it was stored loses the difference between a
// glade in dense woods and one in patchy woods.
import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { paintCover } from "../engine/cover.js";
import { contains } from "../engine/geometry.js";
import { prepare } from "../engine/prepare.js";
import { readPack } from "../pipeline/lib/files.mjs";
import { folder, load } from "./packs.mjs";

function shades(slug) {
  const pack = load(slug),
    canvas = createCanvas(1, 1);
  paintCover(pack, canvas);
  const n = canvas.width,
    { data } = canvas.getContext("2d").getImageData(0, 0, n, n),
    at = ([x, z]) => {
      const cell = (v) => Math.floor(((v + pack.radius) / pack.radius / 2) * n);
      return data[4 * (cell(z) * n + cell(x))];
    };
  return { pack, at };
}
for (const slug of [
  "ragged-mountain",
  "belleayre",
  "bromley",
  "stowe",
  "titus-mountain",
  "canaan-valley",
  "camden-snow-bowl",
])
  test(slug + " glades are thinned once", () => {
    const { pack, at } = shades(slug);
    const found = [];
    for (const { path } of pack.trails.filter((t) => t.area && t.glade)) {
      const xs = path.map((p) => p[0]),
        zs = path.map((p) => p[1]);
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 9)
        for (let z = Math.min(...zs); z < Math.max(...zs); z += 9)
          if (contains([x, z], path)) found.push(at([x, z]));
    }
    const share = (test) => found.filter(test).length / found.length;
    assert.ok(
      share((v) => v > 75 && v < 125) > 0.45,
      "thinned once from dense woods",
    );
    assert.ok(share((v) => v > 170) < 0.05, "no dense woods left");
  });

test("a glade keeps about half of its trees, between a cut run and the deep woods", () => {
  const raw = readPack(folder("killington")),
    pack = load("killington"),
    { places } = prepare(raw, { mask: "plain" }, createCanvas).land.forest;
  const trees = [];
  for (let i = 0; i < places.length; i += 4)
    if (places[i + 3]) trees.push([places[i], places[i + 2]]);
  const apart = ([x, z], [a, b], [c, d]) => {
    const [u, v] = [c - a, d - b],
      t = Math.max(
        0,
        Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1)),
      );
    return Math.hypot(x - a - u * t, z - b - v * t);
  };
  const near = (p, path, reach) =>
    path.some((q, i) => i && apart(p, path[i - 1], q) < reach);
  const cleared = [...pack.trails.filter((t) => !t.glade), ...pack.lifts];
  /** Trees per hectare within reach of a line, away from cleared ground. */
  function density(path, reach, from = 0) {
    const xs = path.map((p) => p[0]),
      zs = path.map((p) => p[1]),
      inside = (p) => near(p, path, reach) && !(from && near(p, path, from)),
      wild = (p) => !cleared.some((f) => near(p, f.path, 60));
    let area = 0;
    for (let x = Math.min(...xs) - reach; x < Math.max(...xs) + reach; x += 10)
      for (
        let z = Math.min(...zs) - reach;
        z < Math.max(...zs) + reach;
        z += 10
      )
        if (inside([x, z]) && wild([x, z])) area += 0.01;
    return [trees.filter((p) => inside(p) && wild(p)).length, area];
  }
  const names = ["Julio", "Juanita", "Anarchy", "Growler"],
    sum = (list) => list.reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]),
    share = (list) => {
      const [n, area] = sum(list);
      assert.ok(area > 3, "enough ground to judge");
      return n / area;
    };
  const glades = pack.trails.filter((t) => t.glade && names.includes(t.name));
  assert.ok(glades.length >= names.length);
  const thinned = share(glades.map((t) => density(t.path, 28))),
    woods = share(glades.map((t) => density(t.path, 130, 70)));
  assert.ok(thinned > 0.4 * woods, `${thinned} of ${woods} trees`);
  assert.ok(thinned < 0.72 * woods, `${thinned} of ${woods} trees`);
});
