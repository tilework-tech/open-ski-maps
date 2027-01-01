import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createLifts } from "../engine/lifts.js";
import { geometry } from "../engine/astra/models.js";

const lift = (archetype, seats, extra = {}) => ({
  type: "lift",
  id: archetype,
  name: "Anything " + seats,
  archetype,
  seats,
  path: [
    [0, 0],
    [160, 0],
    [330, 0],
  ],
  ...extra,
});
const camera = new T.PerspectiveCamera(36, 1, 4, 34000);
camera.position.set(30, 1450, 3000);
const flat = () => 0;
const create = (lifts, height = flat) =>
  createLifts(new T.Scene(), lifts, height, { brand: "Testberg" });
function each(group, read) {
  const out = [];
  group.traverseVisible((obj) => {
    if (obj.isInstancedMesh)
      for (let i = 0; i < obj.count; i++) out.push(read(obj, i));
  });
  return out;
}
const positions = (group) =>
  each(group, (obj, i) => {
    const m = new T.Matrix4();
    obj.getMatrixAt(i, m);
    return new T.Vector3().setFromMatrixPosition(m);
  });
const colors = (group) =>
  each(group, (obj, i) => {
    const c = new T.Color();
    if (obj.instanceColor) obj.getColorAt(i, c);
    return c.getHex();
  });
for (const [archetype, seats] of [
  ["tram", 60],
  ["chondola", 6],
  ["gondola", 8],
  ["bubble-8", 8],
  ["bubble-6", 6],
  ["bubble-4", 4],
  ["eight", 8],
  ["six", 6],
  ["quad", 4],
  ["triple", 3],
  ["double", 2],
  ["single", 1],
  ["surface", 1],
]) {
  test(
    archetype + " runs both ways, rests while the clock stands still and hides",
    () => {
      const lifts = create([lift(archetype, seats)]);
      lifts.tick(0, camera);
      const before = positions(lifts.group);
      lifts.tick(1000, camera);
      const after = positions(lifts.group);
      const d = after.map((p, i) => p.x - before[i].x);
      assert.ok(d.some((x) => x > 2) && d.some((x) => x < -2));
      assert.ok(d.some((x) => x === 0));
      lifts.update();
      lifts.tick(1000, camera);
      assert.deepEqual(positions(lifts.group), after);
      lifts.tick(2000, camera);
      assert.notDeepEqual(positions(lifts.group), after);
      lifts.update({ visible: false });
      assert.equal(positions(lifts.group).length, 0);
    },
  );
  test(archetype + " gains detail up close", () => {
    const cam = camera.clone();
    cam.position.set(60, 60, 60);
    const lifts = create([lift(archetype, seats)]);
    lifts.tick(0, cam);
    const sizes = [];
    let near = 0,
      far = 0;
    lifts.group.traverseVisible((obj) => {
      if (!obj.isMesh || !obj.count) return;
      const { position } = obj.geometry.attributes;
      near += position.count;
      sizes.push(
        new T.Box3()
          .setFromBufferAttribute(position)
          .getSize(new T.Vector3())
          .length(),
      );
    });
    lifts.tick(1, camera);
    lifts.group.traverseVisible((obj) => {
      if (obj.isMesh && obj.count)
        far += obj.geometry.attributes.position.count;
    });
    assert.ok(near > 2 * far, "detail appears when the camera is close");
    assert.ok(sizes.every((s) => Number.isFinite(s) && s > 0));
  });
}
test("a carpet lies on the snow and has no towers", () => {
  const lifts = create([lift("carpet", 1)]);
  lifts.tick(0, camera);
  const box = new T.Box3().setFromObject(lifts.group);
  assert.ok(box.max.x - box.min.x > 300);
  assert.ok(box.max.y < 6 && positions(lifts.group).length === 0);
});
test("selection and closures change color, and a closed line stops", () => {
  const f = lift("gondola", 8);
  const lifts = create([f]);
  lifts.tick(0, camera);
  const standard = colors(lifts.group);
  lifts.update({ highlight: f });
  lifts.tick(100, camera);
  assert.notDeepEqual(standard, colors(lifts.group));
  lifts.update({ highlight: null, closed: () => true });
  lifts.tick(200, camera);
  assert.notDeepEqual(standard, colors(lifts.group));
  const stopped = positions(lifts.group);
  assert.ok(stopped.length > 4);
  lifts.tick(5000, camera);
  assert.deepEqual(stopped, positions(lifts.group));
});
test("the cable clears a high ridge along the whole line", () => {
  const ground = (x) => Math.max(0, 68 - Math.abs(67 - x));
  const { points } = create([lift("six", 6)], ground).paths[0];
  for (let i = 1; i < points.length; i++)
    for (let s = 0; s < 1; s += 0.1) {
      const a = points[i - 1].clone().lerp(points[i], s);
      assert.ok(a.y >= ground(a.x) + 12);
    }
});
test("a longer wait fills the corral, and closing empties it", () => {
  const cam = camera.clone();
  cam.position.set(-45, 35, 42);
  const lifts = create([lift("gondola", 8)]);
  function guests(minutes) {
    lifts.update({ closed: () => minutes === null, wait: () => minutes });
    lifts.tick(200, cam);
    return each(lifts.group, (obj) => obj.name === "Corral jackets").filter(
      Boolean,
    ).length;
  }
  const short = guests(2);
  assert.ok(short >= 3);
  assert.ok(guests(12) > short * 2);
  assert.equal(guests(null), 0);
  // A report of no wait is a report of no line.
  assert.equal(guests(0), 0);
});
test("the longest line that a report may give still fits the corral", () => {
  const cam = camera.clone();
  cam.position.set(-45, 35, 42);
  const lifts = create([lift("gondola", 8)]);
  lifts.update({ closed: () => false, wait: () => 240 });
  lifts.tick(200, cam);
  lifts.group.traverse((o) => {
    if (o.isInstancedMesh)
      assert.ok(o.count <= o.instanceMatrix.count, `${o.count} drawn`);
  });
});
test("a lift whose wait nobody reported has no line", () => {
  const cam = camera.clone();
  cam.position.set(-45, 35, 42);
  const lifts = create([lift("gondola", 8)]);
  lifts.update({ closed: () => false, wait: () => null });
  lifts.tick(200, cam);
  assert.equal(
    each(lifts.group, (obj) => obj.name === "Corral jackets").filter(Boolean)
      .length,
    0,
  );
});
test("two lifts that meet at one station leave room for both bullwheels", () => {
  const one = lift("gondola", 8, { id: "a" }),
    two = lift("gondola", 8, {
      id: "b",
      path: [
        [330, 0],
        [500, 0],
        [700, 0],
      ],
    });
  const [a, b] = create([one, two]).paths;
  assert.ok(a.points.at(-1).distanceTo(b.points[0]) > 40);
});
test("a raised base clears the lodge roof beside it", () => {
  const { points } = create([lift("gondola", 8, { clearance_m: 39 })]).paths[0];
  assert.ok(points[0].y - 14 > 22);
});
test("bubble color comes from the data", () => {
  function orange(color) {
    const cam = camera.clone();
    cam.position.set(60, 60, 60);
    const lifts = create([lift("bubble-6", 6, { color })]);
    lifts.tick(0, cam);
    let found = 0;
    lifts.group.traverseVisible((obj) => {
      const c = obj.isMesh && obj.count && obj.geometry.attributes.color;
      if (!c) return;
      for (const i of obj.geometry.index.array)
        found += c.getX(i) > 0.5 && c.getX(i) > 2 * c.getZ(i);
    });
    return found;
  }
  // Safety markings stay amber either way.
  assert.ok(orange("#ff7a00") > orange("#0873ee") + 500);
});
test("station signs accept accents, long names and no name", () => {
  for (const sign of ["Télésiège Été", "A".repeat(60), "", "日本"]) {
    const g = geometry("terminal-flat", "near", { sign });
    const box = new T.Box3().setFromBufferAttribute(g.attributes.position);
    const size = box.getSize(new T.Vector3());
    assert.ok(Number.isFinite(size.length()) && size.x < 24, sign);
  }
});

test("naming a lift costs no extra draw call from a distance", () => {
  const drawn = (lifts) => {
    lifts.tick(0, camera);
    let n = 0;
    lifts.group.traverseVisible(
      (obj) => (n += obj.isMesh && obj.count ? 1 : 0),
    );
    return n;
  };
  const quad = (name) => lift("quad", 4, { id: name, name });
  assert.equal(
    drawn(create([quad("One"), quad("Two"), quad("Three")])),
    drawn(create([quad("One")])),
  );
});

test("a tram shuttles: its two cabins pass midway and each returns the way it came", () => {
  const long = lift("tram", 60, {
    path: [
      [0, 0],
      [600, 0],
      [1200, 0],
    ],
  });
  const lifts = create([long]);
  // Towers and stations never move, so what moves is the cabins.
  lifts.tick(0, camera);
  const start = positions(lifts.group),
    track = [];
  for (let t = 1; t <= 240; t++) {
    lifts.tick(t * 1000, camera);
    track.push(positions(lifts.group));
  }
  const moving = start
    .map((p, i) => i)
    .filter((i) => track.some((f) => f[i].distanceTo(start[i]) > 50));
  assert.equal(moving.length, 2);
  const [a, b] = moving;
  for (const frame of track)
    assert.ok(Math.abs(frame[a].x + frame[b].x - 1200) < 40, "opposite ends");
  for (const i of moving) {
    const x = track.map((f) => f[i].x);
    assert.ok(
      Math.min(...x) < 60 && Math.max(...x) > 1140,
      "reaches both ends",
    );
    assert.ok(
      track.every((f) => Math.abs(f[i].z - start[i].z) < 1),
      "stays on its own cable",
    );
  }
});
test("a chondola carries cabins between its chairs", () => {
  const models = new Set();
  const lifts = create([lift("chondola", 6)]);
  lifts.tick(0, camera);
  lifts.group.traverseVisible((o) => {
    if (o.isInstancedMesh && o.count > 0) models.add(o.name);
  });
  const only = (archetype, seats) => {
    const names = new Set();
    const l = create([lift(archetype, seats)]);
    l.tick(0, camera);
    l.group.traverseVisible(
      (o) => o.isInstancedMesh && o.count > 0 && names.add(o.name),
    );
    return names;
  };
  // A tram has the same stations, so this leaves only the hanging cabins.
  const others = new Set([...only("six", 6), ...only("tram", 60)]),
    cabins = [...only("gondola", 8)].filter((n) => !others.has(n)),
    chairs = [...only("six", 6)].filter((n) => !only("gondola", 8).has(n));
  assert.ok(cabins.some((n) => models.has(n)));
  assert.ok(chairs.some((n) => models.has(n)));
});

test("a retired lift still runs as history, and the same lift closed for the day stops", () => {
  const old = lift("tram", 70, { retired: true }),
    shut = lift("tram", 70);
  const moves = (l) => {
    const lifts = create([l]);
    lifts.update({ closed: () => true });
    lifts.tick(0, camera);
    const before = positions(lifts.group);
    lifts.tick(1000, camera);
    return positions(lifts.group).some((p, i) => p.distanceTo(before[i]) > 1);
  };
  assert.ok(moves(old));
  assert.ok(!moves(shut));
});

/** Where the carriers of a lift have material, seen from far away or close up. */
function carriers(archetype, seats, look, near) {
  const lifts = create([lift(archetype, seats, look)]);
  const eye = camera.clone();
  if (near) eye.position.set(80, 20, 30);
  lifts.tick(0, eye);
  const shapes = [];
  lifts.group.traverse((obj) => {
    if (!obj.isInstancedMesh || !obj.count) return;
    if (/tower|terminal|rope|plates|Grip assembly|door/i.test(obj.name)) return;
    const { position } = obj.geometry.attributes;
    shapes.push(
      Array.from({ length: position.count }, (_, i) =>
        new T.Vector3().fromBufferAttribute(position, i),
      ),
    );
  });
  assert.ok(shapes.length);
  return shapes;
}
test("a J-bar hangs to one side, and a T-bar and a platter hang centered", () => {
  const lean = (surface) => {
    const z = carriers("surface", 1, { surface })[0].map((p) => p.z);
    return Math.abs(Math.max(...z) + Math.min(...z));
  };
  assert.ok(lean("j-bar") > 0.5);
  for (const other of ["t-bar", "platter"]) assert.ok(lean(other) < 0.01);
});
for (const near of [false, true])
  test(`an open-air cabin has no windows or roof edge, ${near ? "near" : "far"}`, () => {
    // Above the hand rail and below the hanger arm, out at the sides.
    const walls = (openAir) =>
      carriers("gondola", 8, { openAir }, near).map(
        (shape) =>
          shape.filter((p) => p.y > -2.3 && p.y < -1 && Math.abs(p.x) > 0.9)
            .length,
      );
    assert.ok(walls(false).every((n) => n > 0));
    assert.ok(walls(true).every((n) => n === 0));
  });

test("models built ahead of time leave nothing to build on approach", () => {
  const f = lift("quad", 4),
    lifts = create([f, lift("gondola", 8, { sign: "日本" })]);
  lifts.tick(0, camera);
  while (lifts.prepare());
  const meshes = () => {
    let n = 0;
    lifts.group.traverse((o) => (n += o.isMesh ? 1 : 0));
    return n;
  };
  const before = meshes();
  const cam = camera.clone();
  cam.position.set(60, 60, 60);
  lifts.tick(1, cam);
  assert.equal(meshes(), before);
});
test("a lift in view still moves smoothly when frames are skipped", () => {
  const lifts = create([lift("quad", 4)]);
  // One map unit from the eye covers 100 pixels, so 3000 m away is far.
  lifts.tick(0, camera, 100);
  const start = positions(lifts.group);
  assert.equal(lifts.tick(16, camera, 100), false, "too small to see");
  let t = 16;
  while (!lifts.tick((t += 16), camera, 100)) assert.ok(t < 3000);
  const now = positions(lifts.group);
  // No time is lost: carriers are where an unskipped clock puts them.
  const steady = create([lift("quad", 4)]);
  steady.tick(0, camera);
  steady.tick(t, camera);
  const expected = positions(steady.group);
  assert.ok(now.some((p, i) => p.distanceTo(start[i]) > 0));
  now.forEach((p, i) => assert.ok(p.distanceTo(expected[i]) < 0.01));
});
test("a lift without a name still gets a station up close", () => {
  const lifts = create([lift("quad", 4, { name: undefined })]);
  const cam = camera.clone();
  cam.position.set(60, 60, 60);
  while (lifts.prepare());
  lifts.tick(0, cam);
  assert.ok(positions(lifts.group).length > 0);
});
test("an open-air cabin shows more of itself up close", () => {
  const corners = (near) =>
    carriers("gondola", 8, { openAir: true }, near).reduce(
      (most, shape) => Math.max(most, shape.length),
      0,
    );
  assert.ok(corners(true) > corners(false));
});

test("people waiting for a rope tow move, also on a hill with no other lift", () => {
  const eye = camera.clone();
  eye.position.set(-20, 30, 60);
  const lifts = create([lift("surface", 1, { surface: "rope" })]);
  let closed = false;
  const report = () =>
    lifts.update({ closed: () => closed, wait: () => (closed ? null : 3) });
  const step = (t) => lifts.tick(t, eye, 1000);
  report();
  step(0);
  const before = positions(lifts.group);
  assert.ok(before.length > 4, "there is a queue");
  assert.ok(step(500), "the picture changes");
  assert.notDeepEqual(positions(lifts.group), before);
  closed = true;
  report();
  step(1000);
  assert.equal(step(1500), false, "nobody waits for a closed lift");
});

test("cabin hardware stays visible from across the trail at 320 metres", () => {
  const lifts = create([lift("gondola", 8)]),
    cam = camera.clone();
  const detail = (z) => {
    cam.position.set(160, 50, z);
    lifts.tick(0, cam);
    return Math.max(
      ...each(lifts.group, (o) =>
        o.name.startsWith("gondola") ? o.geometry.attributes.position.count : 0,
      ),
    );
  };
  assert.ok(detail(320) > detail(2000) * 3);
});

/** What a lift draws for an eye at this distance from its lower station. */
function seen(distance, f = lift("quad", 4)) {
  const lifts = create([f]),
    eye = camera.clone();
  eye.position.set(-0.6 * distance, 20 + 0.5 * distance, 0.62 * distance);
  lifts.update({ reported: () => true });
  lifts.tick(0, eye);
  const counts = new Map();
  lifts.group.traverseVisible((o) => {
    if (o.isInstancedMesh && o.count)
      counts.set(o.name, (counts.get(o.name) ?? 0) + o.count);
  });
  return counts;
}
test("the platforms of a station and their ramps are there from any distance", () => {
  for (const distance of [100, 290, 310, 900, 4000, 12000]) {
    const counts = seen(distance);
    assert.ok(counts.get("terminal base") >= 1, distance + " m");
    assert.ok(counts.get("terminal top") >= 1, distance + " m");
    assert.equal(counts.get("terminal ramp"), 2, distance + " m");
  }
});
test("two models of a part only overlap while one fades into the other", () => {
  const towers = (d) => {
    const counts = seen(d);
    return ["tower detail", "tower mid", "tower"].map(
      (name) => counts.get(name) ?? 0,
    );
  };
  const [near, middle, every] = towers(5000);
  assert.deepEqual([near, middle], [0, 0]);
  assert.deepEqual(towers(60), [every, 0, 0]);
  let both = 0;
  for (let d = 100; d < 2000; d += 10) {
    const drawn = towers(d),
      total = drawn.reduce((a, b) => a + b, 0);
    assert.ok(total >= every && total <= 2 * every, d + " m");
    if (total > every) both++;
  }
  // A swap without an overlap shows, and a long one draws everything twice.
  assert.ok(both >= 10 && both <= 60, both * 10 + " m with both");
});
test("a lift draws only what the camera sees, also after a turn in place", () => {
  const eye = camera.clone(),
    lifts = create([
      lift("quad", 4, {
        path: [
          [-2000, 0],
          [0, 0],
          [2000, 0],
        ],
      }),
    ]),
    view = new T.Frustum();
  eye.position.set(0, 60, 0);
  const look = (x) => {
    eye.lookAt(x, 20, 0);
    eye.updateMatrixWorld();
    view.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(
        eye.projectionMatrix,
        eye.matrixWorldInverse,
      ),
    );
    lifts.tick(0, eye, undefined, view);
    return positions(lifts.group).map(({ x }) => x);
  };
  const east = look(2000),
    west = look(-2000);
  assert.ok(east.length > 10 && Math.min(...east) > -200);
  assert.ok(west.length > 10 && Math.max(...west) < 200);
  assert.ok(Math.max(...east) > 1900 && Math.min(...west) < -1900);
});

// Cast through the finished meshes in model space, with the joints at rest.
function sample(kind, tier, origin, direction) {
  const body = geometry(kind, tier);
  const ray = new T.Raycaster(
    new T.Vector3(...origin),
    new T.Vector3(...direction),
  );
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const meshes = [new T.Mesh(body, material)];
  for (const j of body.userData.joints) {
    const mesh = new T.Mesh(j.shape, material);
    mesh.position.copy(j.origin);
    mesh.updateMatrixWorld();
    meshes.push(mesh);
  }
  const hit = ray.intersectObjects(meshes)[0];
  if (!hit) return null;
  const c = hit.object.geometry.attributes.color,
    i = hit.face.a;
  return {
    point: hit.point,
    color: new T.Color(c.getX(i), c.getY(i), c.getZ(i)),
    glass: c.getW(i) < 0,
  };
}
for (const tier of ["near", "mid", "far"]) {
  test("roof profile, dark loading lane and amber edge at tier " + tier, () => {
    for (const style of ["dome", "plain", "wedge", "flat"]) {
      const kind = "terminal-" + style;
      const above = (z) => sample(kind, tier, [-5, 10, z], [0, -1, 0]);
      const height = above(0).point.y;
      assert.ok(
        Math.abs(
          height - { dome: 4.72, plain: 3.84, wedge: 3.84, flat: 4.28 }[style],
        ) < 0.12,
        kind,
      );
      const deck = (z) => sample(kind, tier, [-5, -2, z], [0, -1, 0]).color;
      assert.ok(deck(3).b < 0.15, kind);
      assert.ok(deck(4.76).r > 0.8 && deck(4.76).b < 0.1, kind);
    }
  });
  test(
    "the bubble is a reflective visor open at the rear at tier " + tier,
    () => {
      for (const n of [4, 6, 8]) {
        const kind = "bubble-" + n;
        assert.ok(sample(kind, tier, [2, -1.72, 0.2], [-1, 0, 0])?.glass);
        assert.equal(sample(kind, tier, [0, -1.72, 0.2], [-1, 0, 0]), null);
      }
    },
  );
  test("each chair keeps a footrest below the seat at tier " + tier, () => {
    for (const n of [1, 2, 3, 4, 6, 8]) {
      const hit = [0, 0.17, 0.4, 0.55].some(
        (z) =>
          sample(
            "chair-" + n,
            tier,
            [2, n === 1 ? -3.18 : -3.25, z],
            [-1, 0, 0],
          )?.point.x > 0.45,
      );
      assert.ok(hit, n + " seats");
    }
  });
  test("tower sheaves have daylight between wheels at tier " + tier, () => {
    for (const kind of ["tower", "lattice"]) {
      const through = (x) =>
        sample(
          kind,
          tier,
          [x, kind === "tower" ? x * 0.24 - 0.14 : -0.12, 3.6],
          [0, 0, -1],
        );
      assert.ok(through(kind === "tower" ? 2.12 : 1.23), kind);
      assert.ok(
        (through(kind === "tower" ? 1.81 : 0.82)?.point.z ?? 0) < 2.87,
        kind,
      );
    }
  });
}
test("line models step down twice as the eye pulls back", () => {
  const scene = create([lift("bubble-6", 6)]);
  const eye = camera.clone();
  function cost(distance) {
    eye.position.set(160, 0, distance);
    scene.tick(0, eye);
    return each(scene.group, (m) =>
      m.name.startsWith("bubble-6") ? m.geometry.index.count : 0,
    ).reduce((a, b) => a + b, 0);
  }
  const hero = cost(60),
    middle = cost(550),
    distant = cost(5000);
  assert.ok(hero > middle && middle > distant && distant > 0);
});
