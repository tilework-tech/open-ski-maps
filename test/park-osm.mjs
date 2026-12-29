import test from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../pipeline/lib/files.mjs";
import { buildLayers } from "../pipeline/lib/layers.mjs";
import { frameFor } from "../pipeline/lib/frame.mjs";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { parkResort } from "./fixtures/resort.mjs";

const config = {
  center: [44, -72],
  bbox: [-72.01, 43.99, -71.99, 44.01],
  name: "Test Mountain",
};
const frame = frameFor(config, 2000);
function way(
  id,
  tags,
  points = [
    [0, 0],
    [0, 200],
  ],
) {
  return {
    id,
    type: "way",
    tags: { "piste:type": "downhill", ...tags },
    geometry: points.map(([x, z]) => {
      const [lat, lon] = frame.locate(x, z);
      return { lat, lon };
    }),
  };
}
const trails = (...elements) =>
  buildLayers({
    config,
    frame,
    elements,
    elevation: (x, z) => 800 - z / 4,
    slopeAt: () => 14,
  }).trails.features;

test("snow parks retain lines and unnamed outlines without admitting retired parks", () => {
  const park = { "piste:type": "snow_park" };
  const outline = [
    [-80, -10],
    [80, -10],
    [80, 250],
    [-80, 250],
    [-80, -10],
  ];
  const runs = trails(
    way(1, { ...park, name: "Freeway Terrain Park & Pipe" }),
    way(2, { ...park, area: "yes" }, outline),
    way(3, { ...park, disused: "yes" }),
  );
  assert.deepEqual(
    runs.map((t) => t.id),
    ["1", "2"],
  );
  assert.ok(runs.every((t) => t.park && !t.halfpipe));
  assert.ok(runs[1].area);
  assert.deepEqual(runs[1].path, outline);
});

test("only dedicated pipes get a trough and they stay separate from adjacent pistes", () => {
  const runs = trails(
    way(1, { "piste:grooming": "halfpipe" }),
    way(2, { "piste:name": "Main Park Half Pipe" }),
    way(3, { name: "Superpipe" }),
    way(4, { "piste:type": "downhill;snow_park", name: "Pipe Dream" }),
    way(5, { name: "Pipe Dream" }, [
      [0, 200],
      [0, 400],
    ]),
    way(6, { "piste:type": "snow_park", man_made: "piste:halfpipe" }),
  );
  assert.deepEqual(
    runs.filter((t) => t.park).map((t) => t.id),
    ["1", "2", "3", "4", "6"],
  );
  assert.deepEqual(
    runs.filter((t) => t.halfpipe).map((t) => t.id),
    ["1", "2", "3", "6"],
  );
  assert.equal(runs.find((t) => t.id === "4").path.at(-1)[1], 200);
});

test("validation requires a mapped halfpipe to belong to a park", () => {
  const raw = parkResort();
  const trail = raw.trails.features[2];
  assert.deepEqual(validatePack(raw), []);
  delete trail.park;
  assert.match(validatePack(raw).join(), /halfpipe.*park/i);
});

test("an explicit terrain park description counts, a reference to a nearby park does not", () => {
  const runs = trails(
    way(1, { name: "Three", description: "Terrain Park" }),
    way(2, { name: "Three Access", description: "Access to Terrain Park" }),
    way(3, { name: "Terrain Park & Halfpipe", "piste:type": "snow_park" }),
  );
  assert.deepEqual(
    runs.filter((t) => t.park).map((t) => t.id),
    ["1", "3"],
  );
  assert.ok(runs.every((t) => !t.halfpipe));
});

test("pilot parks use existing piste geometry and do not turn a combined park into a pipe", () => {
  const trail = (slug, id) =>
    readJson(
      new URL("../mountains/" + slug + "/pack/trails.json", import.meta.url),
    ).features.find((t) => t.id === id);
  assert.ok(trail("mammoth-mountain", "87096650").halfpipe);
  assert.ok(trail("mammoth-mountain", "87096654").park);
  assert.ok(trail("killington", "203956143").park);
  assert.ok(trail("mount-snow", "263977239").park);
  assert.ok(trail("vail", "191547027").park);
  assert.ok(trail("park-city", "770890707").park);
  assert.ok(trail("loon", "143801546").park);
  const freeway = trail("breckenridge", "127129007");
  assert.ok(freeway?.park && !freeway.halfpipe && freeway.length_m > 0);
});

test("a park boundary made of several OSM ways stays one closed area", () => {
  const boundary = {
    type: "relation",
    id: 42,
    tags: {
      type: "multipolygon",
      "piste:type": "snow_park",
      name: "Freestyle",
    },
    members: [
      way(1, {}, [
        [0, 0],
        [100, 0],
        [100, 100],
      ]),
      way(2, {}, [
        [100, 100],
        [0, 100],
        [0, 0],
      ]),
    ].map(({ id, geometry }) => ({
      type: "way",
      ref: id,
      role: "outer",
      geometry,
    })),
  };
  const runs = trails(boundary, way(3, { name: "Freestyle" }));
  const parks = runs.filter((t) => t.park);
  assert.equal(parks.length, 1);
  assert.ok(parks[0].area);
  assert.equal(parks[0].path.length, 5);
  assert.deepEqual(parks[0].path[0], parks[0].path.at(-1));
});
