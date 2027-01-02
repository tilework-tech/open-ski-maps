import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { structures } from "../engine/structures.js";

function chalet(lodge = true, height = () => 0) {
  const scene = new T.Scene();
  const path = [
    [-20, -10],
    [-19, 10],
    [19, 10],
    [20, -10],
  ];
  structures(scene, {
    roads: [],
    places: [],
    lodges: lodge ? [{ x: 0, z: 0 }] : [],
    buildings: [{ path, height_m: 18 }],
    height,
  })({ layers: { places: true }, style: 1 });
  scene.updateMatrixWorld();
  return scene;
}

function roof(scene, x, z) {
  const ray = new T.Raycaster(new T.Vector3(x, 60, z), new T.Vector3(0, -1, 0));
  return ray.intersectObjects(scene.children)[0]?.point.y;
}

for (const lodge of [true, false]) {
  const name = lodge ? "lodge" : "large village building";
  test(name + " has a pitched, projecting entrance below a cross gable", () => {
    const scene = chalet(lodge);
    // The longest side in the ring faces south (-Z).
    const porch = roof(scene, 0, -14);
    assert.ok(porch > 4 && porch < 18, "covered deck");
    for (const side of [-1, 1]) {
      assert.ok(porch > roof(scene, side * 3, -14) + 0.9, "sloping awning");
      assert.ok(
        roof(scene, 0, -11) > roof(scene, side * 8, -11) + 2,
        "cross gable",
      );
    }
  });
}

test("opaque walls, snow and projecting woodwork cast and receive shadows", () => {
  const scene = chalet();
  let found = 0;
  scene.traverseVisible((o) => {
    if (o.isMesh && o.material.isMeshLambertMaterial) {
      found++;
      assert.ok(o.castShadow && o.receiveShadow);
    }
  });
  assert.ok(found > 0);
});

test("a deck remains supported when the ground drops away beyond the wall", () => {
  const scene = chalet(true, (_, z) => Math.min(0, (z + 10) * 2));
  for (const side of [-1, 1]) {
    const ray = new T.Raycaster(
      new T.Vector3(0, -10.5, -15.38),
      new T.Vector3(side, 0, 0),
    );
    assert.ok(
      ray.intersectObjects(scene.children).some((hit) => hit.distance < 10),
    );
  }
});

test("the downhill side of the entrance stairs meets a cross slope", () => {
  const scene = chalet(true, (x) => 0.45 * x);
  const ray = new T.Raycaster(
    new T.Vector3(-5, -1, -16.14),
    new T.Vector3(1, 0, 0),
  );
  assert.ok(
    ray.intersectObjects(scene.children).some((hit) => hit.distance < 2),
  );
});
