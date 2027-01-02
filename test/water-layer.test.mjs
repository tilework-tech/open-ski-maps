import test from "node:test";
import assert from "node:assert/strict";
import { frameFor } from "../pipeline/lib/frame.mjs";
import { waterLayer } from "../pipeline/lib/water.mjs";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { resort, wetland } from "./fixtures/resort.mjs";

const frame = frameFor({ center: [44, -72] }, 2000),
  places = (points) =>
    points.map(([x, z]) => {
      const [lat, lon] = frame.locate(x, z);
      return { lat, lon };
    });
const way = (tags, points) => ({
  type: "way",
  id: 1,
  tags,
  geometry: places(points),
});
const line = [
    [20, -500],
    [20, 500],
  ],
  square = [
    [0, 0],
    [100, 0],
    [100, 300],
    [0, 300],
    [0, 0],
  ];
const layer = (elements, streams = []) =>
  waterLayer({ elements, streams, frame });
const only = (tags, points = line) => {
  const [feature, ...rest] = layer([way(tags, points)]);
  assert.deepEqual(rest, []);
  return feature;
};
const usgs = (points, name) => ({
  name,
  coordinates: places(points).map(({ lat, lon }) => [lon, lat]),
});
const length = ({ path }) =>
  path
    .slice(1)
    .reduce(
      (sum, [x, z], i) => sum + Math.hypot(x - path[i][0], z - path[i][1]),
      0,
    );

test("a waterway keeps its class and its surveyed width", () => {
  for (const kind of ["river", "stream", "canal", "ditch"])
    assert.deepEqual(only({ waterway: kind, name: "Cold Water" }), {
      name: "Cold Water",
      kind,
      path: line,
    });
  for (const [tag, meters] of [
    ["4", 4],
    ["2.5 m", 2.5],
    ["12'", 3.7],
    ["6'6\"", 2],
    ["0.02 km", 20],
    ["10 ft", 3],
  ])
    assert.equal(only({ waterway: "river", width: tag }).width_m, meters, tag);
  assert.equal(only({ waterway: "stream", est_width: "3" }).width_m, 3);
  assert.equal(
    only({ waterway: "stream", width: "5", est_width: "3" }).width_m,
    5,
  );
  for (const tag of ["narrow", "0", "-4", "2-5", "90000", "0.04"])
    assert.equal(only({ waterway: "river", width: tag }).width_m, undefined);
});

test("water that is seasonal or under the ground says so", () => {
  const dry = (tags) => only({ waterway: "stream", ...tags }).intermittent,
    buried = (tags) => only({ waterway: "stream", ...tags }).underground;
  assert.equal(dry({ intermittent: "yes" }), true);
  assert.equal(dry({ seasonal: "yes" }), true);
  assert.equal(dry({ seasonal: "summer" }), true);
  assert.equal(dry({ seasonal: "winter" }), undefined);
  assert.equal(dry({ intermittent: "no", seasonal: "no" }), undefined);
  assert.equal(buried({ tunnel: "culvert", layer: "-1" }), true);
  assert.equal(buried({ tunnel: "yes" }), true);
  assert.equal(buried({ covered: "yes" }), true);
  assert.equal(buried({ location: "underground" }), true);
  assert.equal(buried({ tunnel: "no" }), undefined);
  // A level alone does not say that the water is out of sight.
  assert.equal(buried({ layer: "-1" }), undefined);
});

test("areas keep what they are, and a river's own outline is one of them", () => {
  const kind = (tags) => {
    const { lake, kind } = only(tags, square);
    assert.equal(lake, true);
    return kind;
  };
  assert.equal(kind({ natural: "water" }), undefined);
  assert.equal(kind({ natural: "water", water: "lake" }), "lake");
  assert.equal(kind({ natural: "water", water: "pond" }), "pond");
  assert.equal(kind({ natural: "water", water: "reservoir" }), "reservoir");
  assert.equal(kind({ natural: "water", water: "wastewater" }), undefined);
  for (const tags of [
    { natural: "water", water: "river" },
    { natural: "water", water: "canal" },
    { waterway: "riverbank" },
  ])
    assert.equal(kind(tags), "river");
  const relation = {
    type: "relation",
    id: 2,
    tags: { waterway: "riverbank" },
    members: [
      { type: "way", role: "outer", geometry: places(square) },
      // An island is no water of its own.
      {
        type: "way",
        role: "inner",
        geometry: places(square.map(([x, z]) => [40 + x / 10, 90 + z / 10])),
      },
    ],
  };
  const [river, ...rest] = layer([relation]);
  assert.deepEqual(rest, []);
  assert.deepEqual([river.kind, river.lake], ["river", true]);
  assert.equal(river.path.length, square.length);
  // Some fountains are single points.
  const fountain = { type: "node", id: 3, tags: { natural: "water" } };
  assert.deepEqual(layer([fountain]), []);
  // Nobody can fill a bank that is only drawn on one side.
  assert.deepEqual(layer([way({ waterway: "riverbank" }, line)]), []);
});

test("water that reaches off the map is cut at its edge", () => {
  const bank = [
      [1900, 0],
      [2300, 0],
      [2300, 60],
      [1900, 60],
      [1900, 0],
    ],
    { path } = only({ waterway: "riverbank" }, bank);
  assert.deepEqual(path[0], path.at(-1));
  assert.equal(Math.max(...path.map(([x]) => x)), 2000);
  assert.equal(Math.min(...path.map(([x]) => x)), 1900);
  const away = bank.map(([x, z]) => [x + 800, z]);
  assert.deepEqual(layer([way({ waterway: "riverbank" }, away)]), []);
});

test("a second survey adds only the water that the first one lacks", () => {
  const creek = way({ waterway: "stream", name: "First" }, line);
  const copy = usgs(
    line.map(([x, z]) => [x + 9, z]),
    "Copy",
  );
  assert.deepEqual(
    layer([creek], [copy]).map((f) => f.name),
    ["First"],
  );
  // Another creek in the next gully is no copy.
  const next = usgs(line.map(([x, z]) => [x + 40, z]));
  assert.ok(Math.abs(length(layer([creek], [next])[1]) - 1000) < 2);
  const longer = usgs([
      [400, -900],
      [9, -490],
      [9, 480],
    ]),
    [, added, ...rest] = layer([creek], [longer]);
  assert.deepEqual(rest, []);
  assert.equal(added.kind, "stream");
  assert.ok(Math.abs(length(added) - 566) < 30, "only its own part is left");
  const [x, z] = added.path.at(-1);
  assert.ok(
    Math.abs(x - 20) <= 1 && z < -400,
    "and it still flows into the creek",
  );
  // One that leaves the first and comes back is joined at both ends.
  const loop = usgs([
      [20, -300],
      [200, -200],
      [200, 200],
      [20, 300],
    ]),
    [, around, ...others] = layer([creek], [loop]);
  assert.deepEqual(others, []);
  for (const [x] of [around.path[0], around.path.at(-1)])
    assert.ok(Math.abs(x - 20) <= 1, "it meets the creek at " + x);
  // Where two surveys only part for a moment, nothing is added.
  const nudge = usgs([
    [20, -500],
    [20, -30],
    [50, 0],
    [20, 30],
    [20, 500],
  ]);
  assert.equal(layer([creek], [nudge]).length, 1);
  assert.equal(layer([], [usgs(line, "River Creek")])[0].kind, "stream");
  assert.equal(layer([], [usgs(line, "Blue River")])[0].kind, "river");
  assert.equal(layer([], [usgs(line, "Mill Creek")])[0].kind, "stream");
});

test("a pack may leave out every fact about its water, but not mix them up", () => {
  const problems = (feature) => {
    const raw = resort();
    raw.streams.features = [feature];
    return validatePack(raw).join();
  };
  assert.equal(problems({ path: line }), "");
  assert.equal(
    problems({
      path: line,
      kind: "stream",
      width_m: 2.5,
      intermittent: true,
      underground: true,
    }),
    "",
  );
  assert.equal(problems({ path: square, lake: true, kind: "river" }), "");
  assert.match(problems({ path: line, kind: "puddle" }), /kind/);
  assert.match(problems({ path: line, kind: "stream", width_m: 0 }), /width_m/);
  assert.deepEqual(validatePack(wetland()), []);
  assert.match(problems({ path: line, kind: "pond" }), /not an area/);
  assert.match(
    problems({ path: square, lake: true, kind: "lake", underground: true }),
    /area/,
  );
  assert.match(
    problems({ path: square, lake: true, kind: "lake", width_m: 4 }),
    /area/,
  );
});
