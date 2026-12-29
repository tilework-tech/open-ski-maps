import test from "node:test";
import assert from "node:assert/strict";
import { createPack } from "../engine/pack.js";
import { whereabouts } from "../engine/whereabouts.js";
import { resort } from "./fixtures/resort.mjs";

const near = (x, z, change) =>
  whereabouts(createPack({ ...resort(), ...change }), x, z);

test("someone beside a run or lift is near it, by its name and distance", () => {
  // Valley Cabin runs due west along z = 0.
  assert.deepEqual(near(500, 40), { name: "Valley Cabin", away: 40 });
  assert.equal(near(600, -110).name, "Middle");
});
test("the nearest named line wins, not the nearest corner of one", () => {
  // Woods has corners 700 m apart. This is halfway between two of them.
  assert.equal(near(-1050, 60).name, "Woods");
});
test("a run without a name is passed over for a named place", () => {
  assert.equal(near(-700, -690).name, "Ridge Cabin");
});
test("inside a mapped area there is no distance to tell", () => {
  const data = resort();
  data.trails.features.push({
    id: "bowl",
    name: "Bowl",
    difficulty: "advanced",
    area: true,
    path: [
      [1000, -1500],
      [1600, -1500],
      [1600, -900],
      [1000, -900],
    ],
  });
  const pack = createPack(data);
  assert.deepEqual(whereabouts(pack, 1300, -1200), { name: "Bowl", away: 0 });
});
test("far from everything on the map, nothing is claimed", () => {
  assert.equal(near(1900, -1900), null);
});
test("nobody is placed on a lift that is gone", () => {
  const data = resort();
  for (const lift of data.lifts.features)
    if (lift.name === "Valley Cabin") lift.retired = true;
  assert.equal(whereabouts(createPack(data), 1000, 5).name, "Middle");
});
