import * as T from "three";
import { EXAGGERATION as scale } from "../pack.js";
import { origin, mountain } from "./mountain.js";
import { simulate } from "./physics.js";
import { rider } from "./rider.js";
import { effects, wind } from "./effects.js";
import { controls } from "./controls.js";

export function start(context) {
  const { cam, orbit, scene, ui, state, board, light } = context,
    [x, z] = origin(context),
    terrain = mountain(context),
    s = simulate(terrain, x, z, board),
    saved = cam.clone(),
    target = orbit.target.clone(),
    root = new T.Group(),
    pose = rider(root, light),
    snow = effects(root, terrain.ground, light),
    input = controls(context, s, reset),
    sound = wind();
  orbit.enabled = false;
  cam.clearViewOffset();
  cam.near = 0.1;
  root.traverse((o) => {
    if (o.material && !o.material.name.startsWith("Downhill"))
      o.material.name = "Downhill" + o.material.name;
  });
  scene.add(root);
  let heading, pitch, range, bank, view, elapsed, compression, lift;
  const focus = new T.Vector3();
  function reset() {
    s.reset();
    snow.clear();
    view = null;
  }
  function camera(dt) {
    const snap = view !== input.first,
      still = ui.still();
    view = input.first;
    const follow = snap ? 1 : 1 - Math.exp(-dt * (view ? 12 : 6));
    if (snap) {
      heading = s.heading;
      range = 5;
      compression = lift = bank = 0;
      pitch = 0;
    }
    const change = s.heading - heading;
    heading += Math.atan2(Math.sin(change), Math.cos(change)) * follow;
    const dx = -Math.sin(heading),
      dz = Math.cos(heading),
      speed = Math.min(1, s.speed / 26),
      boost = still ? 0 : speed * speed * (3 - 2 * speed),
      y = s.y * scale,
      look = 8 + speed * 7,
      grade = (terrain.ground(s.x + dx * look, s.z + dz * look) - y) / look;
    pitch += (Math.atan(grade) - pitch) * follow;
    range +=
      ((view ? 0 : cam.aspect < 0.85 ? 5.35 : 4.85) +
        boost * (view ? 0 : 1.3) -
        range) *
      follow;
    if (still) bank = compression = 0;
    else {
      bank += (s.lean * boost * (view ? 0.042 : 0.066) - bank) * follow;
      compression +=
        (s.impact - compression) *
        (1 - Math.exp(-dt * (s.impact > compression ? 24 : 10)));
    }
    const horizontal = range * Math.cos(pitch);
    const px = s.x - dx * horizontal,
      pz = s.z - dz * horizontal;
    const desired =
      y +
      (view ? 1.58 : 2.12) -
      range * Math.sin(pitch) -
      compression * (view ? 0.14 : 0.24);
    let floor = terrain.ground(px, pz) + 1.3;
    if (!view)
      for (let i = 1; i < 14; i++) {
        const t = i / 14;
        floor = Math.max(
          floor,
          y +
            1 +
            (terrain.ground(
              s.x - dx * horizontal * t,
              s.z - dz * horizontal * t,
            ) +
              0.45 -
              y -
              1) /
              t,
        );
      }
    // Clear a crest immediately, release the additional height gently.
    lift = Math.max(floor - desired, lift * (1 - follow));
    const eye = desired + lift;
    cam.position.set(px, eye, pz);
    orbit.target.set(s.x, y, s.z);
    if (view)
      focus.set(
        s.x + dx * look,
        eye + Math.tan(pitch) * look + 0.6,
        s.z + dz * look,
      );
    else focus.set(s.x, y + 1.13 + 0.42 / Math.cos(pitch), s.z);
    cam.lookAt(focus);
    cam.rotateZ(bank);
    cam.fov +=
      ((cam.aspect < 0.85 ? 69 : 54) + boost * 6 + (view ? 12 : 0) - cam.fov) *
      follow;
    cam.updateProjectionMatrix();
  }
  return {
    frame(dt) {
      dt = document.hidden ? 0 : Math.max(0, Math.min(0.2, dt));
      s.advance(dt, input);
      camera(dt);
      elapsed = dt;
      sound?.pass(s.whoosh);
    },
    // The current survey window and park instances are ready now.
    draw() {
      const previousY = s.y;
      s.contact();
      if (s.y !== previousY) camera(0);
      pose(s, input, input.first, state.sky.light);
      snow.frame(
        s,
        elapsed,
        state.sky.light === 3,
        input.first,
        state.sky.light === 2 || state.sky.light === 0,
      );
      input.update(elapsed);
    },
    dispose() {
      sound?.dispose();
      input.dispose();
      terrain.dispose();
      root.removeFromParent();
      const released = new Set();
      root.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        for (const resource of [o.geometry, o.material, o.material?.map]) {
          if (resource && !released.has(resource)) {
            resource.dispose();
            released.add(resource);
          }
        }
      });
      const aspect = cam.aspect;
      cam.copy(saved);
      if (aspect !== saved.aspect) {
        cam.aspect = aspect;
        cam.fov = aspect < 0.86 ? 53 : 36;
        cam.updateProjectionMatrix();
      }
      orbit.target.copy(target);
      orbit.enabled = true;
    },
  };
}
