import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { snowcats } from "../engine/snowcats.js";

// Measure the silhouette in vehicle metres, before the map enlarges it.
const scene = new T.Scene();
const fleet = snowcats(scene, () => 0);
fleet.update(
  [
    {
      path: [
        [0, 0],
        [200, 0],
      ],
    },
  ],
  true,
);
fleet.tick(0);
const parts = [];
scene.traverseVisible((o) => {
  if (o.isMesh && !o.material.transparent)
    parts.push(new T.Mesh(o.geometry, o.material));
});
function hit(origin, dir) {
  const ray = new T.Raycaster(new T.Vector3(...origin), new T.Vector3(...dir));
  const [surface] = ray.intersectObjects(parts);
  assert.ok(surface, "no surface from " + origin);
  return surface;
}
const nose = (y, z) => hit([7, y, z], [-1, 0, 0]).point.x;
test("the moldboard cups snow between its cutting edge and top lip", () => {
  const waist = nose(0.79, 0.24);
  assert.ok(nose(0.12, 0.24) > waist + 0.24);
  assert.ok(nose(1.42, 0.24) > waist + 0.1);
  for (const side of [-1, 1]) assert.ok(nose(0.79, side * 3.28) > waist + 0.28);
});
test("each track has a flat contact patch and climbs over both end wheels", () => {
  for (const z of [-1.7, 1.7]) {
    const bottom = (x) => hit([x, -1, z], [0, 1, 0]).point.y;
    for (const x of [-1, 0, 1]) assert.ok(Math.abs(bottom(x)) < 0.14);
    for (const x of [-2.42, 2.42]) assert.ok(bottom(x) > 0.15);
  }
});
test("the windscreen slopes back into a projecting light brow", () => {
  const upper = nose(3.1, 0.5);
  assert.ok(nose(2.22, 0.5) > upper + 0.32);
  assert.ok(nose(3.41, 0.5) > upper + 0.15);
});
test("the finishing mat descends to the snow across the tiller width", () => {
  for (const z of [-2.3, 0, 2.3]) {
    const height = (x) => hit([x, 4, z], [0, -1, 0]).point.y;
    assert.ok(height(-4.6) > height(-5.1) + 0.13);
    assert.ok(height(-5.1) >= -0.05 && height(-5.1) < 0.17);
  }
});
test("the twin lamps and mast line up with the pools of light", () => {
  function lens(y, z) {
    const { point, face, object, barycoord } = hit([7, y, z], [-1, 0, 0]);
    const color = T.Triangle.getInterpolatedAttribute(
      object.geometry.attributes.color,
      face.a,
      face.b,
      face.c,
      barycoord,
      new T.Vector4(),
    );
    return { point, color };
  }
  for (const z of [-1.11, -0.89, 0.89, 1.11]) {
    const { point, color } = lens(1.95, z);
    assert.ok(Math.abs(point.x - 2.5) < 0.05);
    assert.ok(color.x > 0.97 && color.y > 0.8);
  }
  const lensRadius = nose(3.95, 0);
  assert.ok(lensRadius > 0.15 && lensRadius < 0.23);
  const top = hit([0, 6, 0], [0, -1, 0]).point.y;
  assert.ok(top > 4 && top < 4.25);
});
