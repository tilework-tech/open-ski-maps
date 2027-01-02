import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { crossings } from "../engine/bridges.js";
import { BED, PIECE, piecesOf, shapeWater } from "../engine/channels.js";
import { contains } from "../engine/geometry.js";
import { drawnGround } from "../engine/lines.js";
import { roads } from "../engine/roads.js";
import { placeStreetlights } from "../engine/streetlights.js";
import { structures } from "../engine/structures.js";
import { invented, load } from "./packs.mjs";

const DAY = 1,
  NIGHT = 3;

/** The roads of a pack, and with `houses` what stands beside them. */
function street(pack, houses = false) {
  const scene = new T.Scene(),
    spans = crossings(pack, shapeWater(pack)),
    sun = {
      shadow: { map: { depthTexture: null }, matrix: new T.Matrix4() },
      position: new T.Vector3(0, 1, 0),
      intensity: 3,
    },
    parts = [
      roads(scene, pack, { spans, points: [] }, sun, undefined, {
        getDistance: () => 300,
      }).update,
    ];
  if (houses) parts.push(structures(scene, pack));
  const shown = (style) => {
    for (const update of parts)
      update({ style, sky: {}, layers: { places: true } });
    scene.updateMatrixWorld();
    const list = [];
    scene.traverseVisible((o) => {
      if (o.isInstancedMesh && o.count) list.push(o);
    });
    return list;
  };
  const day = shown(DAY),
    night = shown(NIGHT);
  return { spans, day, lights: night.filter((o) => !day.includes(o)), night };
}

/** Where each instance of a mesh is, and the corners of its model there. */
function* instances(mesh) {
  const own = new T.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, own);
    yield { i, matrix: own.clone().premultiply(mesh.matrixWorld) };
  }
}
function corners(mesh, matrix) {
  const { position } = mesh.geometry.attributes;
  return Array.from({ length: position.count }, (_, k) =>
    new T.Vector3().fromBufferAttribute(position, k).applyMatrix4(matrix),
  );
}
const middle = (points) =>
  points
    .reduce((sum, p) => sum.add(p), new T.Vector3())
    .divideScalar(points.length);

/** Every light that only shines at night, with the post that it hangs on. */
function lamps({ day, lights }) {
  const found = [];
  for (const mesh of lights)
    for (const { matrix } of instances(mesh)) {
      const bulb = middle(corners(mesh, matrix)),
        ray = new T.Raycaster(bulb, new T.Vector3(0, 1, 0), 0, 2),
        [hood] = ray.intersectObjects(day, false);
      let foot;
      if (hood) {
        const own = new T.Matrix4();
        hood.object.getMatrixAt(hood.instanceId, own);
        own.premultiply(hood.object.matrixWorld);
        const points = corners(hood.object, own),
          low = Math.min(...points.map((p) => p.y));
        foot = middle(points.filter((p) => p.y < low + 0.1));
      }
      found.push({ bulb, hood, foot });
    }
  return found;
}
/** Meters from a place to a line on the map. */
function away({ x, z }, path) {
  let least = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = path[i - 1],
      dx = path[i][0] - a,
      dz = path[i][1] - b,
      t = T.MathUtils.clamp(
        ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1),
        0,
        1,
      );
    least = Math.min(least, Math.hypot(a + t * dx - x, b + t * dz - z));
  }
  return least;
}

const long = [
    [-600, 300],
    [-100, 420],
    [700, 380],
  ],
  plain = { ...invented, roads: [{ path: long }], water: [], buildings: [] };

test("every streetlight hangs under the hood of a post that stands in the ground beside the road", () => {
  const ground = drawnGround(plain),
    found = lamps(street(plain, true));
  assert.ok(found.length > 15, found.length + " lights");
  for (const { bulb, hood, foot } of found) {
    assert.ok(hood, "a hood over the light at " + bulb.toArray());
    const level = ground(foot.x, foot.z),
      pole = away(foot, long),
      lamp = away(bulb, long);
    assert.ok(level - foot.y > 1.2, "the foot is in the ground");
    assert.ok(
      bulb.y - level > 3.5 && bulb.y - level < 6,
      "over people's heads",
    );
    assert.ok(pole > 4.3 && pole < 4.9, pole + " m beside the road");
    assert.ok(lamp < pole - 0.6 && lamp > 2.5, "the lamp leans to the road");
  }
});

test("posts stand by day too, and their lights come on at night", () => {
  const { day, lights, night } = street(plain);
  const count = (list) => list.reduce((sum, o) => sum + o.count, 0);
  assert.ok(count(day) > 15);
  assert.equal(count(lights), count(day));
  for (const post of day) assert.ok(night.includes(post));
});

test("streetlights alternate between both sides of a road, 58 m apart", () => {
  const path = [
      [-400, 300],
      [400, 300],
    ],
    feet = lamps(street({ ...plain, roads: [{ path }] }))
      .map(({ foot }) => foot)
      .sort((a, b) => a.x - b.x);
  assert.ok(feet.length >= 13);
  for (let i = 1; i < feet.length; i++) {
    assert.ok(Math.abs(feet[i].x - feet[i - 1].x - 58) < 0.1);
    assert.ok((feet[i].z - 300) * (feet[i - 1].z - 300) < 0);
  }
});

test("a street that stays dry on one side gets its posts there, and a pair of roads none between them", () => {
  const along = (z) => [
    [-400, z],
    [400, z],
  ];
  const lake = {
    lake: true,
    path: [
      [-500, 302],
      [500, 302],
      [500, 380],
      [-500, 380],
    ],
  };
  const dry = lamps(
    street({ ...plain, roads: [{ path: along(300) }], water: [lake] }),
  );
  assert.ok(dry.length >= 13);
  for (const { foot } of dry) assert.ok(foot.z < 300);
  const pair = [300, 308].map(along);
  const outside = lamps(
    street({ ...plain, roads: pair.map((path) => ({ path })) }),
  );
  assert.ok(outside.length >= 13);
  for (const { foot } of outside) assert.ok(foot.z < 300 || foot.z > 308);
});

test("a road that is split into ways against each other has the posts of a whole one", () => {
  const path = [
      [-400, 300],
      [0, 300],
      [400, 300],
    ],
    feet = (...paths) =>
      lamps(street({ ...plain, roads: paths.map((path) => ({ path })) }))
        .map(({ foot }) => `${foot.x.toFixed()},${foot.z.toFixed()}`)
        .sort(),
    whole = feet(path);
  assert.ok(whole.length >= 13);
  assert.deepEqual(feet(path.slice(0, 2), path.slice(1).reverse()), whole);
});

test("posts of two roads never crowd between them", () => {
  const pair = [300, 309.4].map((z) => ({
      path: [
        [-400, z],
        [400, z],
      ],
    })),
    feet = lamps(street({ ...plain, roads: pair })).map(({ foot }) => foot);
  assert.ok(feet.length >= 13);
  for (const [i, a] of feet.entries())
    for (const b of feet.slice(i + 1))
      assert.ok(a.distanceTo(b) > 8, `${a.toArray()} and ${b.toArray()}`);
});

test("roads, water and lifts without a place on the map light nothing and break nothing", () => {
  const nowhere = { path: [] },
    point = { path: [[40, 50]] };
  const found = placeStreetlights(
    {
      ...plain,
      roads: [nowhere, point, { path: long }],
      water: [nowhere, point, { ...nowhere, lake: true }],
      lifts: [nowhere, point],
    },
    [],
  );
  assert.equal(found.posts.length, lamps(street(plain)).length);
});

for (const slug of [
  "killington",
  "whistler-blackcomb",
  "vail",
  "snowbird",
  "breckenridge",
])
  test(
    "no post stands in a lane, a house, water or on a bridge at " + slug,
    () => {
      const pack = load(slug),
        { spans, ...rest } = street(pack),
        found = lamps(rest),
        length = pack.roads.reduce(
          (sum, { path }) =>
            sum +
            path
              .slice(1)
              .reduce(
                (s, [x, z], i) =>
                  s + Math.hypot(x - path[i][0], z - path[i][1]),
                0,
              ),
          0,
        );
      assert.ok(found.length > length / 100, found.length + " lights");
      const ground = drawnGround(pack),
        water = shapeWater(pack),
        // Where the map draws streams, and half the width of each piece.
        streams = piecesOf(water, water.sets.streams)
          .filter((p) => p[6] === PIECE.stream && p.length > 8)
          .map((p) => ({
            ends: [
              [p[0] / 2, p[1] / 2],
              [p[2] / 2, p[3] / 2],
            ],
            half: Math.max(p[8], p[9]) / BED.width,
          }));
      for (const { bulb, foot } of found) {
        assert.ok(foot, "no light floats at " + bulb.toArray());
        const at = `${foot.x.toFixed()},${foot.z.toFixed()}`,
          p = [foot.x, foot.z];
        assert.ok(ground(...p) - foot.y > 1.2, "in the ground at " + at);
        for (const { path } of pack.roads)
          assert.ok(away(foot, path) > 4.2, "beside the lanes at " + at);
        for (const { path } of pack.lifts)
          for (const [x, z] of [path[0], path.at(-1)])
            assert.ok(Math.hypot(foot.x - x, foot.z - z) > 26, "station " + at);
        for (const { path } of pack.buildings)
          assert.ok(!contains(p, path), "outside the houses at " + at);
        for (const { lake, path, underground } of pack.water)
          if (lake) assert.ok(!contains(p, path), "on the shore at " + at);
          else if (!underground)
            assert.ok(away(foot, path) > 3, "on the bank at " + at);
        for (const { ends, half } of streams)
          assert.ok(away(foot, ends) > half, "beside open water at " + at);
        for (const { x, z, dx, dz, length } of spans) {
          const along = (foot.x - x) * dx + (foot.z - z) * dz,
            side = (foot.z - z) * dx - (foot.x - x) * dz;
          assert.ok(
            Math.abs(along) > length / 2 || Math.abs(side) > 6.5,
            "off the bridge at " + at,
          );
        }
      }
    },
  );
