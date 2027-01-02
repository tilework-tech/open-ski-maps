import * as T from "three";
import { structures } from "../engine/structures.js";
window.check = async (slug) => {
  const scene = new T.Scene(),
    sun = new T.DirectionalLight(0xffffff, 1.8),
    ambient = new T.AmbientLight(0xffffff, 1.4);
  scene.add(sun, ambient);
  const glb = slug != "village",
    height = () => 0;
  const buildings = glb
    ? (
        await (await fetch("/mountains/" + slug + "/pack/lodges.json")).json()
      ).buildings.filter((x) => x.model)
    : [
        {
          height_m: 18,
          path: [
            [-20, -10],
            [-19, 10],
            [19, 10],
            [20, -10],
            [-20, -10],
          ],
        },
      ];
  const update = structures(scene, {
    height,
    roads: [],
    places: [],
    buildings,
    lodges: glb ? [] : [{ x: 0, z: 0 }],
    lodgeUrl: glb ? "/mountains/" + slug + "/pack/lodges.glb" : null,
  });
  if (
    glb &&
    !(await update.load({
      surface: height,
      signal: new AbortController().signal,
    }))
  )
    throw Error(slug);
  const light = (style = 1, diffuse = false) =>
    update({
      style,
      sky: { diffuse },
      layers: { places: true, weather: !diffuse },
    });
  light();
  scene.updateMatrixWorld();
  const buffers = new Set();
  let panes = 0,
    windowMesh;
  scene.traverse((o) => {
    if (o.isMesh) {
      for (const attr of [
        o.geometry.index,
        ...Object.values(o.geometry.attributes),
        o.instanceColor,
        o.instanceMatrix,
      ])
        if (attr) buffers.add(attr.array.buffer);
      panes += o.isInstancedMesh ? o.count : 0;
      if (o.isInstancedMesh) windowMesh ??= o;
    }
  });
  const bytes = [...buffers].reduce((n, b) => n + b.byteLength, 0);
  const renderer = new T.WebGLRenderer();
  renderer.setSize(65, 65);
  const camera = new T.OrthographicCamera(-0.2, 0.2, 0.2, -0.2, 0.005, 20),
    gl = renderer.getContext();
  const sample = (spot, dir) => {
    camera.position.copy(spot).addScaledVector(dir, 0.4);
    camera.lookAt(spot);
    renderer.render(scene, camera);
    const p = new Uint8Array(4);
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
    return [...p.slice(0, 3)];
  };
  const v = (x, y, z) => new T.Vector3(x, y, z);
  let surface;
  const center = glb
    ? scene.getObjectByName(buildings[0].model).position
    : v(0, 0, 0);
  for (let i = -16; i < 17; i++) {
    const hit = new T.Raycaster(
      center.clone().add(v(i, 100, 4)),
      v(0, -1, 0),
    ).intersectObjects(scene.children)[0];
    if (
      hit &&
      (!glb || hit.object.geometry.attributes.color?.getZ(hit.face.a) > 0.8)
    ) {
      surface = hit;
      break;
    }
  }
  const n = surface.face.normal
    .clone()
    .applyNormalMatrix(
      new T.Matrix3().getNormalMatrix(surface.object.matrixWorld),
    );
  const t = v(1, 0, 0).cross(n).normalize();
  const a = n.clone().addScaledVector(t, 0.75).normalize(),
    b = n.clone().addScaledVector(t, -0.75).normalize();
  sun.position.copy(a);
  const spot = surface.point;
  const mirror = sample(spot, b),
    away = sample(spot, a);
  light(3, true);
  const off = sample(spot, b);
  const m = new T.Matrix4();
  windowMesh.getMatrixAt(1, m);
  m.premultiply(windowMesh.matrixWorld);
  const pane = () =>
    sample(v(0.075, 0, 0.5).applyMatrix4(m), v(0, 0, 1).transformDirection(m));
  const w = pane();
  light(1, true);
  const day = pane();
  const delta = w.reduce((n, x, i) => n + Math.abs(x - day[i]), 0);
  const mean = (y) =>
    Array.from(
      { length: 200 },
      (_, i) =>
        sample(
          v((i % 25) * 0.32 + 5, y + Math.floor(i / 25) * 0.06, -10),
          v(0, 0, -1),
        )[0],
    ).reduce((a, b) => a + b) / 200;
  const contact = glb ? null : mean(0.08),
    upper = glb ? null : mean(1.5);
  renderer.dispose();
  return {
    w,
    day,
    panes,
    bytes,
    limit:
      { village: 20384, killington: 182762, snowbird: 244304 }[slug] -
      12 * panes,
    mirror,
    away,
    shine: mirror[0] - away[0],
    off,
    delta,
    contact,
    upper,
  };
};
