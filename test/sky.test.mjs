import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { skyWindow } from "../engine/sky.js";

const screens = [
  ["a laptop", { fov: 36, aspect: 1.6 }],
  ["a wide screen", { fov: 36, aspect: 21 / 9 }],
  ["a phone", { fov: 53, aspect: 390 / 844, narrow: true }],
];
const degrees = (n) => (n * Math.PI) / 180;
/** Where a point of the painting is on the screen, from the top left as shares. */
const onScreen = ([across, up], { x, y, w, h }) => [
  (across - x) / w,
  1 - (up - y) / h,
];
/** A camera at this tilt, and the place of the horizon on its screen. */
function horizonAt(fov, aspect, tilt) {
  const camera = new PerspectiveCamera(fov, aspect, 1, 1e7);
  camera.lookAt(0, -Math.sin(degrees(tilt)), -Math.cos(degrees(tilt)));
  camera.updateMatrixWorld();
  return 0.5 - new Vector3(0, 0, -1e6).project(camera).y / 2;
}

for (const [name, { fov, aspect, narrow }] of screens) {
  const at = (tilt, turn = 0) =>
    skyWindow({ fov, aspect, narrow, turn, slope: Math.tan(degrees(tilt)) });
  test(`the sky keeps its size and moves with the horizon on ${name}`, () => {
    const points = [
        [0.6, 0.55],
        [0.7, 0.55],
        [0.6, 0.9],
      ],
      show = (tilt) => points.map((p) => onScreen(p, at(tilt))),
      level = show(3);
    for (const tilt of [8, 17, 25, 40]) {
      const fell = horizonAt(fov, aspect, tilt) - horizonAt(fov, aspect, 3);
      show(tilt).forEach(([x, y], i) => {
        assert.ok(Math.abs(x - level[i][0]) < 1e-9, `${tilt}° moves sideways`);
        assert.ok(
          Math.abs(y - level[i][1] - fell) < 1e-6,
          `${tilt}° moves by ${y - level[i][1]} and the horizon by ${fell}`,
        );
      });
    }
  });
  test(`the moon is inside the frame on ${name} until the view tilts down`, () => {
    for (const tilt of [3, 10, 16]) {
      const [x, y] = onScreen([0.663, 0.55], at(tilt));
      assert.ok(x > 0.5 && x < 0.9, `${tilt}° ${x}`);
      assert.ok(y > 0.05 && y < 0.6, `${tilt}° ${y}`);
    }
    assert.ok(onScreen([0.663, 0.55], at(40))[1] < 0, "it leaves over the top");
  });
}
test("the sky follows the horizon of a camera that widens its view", () => {
  const screen = { fov: 36, aspect: 1.6, turn: 0 },
    place = (tilt, fov) => {
      const slope = Math.tan(degrees(tilt)),
        view = 2 * Math.tan(degrees(fov / 2));
      return onScreen([0.6, 0.55], skyWindow({ ...screen, slope, view }));
    };
  // A skier sees more than the map does, and now and then looks up.
  for (const fov of [54, 67, 79])
    for (const tilt of [-6, 0, 12, 24]) {
      const sky = place(tilt, fov)[1] - place(0, fov)[1],
        horizon = horizonAt(fov, 1.6, tilt) - horizonAt(fov, 1.6, 0);
      assert.ok(Math.abs(sky - horizon) < 1e-6, `${fov}° ${tilt}°`);
    }
});
test("looking straight down leaves numbers that a GPU can use", () => {
  for (const slope of [1e3, 1e6, Infinity]) {
    const view = { fov: 36, aspect: 1.6, slope, turn: -0.7 },
      { x, y, w, h } = skyWindow(view);
    for (const n of [x, y, w, h]) assert.ok(Math.abs(n) < 100, `${n}`);
    assert.ok(y + h < 0, "only haze is left");
  }
});
