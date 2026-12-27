import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { landscape } from "./terrain.js";
import { structures } from "./structures.js";
import { paint } from "./sky.js";
import { createLifts } from "./lifts.js";
import { frameFeature } from "./navigation.js";
import { disposeModels } from "./astra/models.js";
import { EXAGGERATION, clamp } from "./pack.js";

/** The WebGL scene: terrain, forest, buildings, lifts and the camera. */
export function world(canvas, context, state, place, pack, ui) {
  const { radius, height } = pack,
    { cameras, name, brand } = pack.mountain,
    { signal } = ui;
  // Everything is framed from the side the opening view looks from.
  const [heroX, , heroZ] = cameras[0].eye,
    hero = new T.Vector3(heroX, 0, heroZ).normalize();
  const roof =
    (Math.max(
      ...pack.lifts
        .concat(pack.trails)
        .flatMap((f) => f.path.map((p) => height(...p))),
    ) || 0) + 250;
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: false,
    antialias: false,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(36, 1, 4, 34000),
    orbit = new OrbitControls(cam, canvas);
  orbit.minDistance = 42;
  orbit.maxDistance = 16500;
  orbit.maxPolarAngle = Math.PI * 0.485;
  orbit.screenSpacePanning = false;
  orbit.rotateSpeed = 0.54;
  const light = new T.DirectionalLight(0xffffff, Math.PI * 1.23);
  light.shadow.mapSize.set(2048, 2048);
  light.castShadow = true;
  Object.assign(light.shadow.camera, {
    left: -3150,
    right: 3150,
    bottom: -3150,
    top: 3150,
    near: 5,
    far: 15000,
  });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias = 2.3;
  light.shadow.bias = -0.00023;
  scene.add(light, new T.AmbientLight(0xffdfec, 1.45));
  const land = landscape(scene, pack),
    updateProps = structures(scene, pack);
  const transport = new T.Scene(),
    lifts = createLifts(transport, pack.lifts, height, {
      brand: name,
      accent: brand?.accent,
    });
  const keyLight = new T.DirectionalLight(0xffffff, 2.1),
    ambient = new T.AmbientLight(0xffeed9, 1.9);
  transport.add(keyLight, ambient);
  function updateLifts() {
    lifts.update({
      visible: state.layers.lifts,
      paused: state.paused,
      night: state.style === 3,
      highlight: state.highlight,
      closed: (f) => pack.ops.closed(f, state.previous),
      wait: (f) => pack.ops.wait(f, state.previous),
    });
  }
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  const rt = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
  });
  const bloom = new UnrealBloomPass(new T.Vector2(64, 64), 0.46, 0.4, 1.45);
  const output = new OutputPass();
  output.renderToScreen = true;
  // Reuse terrain color and depth while only the carriers are moving.
  output.uniforms.groundDepth = { value: rt.depthTexture };
  output.material.glslVersion = T.GLSL3;
  output.material.vertexShader =
    "#define attribute in\n#define varying out\n" +
    output.material.vertexShader;
  output.material.fragmentShader =
    "#define varying in\n#define texture2D texture\nout highp vec4 fragColor;\n#define gl_FragColor fragColor\nuniform highp sampler2D groundDepth;\n" +
    output.material.fragmentShader.replace(
      /void main\s*\(\s*\)\s*\{/,
      "$&\n gl_FragDepth=texture2D(groundDepth,vUv).r;",
    );
  function composite() {
    output.render(renderer, null, rt);
    if (!state.layers.lifts) return;
    renderer.autoClear = false;
    renderer.render(transport, cam);
    renderer.autoClear = true;
  }
  const sky = document.createElement("canvas");
  sky.width = 4350;
  sky.height = 750;
  const tex = new T.CanvasTexture(sky);
  tex.colorSpace = T.SRGBColorSpace;
  scene.background = tex;
  scene.backgroundIntensity = 1.29;
  let navigating = false;
  let w,
    h,
    dirty = true,
    flight = null,
    style = -1,
    shadowKey = "";
  const ray = new T.Raycaster(),
    v = new T.Vector3(),
    pointer = new T.Vector2();
  // Keep projected routes behind intervening terrain.
  function blocked(l) {
    const d = cam.position,
      dx = d.x - l.x,
      dz = d.z - l.z,
      dy = d.y - l.y;
    const steps = Math.ceil(Math.hypot(dx, dz) / 45);
    for (let n = 1; n < steps; n++) {
      const t = n / steps,
        y = l.y + dy * t;
      if (y > roof && dy > 0) break;
      const x = l.x + t * dx,
        z = l.z + t * dz;
      if (Math.max(Math.abs(x), Math.abs(z)) > radius) break;
      if (height(x, z) > y + 8) return true;
    }
    return false;
  }
  function draw() {
    const floor = height(cam.position.x, cam.position.z) + 20;
    if (cam.position.y < floor) {
      cam.position.y = floor;
      cam.lookAt(orbit.target);
    }
    cam.updateMatrixWorld();
    const pitch = Math.PI / 2 - orbit.getPolarAngle();
    const horizon =
      0.5 - (Math.tan(pitch) * 0.5) / Math.tan((cam.fov * Math.PI) / 360);
    const f = Math.max(0.28, horizon + 0.2);
    const span = Math.min(1, ((w / h / f) * 750) / 4350);
    const delta = Math.sin(
      orbit.getAzimuthalAngle() - Math.atan2(heroX, heroZ),
    );
    tex.repeat.set(span, 1 / f);
    tex.offset.set(
      0.663 * (1 - span) +
        delta * (1 - span) * 0.3 -
        (w < 700 ? -0.035 : 0.062) * span,
      1 - 1 / f,
    );
    const moving =
      !!(flight || navigating || keys.size) && !renderer.shadowMap.needsUpdate;
    land.detail(cam);
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    if (!moving && hdr && state.style !== 1) bloom.render(renderer, null, rt);
    composite();
    place(
      (l) => {
        v.set(l.x, l.y + (l.offset ?? 20), l.z).project(cam);
        return [
          (0.5 + v.x / 2) * w,
          (0.5 - v.y / 2) * h,
          v.z > 1 ||
            v.z < 0 ||
            (l.terrainCheck &&
              Math.abs(v.x) < 1.15 &&
              Math.abs(v.y) < 1.15 &&
              blocked(l)),
        ];
      },
      orbit.getAzimuthalAngle(),
      lifts.paths,
      cam.position.distanceTo(orbit.target),
    );
  }
  function render(t) {
    if (keys.size) {
      const dt = Math.min(0.05, (t - lastPan) * 0.001);
      const direction = cam.getWorldDirection(new T.Vector3());
      direction.y = 0;
      direction.normalize();
      const step = direction
        .clone()
        .multiplyScalar(+keys.has("w") - keys.has("s"))
        .addScaledVector(
          direction.cross(cam.up),
          +keys.has("d") - keys.has("a"),
        );
      step.multiplyScalar(dt * orbit.getDistance() * 0.56);
      cam.position.add(step);
      orbit.target.add(step);
      follow();
      orbit.update();
      dirty = true;
    }
    lastPan = t;
    if (flight) {
      const frac = clamp((t - flight.t) / 750),
        p = frac * frac * (3 - 2 * frac);
      orbit.target.lerpVectors(flight.a, flight.b, p);
      cam.position.lerpVectors(flight.c, flight.d, p);
      cam.position.y = Math.max(
        cam.position.y,
        height(cam.position.x, cam.position.z) + 150 * Math.sin(p * Math.PI),
      );
      orbit.update();
      dirty = true;
      if (frac >= 1) flight = null;
    }
    const changed = lifts.tick(t, cam);
    if (dirty) {
      dirty = false;
      draw();
    } else if (changed) composite();
    frame = requestAnimationFrame(render);
  }
  function update() {
    const a = state.sky;
    const fogColor = [0xcb948a, 0xbccddd, 0xaa7aab, 0x27385f][a.style];
    scene.fog = transport.fog = a.fogDensity
      ? new T.FogExp2(fogColor, a.fogDensity)
      : null;
    land.update(state);
    updateProps(state);
    updateLifts();
    light.position.set(
      ...[
        [-5800, 3900, -2350],
        [4500, 6700, -2250],
        [-5100, 2800, 1400],
        [-5800, 4100, -2350],
      ][state.style],
    );
    if (a.time === "Morning") light.position.set(5900, 2480, 3290);
    if (state.auto) {
      const source = state.style === 3 ? state.sky.moon : state.sky.sun;
      const alt = (Math.max(14, source.alt) * Math.PI) / 180,
        az = (source.az * Math.PI) / 180;
      light.position
        .set(
          Math.sin(az) * Math.cos(alt),
          Math.sin(alt),
          -Math.cos(az) * Math.cos(alt),
        )
        .multiplyScalar(7200);
    }
    keyLight.position.copy(light.position);
    const night = state.style === 3;
    ambient.color.setHex(night ? 0x93afff : 0xffeed9);
    keyLight.color.setHex(night ? 0xaccaff : 0xffffff);
    keyLight.intensity = (night ? 1.45 : 2.1) * (1 - a.cloudiness * 0.39);
    light.intensity =
      Math.PI *
      (1 - a.cloudiness * 0.49) *
      (night && state.auto ? 0.83 + 0.34 * state.sky.moon.illumination : 1.23);
    scene.children
      .find((o) => o.isAmbientLight)
      .color.setHex(night ? 0x5371b0 : 0xffdfec);
    light.color.setHex(
      night ? 0xf0f6ff : a.time === "Morning" ? 0xffd9b8 : 0xffffff,
    );
    const key = [
      state.auto,
      light.position.x,
      state.style,
      state.layers.trees,
      state.layers.places,
    ].join();
    if (shadowKey !== key) {
      renderer.shadowMap.needsUpdate = true;
      shadowKey = key;
    }
    const appearance = [a.time, a.weather, a.cloudiness].join();
    if (appearance !== style) {
      paint(sky, state.style, false, a);
      tex.needsUpdate = true;
      style = appearance;
    }
    dirty = true;
  }
  function move(target, pos, instant = false) {
    if (instant || ui.still()) {
      flight = null;
      orbit.target.copy(target);
      cam.position.copy(pos);
      orbit.update();
      dirty = true;
    } else
      flight = {
        a: orbit.target.clone(),
        b: target,
        c: cam.position.clone(),
        d: pos,
        t: performance.now(),
      };
  }
  function camera(i, instant = false) {
    const narrow = w / h < 0.86,
      view = cameras[i],
      own = (narrow && view.narrow) || {};
    const [x, z] = own.target ?? view.target,
      level = own.elevation_m ?? view.elevation_m,
      eye = own.eye ?? view.eye;
    const focus = new T.Vector3(
      x,
      level === undefined ? height(x, z) : (level - pack.datum) * EXAGGERATION,
      z,
    );
    const back = narrow ? (own.scale ?? 1.32) : Math.max(1, 1.48 / cam.aspect);
    move(
      focus,
      focus.clone().add(new T.Vector3(...eye).multiplyScalar(back)),
      instant,
    );
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    cam.aspect = w / h;
    cam.fov = w / h < 0.86 ? 53 : 36;
    cam.updateProjectionMatrix();
    const ratio = Math.min(
      1.5,
      Math.max(1, devicePixelRatio),
      Math.sqrt(2150000 / (w * h)),
    );
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    rt.setSize(canvas.width, canvas.height);
    bloom.setSize(canvas.width * 0.56, canvas.height * 0.56);
    dirty = true;
  }
  let frame,
    lastPan = performance.now(),
    panAnchor;
  const keys = new Set();
  const key = (e) =>
    ({ arrowup: "w", arrowdown: "s", arrowleft: "a", arrowright: "d" })[
      e.key.toLowerCase()
    ] || e.key.toLowerCase();
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        ui.typing(e) ||
        !ui.listening() ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        !["w", "s", "a", "d"].includes(key(e))
      )
        return;
      e.preventDefault();
      flight = null;
      keys.add(key(e));
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (e) => {
      keys.delete(key(e));
      dirty = true;
    },
    { signal },
  );
  window.addEventListener(
    "blur",
    () => {
      keys.clear();
      dirty = true;
    },
    { signal },
  );
  function follow() {
    const a = orbit.target;
    const x = clamp(a.x, 5 - radius, radius - 5),
      z = clamp(a.z, 5 - radius, radius - 5);
    const delta = new T.Vector3(x, height(x, z) + 9, z).sub(a);
    cam.position.add(delta);
    a.add(delta);
    cam.lookAt(a);
  }
  orbit.addEventListener("change", () => {
    if (
      navigating &&
      panAnchor &&
      (panAnchor.x !== orbit.target.x || panAnchor.z !== orbit.target.z)
    ) {
      follow();
      panAnchor.copy(orbit.target);
    }
    dirty = true;
  });
  orbit.addEventListener("start", () => {
    flight = null;
    navigating = true;
    panAnchor = orbit.target.clone();
  });
  orbit.addEventListener("end", () => {
    navigating = false;
    dirty = true;
    orbit.update();
  });
  function pivot(x, z) {
    const next = new T.Vector3(x, height(x, z) + 9, z);
    move(next, cam.position.clone().sub(orbit.target).add(next));
  }
  let lastTap;
  canvas.addEventListener("pointerup", (e) => {
    if (e.button !== 0) return;
    if (
      lastTap &&
      e.timeStamp - lastTap.timeStamp < 350 &&
      Math.hypot(e.clientX - lastTap.clientX, e.clientY - lastTap.clientY) < 16
    ) {
      const point = pick(...ui.local(e));
      if (point) pivot(...point);
      lastTap = null;
    } else lastTap = e;
  });
  function inset(active, shift = 0.115) {
    if (!active && !cam.view?.enabled) return;
    if (active && w / h < 0.86) cam.setViewOffset(w, h, 0, h * shift, w, h);
    else cam.clearViewOffset();
    dirty = true;
  }
  function jump(f, action, withCard = true) {
    inset(withCard);
    if (withCard && w / h >= 0.86)
      cam.setViewOffset(
        w,
        h,
        -Math.min(140, w * 0.12),
        action === "Full" ? h * 0.035 : 0,
        w,
        h,
      );
    move(...frameFeature(f, action, height, cam));
  }
  function lodge(f) {
    inset(true);
    const target = new T.Vector3(f.x, height(f.x, f.z) + 12, f.z);
    const offset = f.view
      ? new T.Vector3(...f.view)
      : hero.clone().multiplyScalar(294).setY(184);
    move(target, target.clone().add(offset));
  }
  function zoom(factor) {
    const offset = cam.position.clone().sub(orbit.target);
    offset.setLength(clamp(offset.length() * factor, 42, 16500));
    const end = offset.add(orbit.target);
    end.y = Math.max(end.y, height(end.x, end.z) + 20);
    move(orbit.target.clone(), end);
  }
  function north() {
    const diff = cam.position.clone().sub(orbit.target);
    move(
      orbit.target.clone(),
      orbit.target
        .clone()
        .add(new T.Vector3(0, diff.y, Math.hypot(diff.x, diff.z))),
    );
  }
  function pick(x, y) {
    pointer.set((2 * x) / w - 1, 1 - (2 * y) / h);
    ray.setFromCamera(pointer, cam);
    const r = ray.ray;
    for (let t = 4; t <= 22000; t += 16) {
      r.at(t, v);
      if (Math.max(Math.abs(v.x), Math.abs(v.z)) > radius) continue;
      if (v.y > height(v.x, v.z)) continue;
      let low = t - 16,
        high = t;
      for (let k = 0; k < 8; k++) {
        const mid = (low + high) * 0.5;
        r.at(mid, v);
        if (v.y > height(v.x, v.z)) low = mid;
        else high = mid;
      }
      return [v.x, v.z];
    }
  }
  resize();
  update();
  camera(0, true);
  frame = requestAnimationFrame(render);
  function focus(x, z, near) {
    const a = new T.Vector3(x, height(x, z) + (near ? 24 : 12), z);
    move(
      a,
      a
        .clone()
        .add(
          near
            ? new T.Vector3(104, 43, -18)
            : hero.clone().multiplyScalar(781).setY(480),
        ),
    );
  }
  return {
    jump,
    lodge,
    inset,
    update,
    camera,
    zoom,
    north,
    pick,
    resize,
    focus,
    updateLifts,
    dispose() {
      cancelAnimationFrame(frame);
      orbit.dispose();
      for (const root of [scene, transport])
        root.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
          o.shadow?.dispose();
          if (o.isInstancedMesh) o.dispose();
        });
      land.dispose();
      disposeModels();
      for (const item of [rt, bloom, output, tex]) item.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
