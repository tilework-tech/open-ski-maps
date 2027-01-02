import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createLifts } from "../engine/lifts.js";
import { drawnGround } from "../engine/lines.js";
import { createPack } from "../engine/pack.js";
import { rampGeometry } from "../engine/ramps.js";
import { resort } from "./fixtures/resort.mjs";
import { load } from "./packs.mjs";

/** The lifts of a pack, all open with the same wait, and their snow ramps. */
function build(pack, wait = 8) {
  const snow = drawnGround(pack),
    lifts = createLifts(
      new T.Scene(),
      pack.lifts,
      pack.height,
      {},
      {
        snow,
        around: pack,
      },
    );
  lifts.update({ reported: () => true, closed: () => false, wait: () => wait });
  const ramps = lifts.ways.map((way) => ({
    ...way,
    mesh: new T.Mesh(
      rampGeometry([way], snow),
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
    ),
  }));
  return { lifts, snow, ramps };
}
/** Places all over a ramp: its corners and the middle of each triangle. */
function* places({ mesh: { geometry } }) {
  const { position } = geometry.attributes,
    { array } = geometry.index,
    at = (i) => new T.Vector3().fromBufferAttribute(position, i);
  for (let i = 0; i < position.count; i++) yield at(i);
  for (let i = 0; i < array.length; i += 3)
    yield at(array[i])
      .add(at(array[i + 1]))
      .add(at(array[i + 2]))
      .divideScalar(3);
}
function inside(path, x, z) {
  let within = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [a, b] = path[i],
      [c, d] = path[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
      within = !within;
  }
  return within;
}
/** The outline of each station on the ground, from the models as drawn. */
function stations({ group }) {
  const out = [],
    m = new T.Matrix4(),
    box = new T.Box3();
  group.traverse((mesh) => {
    if (!/^terminal-\w+$/.test(mesh.name) || !mesh.count) return;
    mesh.geometry.computeBoundingBox();
    box.copy(mesh.geometry.boundingBox);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      // The last row of a matrix says how much of a model has dissolved.
      m.elements[3] = 0;
      const corner = (x, z) => {
        const v = new T.Vector3(x, 0, z).applyMatrix4(m);
        return [v.x, v.z];
      };
      const { min, max } = box;
      out.push({
        middle: corner(0, 0),
        outline: [
          corner(min.x, min.z),
          corner(max.x, min.z),
          corner(max.x, max.z),
          corner(min.x, max.z),
        ],
      });
    }
  });
  return out;
}
const far = { position: new T.Vector3(0, 30000, 0) };
/** What a place on the ground belongs to, other than the lift itself. */
function obstacle(pack, found, [x, z], own) {
  const station = found.find(
    ({ middle, outline }) =>
      Math.hypot(middle[0] - own.x, middle[1] - own.z) > 3 &&
      inside(outline, x, z),
  );
  if (station) return "a station at " + station.middle.map(Math.round);
  if (pack.buildings.some(({ path }) => inside(path, x, z)))
    return "a building";
  if (pack.water.some((w) => w.lake && !w.underground && inside(w.path, x, z)))
    return "a lake";
}
const middleOf = ({ lift, top }, { lifts }) =>
  lifts.paths.find((p) => p.lift === lift).points.at(top ? -1 : 0);

for (const slug of [
  "killington",
  "whistler-blackcomb",
  "vail",
  "park-city",
  "stowe",
  "deer-valley",
])
  test(`no ramp on ${slug} runs into a station, a building or a lake`, () => {
    const pack = load(slug),
      made = build(pack);
    made.lifts.tick(0, far);
    const found = stations(made.lifts);
    // Only a deck that is walled in has no ramp.
    const decks = made.lifts.paths.filter(
      ({ lift }) => !/^(surface|carpet|tram)$/.test(lift.archetype),
    ).length;
    assert.ok(
      made.ramps.length >= 0.8 * 2 * decks,
      `${made.ramps.length} ramps on ${2 * decks} decks`,
    );
    const hits = new Set();
    for (const ramp of made.ramps) {
      const own = middleOf(ramp, made);
      for (const { x, z } of places(ramp)) {
        const hit = obstacle(pack, found, [x, z], own);
        if (hit)
          hits.add(`${ramp.lift.name} ${ramp.top ? "top" : "base"}: ${hit}`);
      }
    }
    assert.deepEqual([...hits], []);
  });

test("where two lifts share a base area, stations, ramps and lines keep apart", () => {
  const pack = load("killington"),
    made = build(pack),
    { lifts } = made;
  lifts.tick(0, far);
  const found = stations(lifts);
  const base = (name) => {
    const path = lifts.paths.find((p) => p.lift.name === name),
      [{ x, z }] = path.points;
    return {
      path,
      hood: found.find(
        ({ middle }) => Math.hypot(middle[0] - x, middle[1] - z) < 3,
      ).outline,
      ramp: made.ramps.find((r) => r.lift === path.lift && !r.top),
    };
  };
  const gondola = base("K-1 Express Gondola"),
    quad = base("Snowdon Quad");
  const fill = ([a, b, c, d]) => {
    const out = [];
    for (let u = 0; u <= 1; u += 0.05)
      for (let v = 0; v <= 1; v += 0.05)
        out.push(
          [0, 1].map(
            (k) =>
              (a[k] * (1 - u) + b[k] * u) * (1 - v) +
              (d[k] * (1 - u) + c[k] * u) * v,
          ),
        );
    return out;
  };
  for (const [one, other] of [
    [gondola, quad],
    [quad, gondola],
  ]) {
    assert.ok(!fill(one.hood).some((p) => inside(other.hood, ...p)), "roofs");
    for (const { x, z } of places(one.ramp))
      assert.ok(!inside(other.hood, x, z), "a ramp under the other roof");
    // The line that waits, with its fences, close by.
    const [{ x, y, z }] = one.path.points;
    lifts.tick(0, { position: new T.Vector3(x + 60, y + 60, z) });
    const m = new T.Matrix4(),
      at = new T.Vector3();
    let people = 0;
    lifts.group.traverse((mesh) => {
      if (!/^Corral (jackets|fence)$/.test(mesh.name)) return;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        // Netting begins at the deck, so look at the middle of each section.
        at.set(/fence/.test(mesh.name) ? 3 : 0, 0, 0).applyMatrix4(m);
        for (const { hood } of [gondola, quad])
          assert.ok(!inside(hood, at.x, at.z), mesh.name + " under a roof");
        for (const { path } of pack.buildings)
          assert.ok(!inside(path, at.x, at.z), mesh.name + " in a building");
        people++;
      }
    });
    assert.ok(people > 20);
  }
});

test("a ramp joins the deck to the snow and never floats or sinks", () => {
  for (const pack of [load("killington"), createPack(resort())]) {
    const { ramps, snow } = build(pack);
    for (const ramp of ramps) {
      let highest = -Infinity;
      const edge = new Map(),
        { array } = ramp.mesh.geometry.index;
      for (const at of places(ramp)) {
        const over = at.y - snow(at.x, at.z);
        // Ground may bulge a little between two corners of a bank.
        assert.ok(over > -1.6, `${ramp.lift.name} sinks ${over} m`);
        highest = Math.max(highest, at.y);
      }
      // Each side of a single triangle is on the outline of the mound.
      for (let i = 0; i < array.length; i += 3)
        for (const [a, b] of [
          [0, 1],
          [1, 2],
          [2, 0],
        ]) {
          const key = [array[i + a], array[i + b]].sort((a, b) => a - b).join();
          edge.set(key, (edge.get(key) ?? 0) + 1);
        }
      const { position } = ramp.mesh.geometry.attributes;
      for (const [key, n] of edge)
        if (n === 1)
          for (const i of key.split(",")) {
            const over =
              position.getY(i) - snow(position.getX(i), position.getZ(i));
            assert.ok(over < 0.5, `${ramp.lift.name} floats ${over} m`);
          }
      const { x, z } = ramp.middle,
        // Beside a slope, the snow itself is higher than the deck.
        slope = Math.max(
          ...[-45, 0, 45].flatMap((u) =>
            [-45, 0, 45].map((v) => snow(x + u, z + v)),
          ),
        );
      assert.ok(highest > ramp.level - 0.3, "reaches the deck");
      assert.ok(
        highest < Math.max(ramp.level, slope) + 2.2,
        `${ramp.lift.name} rises ${highest - ramp.level} m over its deck`,
      );
    }
  }
});

test("people walk up and glide down on the snow of the ramp", () => {
  const pack = load("killington"),
    { lifts, ramps, snow } = build(pack);
  const ray = new T.Raycaster(),
    down = new T.Vector3(0, -1, 0),
    m = new T.Matrix4(),
    at = new T.Vector3();
  let checked = 0;
  for (const ramp of ramps.slice(0, 24)) {
    ramp.mesh.updateMatrixWorld();
    ramp.mesh.geometry.computeBoundingSphere();
    const { center } = ramp.mesh.geometry.boundingSphere;
    for (let t = 0; t < 16000; t += 2000) {
      lifts.tick(t, {
        position: center.clone().add(new T.Vector3(30, 40, 30)),
      });
      lifts.group.traverse((mesh) => {
        // What they stand on, not the knees over it.
        if (!/^Passenger (skis|board)/.test(mesh.name)) return;
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          at.setFromMatrixPosition(m);
          ray.set(at.clone().setY(at.y + 4), down);
          const [hit] = ray.intersectObject(ramp.mesh);
          // On the deck or in a chair there is no snow right below.
          if (!hit || Math.abs(at.y - ramp.level) < 0.3) continue;
          if (at.y - hit.point.y > 6) continue;
          const ground = Math.max(hit.point.y, snow(at.x, at.z));
          assert.ok(
            Math.abs(at.y - ground) < 0.75,
            `${ramp.lift.name}: ${(at.y - ground).toFixed(2)} m over the snow`,
          );
          checked++;
        }
      });
    }
  }
  assert.ok(checked > 200, checked + " people");
});

test("at night nobody rides to a top without a lit run, whether it has a ramp or not", () => {
  for (const walled of [false, true]) {
    const pack = createPack(resort()),
      lift = {
        ...pack.lifts[0],
        archetype: "quad",
        seats: 4,
        path: [
          [0, 0],
          [160, 0],
          [330, 0],
        ],
      };
    const around = {
      // A wall around the summit, which leaves no way off its deck.
      buildings: walled
        ? [
            {
              path: [
                [335, -90],
                [450, -90],
                [450, 90],
                [335, 90],
              ],
            },
          ]
        : [],
    };
    const lifts = createLifts(
      new T.Scene(),
      [lift],
      () => 0,
      {},
      {
        around,
        exits: () => ({ ways: [{ resting: true }] }),
      },
    );
    assert.equal(
      lifts.ways.some((way) => way.top),
      !walled,
    );
    const riding = (night) => {
      lifts.update({ night, closed: () => false, reported: () => true });
      lifts.tick(0, { position: new T.Vector3(300, 60, 60) });
      let n = 0;
      lifts.group.traverse((mesh) => {
        if (/^Passenger/.test(mesh.name)) n += mesh.count;
      });
      return n;
    };
    assert.ok(riding(false) > 0);
    assert.equal(riding(true), 0);
  }
});

test("a queue on the left still waits on the left where there is room", () => {
  for (const side of ["left", "right"]) {
    const pack = createPack(resort());
    pack.buildings = [];
    pack.water = [];
    pack.lifts = [
      {
        ...pack.lifts[0],
        archetype: "quad",
        seats: 4,
        queue: side,
        path: [
          [0, 0],
          [160, 0],
          [330, 0],
        ],
      },
    ];
    const { lifts } = build(pack);
    lifts.tick(0, { position: new T.Vector3(-60, 120, 0) });
    let sum = 0,
      n = 0;
    const m = new T.Matrix4();
    lifts.group.traverse((mesh) => {
      if (mesh.name !== "Corral jackets") return;
      for (let i = 0; i < mesh.count; i++, n++) {
        mesh.getMatrixAt(i, m);
        sum += m.elements[14];
      }
    });
    assert.ok(n > 10);
    // Uphill is +x, so the left hand is at negative z.
    assert.ok(side === "left" ? sum < 0 : sum > 0, `${side}: ${sum / n}`);
  }
});
