// Run in isolation so other tests and reporters cannot contribute allocations.
import { load } from "./packs.mjs";
import { corduroy } from "../engine/grooming.js";
import { mountain } from "../engine/minigame/mountain.js";
import { simulate } from "../engine/minigame/physics.js";
import {
  Scene,
  Mesh,
  Float32BufferAttribute,
  InstancedMesh,
  BoxGeometry,
  MeshBasicMaterial,
} from "three";
import { DETAIL } from "../engine/pack.js";

const pack = load("killington"),
  snow = corduroy(pack),
  { x, z } = pack.summit;
snow.update(false);
snow.focus({ x, y: pack.height(x, z), z }, { x, z });
const scene = new Scene();
const bridge = new Mesh();
bridge.name = "Ski bridges";
const y = pack.height(x, z) - 100;
bridge.geometry.setAttribute(
  "ends",
  new Float32BufferAttribute([x - 20, z, x + 20, z], 4),
);
bridge.geometry.setAttribute(
  "turn",
  new Float32BufferAttribute([y, y, y, 0], 4),
);
bridge.geometry.setAttribute(
  "run",
  new Float32BufferAttribute([0, 40, y, y], 4),
);
const ramp = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 1);
ramp.name = "takeoff";
scene.add(bridge, ramp);
let upload;
const terrain = mountain({
  pack,
  scene,
  land: {
    snow,
    fine: {
      observe(fn) {
        upload = fn;
        return {
          count: 1,
          disc: { x, y: z, z: 500 },
          share: (d) => Math.min(1, (500 - d) / 50),
        };
      },
    },
    forest: { places: new Float32Array(4), blocks: [{ start: 0, trees: 1 }] },
  },
  state: { layers: { trees: true }, previous: false },
});
upload(0, 0, new Int16Array(DETAIL.tile ** 2).fill(21));
const input = { turn: 0, tuck: true, jump: false, brake: false };
const s = simulate(terrain, x, z);
function travel() {
  for (let i = 0; i < 20000; i++) {
    // Repeat the same patch of terrain instead of idling at the map edge.
    if ((i & 255) === 0) {
      s.x = x;
      s.z = z;
    }
    input.turn = i & 64 ? 0.4 : -0.4;
    s.advance(1 / 60, input);
    s.contact();
  }
}
for (let i = 0; i < 10; i++) {
  travel();
  global.gc();
}
if (s.edge || !(s.speed > 0) || !Number.isFinite(s.y))
  throw Error("Ride did not advance");
