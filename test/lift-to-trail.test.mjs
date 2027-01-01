// Follow single riders from the chair to the bottom of a run, as an eye would:
// by where they are drawn, how large, and in which jacket.
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createLifts } from "../engine/lifts.js";
import { skiers } from "../engine/skiers.js";
import { descents } from "../engine/descents.js";
import { operations } from "../engine/operations.js";
import { load } from "./packs.mjs";

// The lift climbs one side of a ridge, and the runs drop down the other.
const RIDGE = 560;
const ridge = (x, z) => 0.24 * (RIDGE - Math.abs(x - RIDGE)) + 0.01 * z;
const run = (id, z, extra) => ({
  type: "trail",
  id,
  difficulty: "intermediate",
  path: [
    [570, z * 0.3],
    [700, z],
    [1000, z],
  ],
  ...extra,
});
const lift = (archetype = "quad", seats = 4) => ({
  type: "lift",
  name: "Test",
  id: "lift",
  archetype,
  seats,
  path: [
    [0, 0],
    [260, 0],
    [520, 0],
  ],
});
const DT = 50;

function resort({
  lifts: lines = [lift()],
  trails = [run("a", 30), run("b", -40)],
  height = ridge,
  closedTrails = [],
  style = 1,
} = {}) {
  const now = new Date(),
    ops = operations(),
    scene = new T.Scene(),
    pack = { trails, ops },
    state = { layers: { trails: true, lifts: true }, style, previous: false };
  ops.use(
    {
      fetchedAt: now.toISOString(),
      today: {
        lifts: Object.fromEntries(lines.map((l) => [l.id, { open: true }])),
        closedTrails,
        unreportedTrails: [],
      },
    },
    now,
  );
  const slopes = descents(pack, height, state),
    lifts = createLifts(
      scene,
      lines,
      height,
      {},
      { snow: height, exits: slopes.exits },
    ),
    riders = skiers(scene, pack, height, state, { slopes, lifts }),
    camera = new T.PerspectiveCamera(60, 1.6, 1, 6000);
  const report = (open = true) =>
    lifts.update({
      night: state.style === 3,
      closed: () => !open,
      reported: () => true,
    });
  report();
  function look(at, back = [-50, 45, 60]) {
    camera.position.copy(at).add(new T.Vector3(...back));
    camera.lookAt(at);
    camera.updateMatrixWorld();
  }
  /** Everyone on skis or a board at `t`, wherever the engine draws them. */
  function people(t, range = 100) {
    lifts.tick(t, camera);
    riders.tick(t, camera, range, true);
    const out = [];
    scene.traverseVisible((mesh) => {
      if (!mesh.isInstancedMesh || !/ (skis|board)$/.test(mesh.name)) return;
      for (let i = 0; i < mesh.count; i++) {
        const m = new T.Matrix4(),
          color = new T.Color();
        mesh.getMatrixAt(i, m);
        mesh.getColorAt(i, color);
        out.push({
          at: new T.Vector3().setFromMatrixPosition(m),
          size: new T.Vector3().setFromMatrixColumn(m, 1).length(),
          gear: mesh.name.split(" ").at(-1),
          color: color.getHex(),
          // The distant model is drawn in other units.
          close: !mesh.name.startsWith("Silhouette"),
        });
      }
    });
    return out;
  }
  return { people, look, report, lifts, riders, state, camera, scene };
}
const closest = (list, { at, color, gear }) =>
  list
    .filter((p) => p.color === color && p.gear === gear)
    .sort((a, b) => at.distanceToSquared(a.at) - at.distanceToSquared(b.at))[0];
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Ride along with someone who sits on a chair near the top at the start. */
const seated = (p) => p.at.x < 480 && p.at.y > ridge(p.at.x, p.at.z) + 4;
function follow(
  place,
  { from = 400, among = seated, pick = 0, seconds = 90, until } = {},
) {
  const start = new T.Vector3(from, ridge(from, 0) + 10, 10);
  place.look(start);
  let t = 20000;
  const people = () =>
    place
      .people(t)
      .filter(among)
      .sort((a, b) => flat(a.at, start) - flat(b.at, start));
  // A carrier can take a moment to come by.
  while (people().length <= pick && t < 40000) t += DT;
  let who = people()[pick];
  assert.ok(who, "someone rides the lift");
  const track = [{ ...who, t, speed: 0 }];
  for (const end = t + seconds * 1000; t < end;) {
    t += DT;
    place.look(who.at);
    const next = closest(place.people(t), who);
    const step = next ? next.at.distanceTo(who.at) : Infinity;
    if (step > 2.5) {
      track.lost = true;
      break;
    }
    who = next;
    track.push({ ...who, t, speed: (step * 1000) / DT });
    if (until?.(who)) break;
  }
  return track;
}
const FOOT = 520 + 46;
const passed = (track, x) => track.filter((p) => p.at.x > x);

for (const [name, vehicle, from] of [
  ["chair", lift()],
  ["fast chair", lift("six", 6)],
  // In a cabin the skis are in the rack. Start as soon as they are back on.
  [
    "gondola",
    lift("gondola", 8),
    { from: 545, among: (p) => p.at.x > 541 && p.at.x < 550 },
  ],
])
  test(`a ${name} rider skis from the ramp down the run without a rush or a gap`, () => {
    const track = follow(resort({ lifts: [vehicle] }), {
      ...from,
      until: ({ at }) => at.x > 900,
    });
    assert.ok(!track.lost, "lost at x " + track.at(-1).at.x);
    assert.ok(track.at(-1).at.x > 900);
    const snow = passed(track, FOOT);
    const ramp = snow[0].speed;
    assert.ok(ramp > 4 && ramp < 10, "leaves the ramp at " + ramp);
    for (const p of snow) {
      assert.ok(p.speed < 1.5 * ramp, `${p.speed} m/s at ${p.at.x}`);
      assert.ok(p.speed > 3, `${p.speed} m/s at ${p.at.x}`);
      assert.ok(Math.abs(p.at.y - ridge(p.at.x, p.at.z)) < 0.6);
    }
    // Nobody brakes or bolts from one moment to the next.
    for (let i = 20; i < snow.length; i++)
      assert.ok(Math.abs(snow[i].speed - snow[i - 20].speed) < 3);
  });

test("a rider keeps one size on the chair, the ramp and the run", () => {
  const track = follow(resort(), { until: ({ at }) => at.x > 900 });
  assert.ok(track.at(-1).at.x > 900);
  for (const p of track)
    assert.ok(Math.abs(p.size / track[0].size - 1) < 0.01, `at ${p.at.x}`);
});

test("people who share a chair drift apart on the snow", () => {
  const until = ({ at }) => at.x > 900;
  const [one, two] = [0, 1].map((pick) => follow(resort(), { pick, until }));
  assert.ok(flat(one[0].at, two[0].at) < 4, "they share a chair");
  const gap = (i) => flat(one[i].at, two[i].at);
  const count = Math.min(one.length, two.length);
  const offset = one.map((p, i) => i).slice(0, count);
  const apart = offset.filter((i) => one[i].at.x > 680 && two[i].at.x > 680);
  assert.ok(apart.length > 20);
  assert.ok(Math.min(...apart.map(gap)) > 3);
  assert.ok(gap(count - 1) > 8);
});

test("riders go on from the end of one run to the next", () => {
  const upper = run("upper", 30),
    lower = {
      ...run("lower", 0),
      path: [
        [1010, 45],
        [1150, 90],
        [1400, 90],
      ],
    };
  const track = follow(resort({ trails: [upper, lower] }), {
    seconds: 130,
    until: ({ at }) => at.x > 1300,
  });
  assert.ok(!track.lost && track.at(-1).at.x > 1300, track.at(-1).at.x);
});

test("riders who turn back beside the lift go around its terminal", () => {
  const back = {
    ...run("back", 0),
    path: [
      [560, 4],
      [60, 4],
    ],
  };
  // The top is flat, so that the turn back does not lead uphill.
  const flatTop = (x, z) => Math.min(ridge(x, z), ridge(500, z));
  const track = follow(resort({ trails: [back], height: flatTop }), {
    until: ({ at }) => at.x < 300,
  });
  const down = track.slice(track.findIndex((p) => p.at.x > FOOT));
  assert.ok(!track.lost && down.at(-1).at.x < 300);
  for (const { at } of down)
    assert.ok(at.x < 490 || at.x > 540 || Math.abs(at.z) > 15, `${at.x}`);
});

test("riders ski on while the trail lines are hidden", () => {
  const place = resort();
  place.state.layers.trails = false;
  const track = follow(place, { until: ({ at }) => at.x > 700 });
  assert.ok(track.at(-1).at.x > 700);
});

test("nobody grows out of the snow where lift riders start down", () => {
  const place = resort();
  place.look(new T.Vector3(600, ridge(600, 0), 0), [-40, 90, 110]);
  let last = place.people(20000);
  const full = Math.max(...last.map((p) => p.size));
  let seen = 0;
  for (let t = 20000 + DT; t < 50000; t += DT) {
    const now = place.people(t);
    for (const [a, b] of [
      [now, last],
      [last, now],
    ])
      for (const p of a) {
        if (p.at.x < 545 || p.at.x > 720) continue;
        seen++;
        assert.ok(p.close && p.size > 0.98 * full, "small at " + p.at.x);
        const other = closest(b, p);
        assert.ok(
          other && other.at.distanceTo(p.at) < 2.5,
          `came or went at ${p.at.x}, ${t}`,
        );
      }
    last = now;
  }
  assert.ok(seen > 1000);
});

test("without an open run riders stop beside the top and nobody enters the closed one", () => {
  const place = resort({ closedTrails: ["a", "b"] });
  const track = follow(place, { seconds: 60 });
  const end = track.at(-1);
  assert.ok(flat(end.at, { x: FOOT, z: 0 }) < 60);
  const still = track.filter((p) => p.at.x > FOOT && p.speed < 0.5);
  assert.ok(still.length * DT > 8000, "stands for a while");
  assert.ok(Math.max(...passed(track, FOOT).map((p) => p.speed)) < 10);
  // They leave slowly, long after they stopped.
  const fading = track.filter((p) => p.size < 0.95 * track[0].size);
  assert.ok(fading.length * DT > 1500);
  assert.ok(fading.every((p) => p.speed < 0.5));
});

test("at night the lift carries people only to a lit run, and they take that one", () => {
  const dark = resort({ style: 3 });
  dark.look(new T.Vector3(400, 110, 0));
  for (let t = 0; t < 20000; t += 1000)
    assert.deepEqual(dark.people(t), [], "nobody at " + t);
  const lit = resort({
    style: 3,
    trails: [run("a", 30), run("b", -40, { lit: true })],
  });
  const track = follow(lit, { until: ({ at }) => at.x > 900 });
  assert.ok(track.at(-1).at.x > 900);
  assert.ok(passed(track, 750).every((p) => p.at.z < -20));
});

test("a gondola still carries people across town at night", () => {
  const place = resort({ style: 3, lifts: [lift("gondola", 8)], trails: [] });
  place.look(new T.Vector3(620, ridge(620, 0), 0));
  let seen = 0;
  for (let t = 0; t < 20000; t += 1000) seen += place.people(t).length;
  assert.ok(seen > 0);
});

test("nobody rushes on a steep run either", () => {
  const steep = (x, z) => ridge(x, z) - 0.5 * Math.max(0, x - 600);
  const track = follow(resort({ height: steep }), {
    until: ({ at }) => at.x > 900,
  });
  const snow = passed(track, FOOT);
  assert.ok(track.at(-1).at.x > 900);
  assert.ok(Math.max(...snow.map((p) => p.speed)) < 1.6 * snow[0].speed);
});

test("below a climb that lift riders do not make, others still ski the run", () => {
  // Skiers would have to walk up 20 m in the middle.
  const hump = (x, z) => ridge(x, z) + 45 * T.MathUtils.smoothstep(x, 760, 840);
  const place = resort({
    trails: [
      {
        ...run("long", 10),
        path: [
          [570, 3],
          [700, 10],
          [1500, 10],
        ],
      },
    ],
    height: hump,
  });
  const at = (x) => {
    place.look(new T.Vector3(x, hump(x, 0), 0));
    let seen = 0;
    for (let t = 30000; t < 60000; t += 3000)
      seen += place
        .people(t)
        .filter((p) => p.size > 3 && Math.abs(p.at.x - x) < 90).length;
    return seen;
  };
  assert.ok(at(680) > 0, "above the climb");
  assert.ok(at(1150) > 0, "below the climb");
  place.look(new T.Vector3(800, hump(800, 0), 0));
  for (let t = 30000; t < 50000; t += 500)
    for (const p of place.people(t))
      assert.ok(p.at.x < 785 || p.at.x > 815, "climbs at " + p.at.x);
});

test("where riders are depends on the time alone, also if the lift skips frames", () => {
  // A close pair of eyes on the run, while the nearest chair is far away.
  const view = (place) => place.look(new T.Vector3(1000, ridge(1000, 0), 0));
  const jump = resort(),
    steady = resort();
  view(jump);
  view(steady);
  jump.people(0);
  const once = jump.people(30000);
  steady.people(0);
  for (let t = 16; t < 30000; t += 16) {
    steady.lifts.tick(t, steady.camera, 20);
    steady.riders.tick(t, steady.camera, 100, false);
  }
  steady.lifts.tick(30000, steady.camera, 20);
  steady.riders.tick(30000, steady.camera, 100, false);
  const places = [];
  steady.scene.traverseVisible((mesh) => {
    if (!mesh.isInstancedMesh || !/^Carver (skis|board)$/.test(mesh.name))
      return;
    const m = new T.Matrix4();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      places.push(new T.Vector3().setFromMatrixPosition(m));
    }
  });
  assert.ok(once.length > 3);
  for (const { at } of once.filter((p) => p.close))
    assert.ok(
      Math.min(...places.map((p) => p.distanceTo(at))) < 0.1,
      "someone is elsewhere",
    );
});

test("each rider is there once when the ramp hands them over", () => {
  const place = resort();
  place.look(new T.Vector3(FOOT, ridge(FOOT, 0), 10));
  let seen = 0;
  for (let t = 20000; t < 40000; t += DT) {
    const near = place.people(t).filter((p) => Math.abs(p.at.x - FOOT) < 9);
    seen += near.length;
    for (const [i, a] of near.entries())
      for (const b of near.slice(i + 1))
        assert.ok(a.color !== b.color || a.at.distanceTo(b.at) > 1);
  }
  assert.ok(seen > 100);
});

test("a closure clears the run too, and a frozen clock holds every rider", () => {
  const place = resort();
  place.look(new T.Vector3(640, ridge(640, 0), 0));
  const start = place.people(30000);
  assert.ok(start.length > 3);
  assert.deepEqual(place.people(30000), start);
  place.report(false);
  // Other skiers may use the run again, but nobody stands on the ramp.
  assert.ok(place.people(30000).every((p) => p.at.x > 569));
  place.report();
  assert.deepEqual(place.people(30000), start);
});

test("riders walk to the chair from the line, and do not race to it", () => {
  const place = resort({ lifts: [lift("six", 6)] });
  place.look(new T.Vector3(-20, 0, 10), [-30, 50, 60]);
  let last = place.people(20000),
    walked = 0;
  for (let t = 20000 + DT; t < 40000; t += DT) {
    const now = place.people(t);
    for (const p of now) {
      if (p.at.x > 0 || p.at.x < -80) continue;
      const before = closest(last, p);
      if (p.size > 1)
        assert.ok(
          before && before.at.distanceTo(p.at) < 2,
          "pops at " + p.at.x,
        );
      if (!before || before.at.distanceTo(p.at) > 2) continue;
      walked++;
      const speed = (flat(before.at, p.at) * 1000) / DT;
      assert.ok(speed < 7.5, `${speed} m/s at ${p.at.x}`);
    }
    last = now;
  }
  assert.ok(walked > 200);
});

test("a busy real mountain stays within its budget, with no one popping near the eye", () => {
  const pack = load("killington");
  const { trails, lifts, height } = pack;
  const place = resort({ lifts, trails, height });
  const count = (name) => {
    let n = 0;
    place.scene.traverseVisible((mesh) => {
      if (mesh.isInstancedMesh && name.test(mesh.name)) n += mesh.count;
    });
    return n;
  };
  let crowd = 0;
  for (const top of lifts
    .filter((l) => !l.retired && !/carpet|surface/.test(l.archetype))
    .slice(0, 12)) {
    const [x, z] = top.path.at(-1);
    for (const back of [
      [-60, 70, 90],
      [-400, 380, 500],
      [1, 130, 0],
    ]) {
      place.look(new T.Vector3(x, height(x, z), z), back);
      let last;
      for (let t = 60000; t < 64000; t += 100) {
        const now = place.people(t, 500);
        crowd = Math.max(crowd, now.length);
        assert.ok(count(/^Carver torso/) <= 32);
        assert.ok(count(/^(Carver torso|Silhouette)/) <= 96);
        const near = (p) =>
          p.close &&
          p.size > 2 &&
          p.at.distanceTo(place.camera.position) < 170 &&
          // Well inside the picture, so that nobody just left it.
          Math.max(
            ...p.at.clone().project(place.camera).toArray().map(Math.abs),
          ) < 0.9;
        for (const p of last?.filter(near) ?? [])
          assert.ok(
            now.some((q) => q.color === p.color && q.at.distanceTo(p.at) < 1.7),
            `${top.name}: someone vanished or jumped at ${p.at.x}, ${p.at.z}`,
          );
        last = now;
      }
    }
  }
  assert.ok(crowd > 20);
});

test("on real mountains no way down bends faster than people can ski", () => {
  for (const slug of ["killington", "snowbird", "jay-peak"]) {
    const { trails, lifts, height } = load(slug),
      place = resort({ lifts, trails, height });
    assert.ok(place.lifts.departures().length > 4, "lifts run on " + slug);
    for (const { ways } of place.lifts
      .departures()
      .map((feed) => ({ ways: feed.exits().ways }))) {
      assert.ok(!ways[0].resting, "every summit has a run on " + slug);
      for (const way of ways) {
        // Two people side by side, to see who swings wide in a bend.
        let last;
        for (let t = 0; t < Math.min(way.seconds, 90); t += 0.1) {
          const at = {},
            to = {};
          way.place(way.reach(t), at, to);
          const length = Math.hypot(to.x, to.z),
            pair = [-4, 4].map((side) => ({
              x: at.x - (to.z / length) * side,
              z: at.z + (to.x / length) * side,
            }));
          for (const [i, p] of pair.entries())
            if (last) assert.ok(flat(p, last[i]) < 1.25, `${slug} at ${t} s`);
          last = pair;
        }
      }
    }
  }
});

test("riders cost nothing from an overview and little up close", () => {
  const { trails, lifts, height } = load("killington");
  let samples = 0;
  const place = resort({
    lifts,
    trails,
    height(x, z) {
      samples++;
      return height(x, z);
    },
  });
  const during = (work) => {
    samples = 0;
    work();
    return samples;
  };
  const top = lifts.find((l) => l.name === "Canyon Quad").path.at(-1),
    summit = new T.Vector3(top[0], height(...top), top[1]);
  place.look(summit, [3000, 3500, 3000]);
  assert.equal(
    during(() => place.people(0, 5000)),
    0,
  );
  // Idle time finds the ways down, so the first close view does not wait.
  while (place.lifts.prepare());
  place.look(summit, [-100, 120, 150]);
  place.people(16, 200);
  for (let t = 32; t < 400; t += 16)
    assert.ok(during(() => place.people(t, 200)) < 2500);
  // A new report with the same open runs changes nothing.
  place.report();
  assert.ok(during(() => place.people(416, 200)) < 2500);
});

test("nobody appears beside a real summit, whichever of its runs they ski", () => {
  const { trails, lifts, height } = load("killington");
  const place = resort({ lifts, trails, height });
  for (const name of [
    "Superstar Express Six",
    "Bear Mountain Quad",
    "Canyon Quad",
    "Snowdon Six",
  ]) {
    const [[x, z], [u, v]] = lifts
        .find((l) => l.name === name)
        .path.slice(-2)
        .toReversed(),
      length = Math.hypot(x - u, z - v),
      // The foot of the ramp.
      foot = { x: x + (46 * (x - u)) / length, z: z + (46 * (z - v)) / length };
    place.look(
      new T.Vector3(foot.x, height(foot.x, foot.z), foot.z),
      [1, 190, 0],
    );
    let seen = 0;
    for (let t = 60000; t < 66000; t += 250)
      for (const { at, size, close } of place.people(t, 200)) {
        if (!close || flat(at, foot) > 50) continue;
        seen++;
        assert.ok(size > 3.1, `${name}: ${size} at ${at.x}, ${at.z}`);
      }
    assert.ok(seen > 50, name);
  }
});
