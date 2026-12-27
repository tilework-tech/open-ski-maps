// A pack stores the natural forest under a glade, and the renderer thins it once.
// A pack that was thinned before it was stored loses the difference between a
// glade in dense woods and one in patchy woods.
import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { paintCover } from "../engine/cover.js";
import { contains } from "../engine/geometry.js";
import { load } from "./packs.mjs";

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
