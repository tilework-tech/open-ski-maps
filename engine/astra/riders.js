import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "../compact.js";
import { matrices, paintAt } from "../instances.js";
import { swap } from "../shader.js";

const ink = 0x131d34,
  seam = 0x334363,
  snow = 0xe2f3ff,
  gold = 0xff9834,
  shell = 0xffffff;
const sides = [-1, 1];

// Metres, with forward along X. White fabric alone takes the jacket dye.
function shape(build) {
  const pieces = [];
  function add(g, c, x, y, z, tilt = 0, yaw = 0) {
    g.rotateZ(tilt).rotateY(yaw).translate(x, y, z);
    const n = g.attributes.position.count,
      rgb = new T.Color(c),
      colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) rgb.toArray(colors, i * 3);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(g);
  }
  const box = (x, y, z, ...args) => add(new T.BoxGeometry(x, y, z), ...args);
  const taper = (a, b, h, ...args) =>
    add(new T.CylinderGeometry(a, b, h, 8), ...args);
  build(box, taper, add);
  return compact(mergeGeometries(pieces));
}
function body(board) {
  return shape((box, taper, add) => {
    const yaw = board ? 1.13 : 0;
    taper(0.253, 0.198, 0.5, shell, 0.02, 0.29, 0, -0.08, yaw);
    taper(0.205, 0.216, 0.08, ink, 0, 0.058, 0, 0, yaw);
    taper(0.257, 0.248, 0.075, snow, 0.034, 0.405, 0, -0.08, yaw);
    taper(0.212, 0.263, 0.13, shell, -0.006, 0.535, 0, 0.07, yaw);
    taper(0.152, 0.168, 0.11, ink, 0.048, 0.596, 0, -0.12);
    add(
      new T.SphereGeometry(0.164, 10, 8).scale(1.06, 1, 0.93),
      ink,
      0.083,
      0.758,
      0,
    );
    add(
      new T.SphereGeometry(0.177, 10, 5, 0, Math.PI * 2, 0, 1.5),
      seam,
      0.077,
      0.762,
      0,
      -0.07,
    );
    box(0.196, 0.022, 0.287, ink, 0.188, 0.812, 0, -0.04);
    box(0.085, 0.103, 0.284, gold, 0.218, 0.746, 0, -0.15);
    box(0.023, 0.024, 0.215, 0xffedaa, 0.26, 0.77, -0.02, -0.15);
    for (const s of sides) {
      box(0.19, 0.047, 0.024, shell, 0.084, 0.742, s * 0.148);
      taper(
        0.091,
        0.073,
        0.302,
        shell,
        board ? s * 0.307 : 0.099,
        0.397,
        s * (board ? 0.074 : 0.256),
        board ? -s * 0.95 : 0.42,
      );
      taper(
        0.071,
        0.067,
        0.272,
        shell,
        board ? s * 0.51 : 0.269,
        board ? 0.237 : 0.215,
        s * (board ? 0.103 : 0.272),
        board ? -s * 1.02 : 1.14,
      );
      box(
        0.121,
        0.137,
        0.129,
        ink,
        board ? s * 0.635 : 0.407,
        board ? 0.168 : 0.164,
        s * (board ? 0.122 : 0.278),
      );
    }
  });
}
function deck(board) {
  return shape((box) => {
    for (const s of board ? [0] : sides) {
      const z = s * 0.14,
        w = board ? 0.32 : 0.096,
        yaw = s * 0.035;
      box(1.53, 0.042, w, ink, 0, 0.024, z, 0, yaw);
      box(1.42, 0.016, w * 0.92, shell, 0, 0.052, z, 0, yaw);
      for (const d of sides) {
        box(
          0.197,
          0.042,
          w,
          ink,
          d * 0.849,
          0.057,
          z - d * 0.849 * yaw,
          d * 0.34,
          yaw,
        );
        box(
          0.107,
          0.044,
          w * 0.95,
          gold,
          d * 0.898,
          0.083,
          z - d * 0.898 * yaw,
          d * 0.34,
          yaw,
        );
      }
      const x = board ? 0 : 0.02;
      if (!board) box(0.3, 0.125, 0.124, ink, x, 0.12, z);
    }
    if (board)
      for (const d of sides)
        box(0.278, 0.131, 0.14, ink, d * 0.275, 0.122, 0, 0, 1.27);
  });
}
function snowSpray() {
  return shape((box, taper, add) => {
    for (let j = 0; j < 16; j++) {
      const u = j / 16;
      add(
        new T.OctahedronGeometry(0.048 + 0.016 * Math.sin(j * 13)).scale(
          1.8,
          1,
          0.7,
        ),
        j % 3 ? snow : 0xb1d6f1,
        -0.49 - u * 1.32,
        0.04 +
          Math.sin(u * Math.PI) * (0.07 + 0.21 * Math.abs(Math.sin(j * 7))),
        0.18 + u * (0.31 + 0.2 * Math.sin(j * 5)),
        u * 0.5,
      );
    }
  });
}

/** Articulate a batch from its boot plane, keeping the two knees between hips and bindings. */
export function figures(scene, name, limit, downhill = false) {
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (s) => {
    s.vertexShader = swap(
      s.vertexShader,
      "#include <color_vertex>",
      `
 #include <color_vertex>
 if (color.r<.999||color.g<.999||color.b<.999) vColor.rgb=color.rgb;
 `,
    );
  };
  const meshes = [];
  function pool(label, g, n = limit) {
    const mesh = new T.InstancedMesh(g, material, n);
    mesh.name = name + " " + label;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0, new T.Color());
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    meshes.push(mesh);
    return mesh;
  }
  const torsos = [
      pool("torso", body(false)),
      pool("torso sideways", body(true)),
    ],
    legs = pool(
      "pants",
      shape((box, taper) => {
        taper(0.091, 0.073, 1.08, seam, 0, 0, 0);
        taper(0.09, 0.096, 0.17, ink, 0, 0.423, 0);
      }),
      limit * 4,
    ),
    gear = [pool("skis", deck(false)), pool("board", deck(true))],
    poles =
      downhill &&
      pool(
        "poles",
        shape((box, taper) => {
          for (const s of sides) {
            taper(0.012, 0.009, 1.19, ink, -0.02, 0.55, s * 0.314, -0.94);
            taper(0.043, 0.043, 0.018, ink, -0.426, 0.255, s * 0.314, -0.94);
          }
        }),
      ),
    spray = downhill && pool("spray", snowSpray());
  const part = new T.Object3D(),
    matrix = new T.Matrix4(),
    axis = new T.Vector3(0, 1, 0),
    joint = new T.Vector3(),
    end = new T.Vector3(),
    delta = new T.Vector3();
  function put(mesh, base, color) {
    part.updateMatrix();
    mesh.setMatrixAt(mesh.count, matrix.multiplyMatrices(base, part.matrix));
    paintAt(mesh, mesh.count++, color);
  }
  function link(base, color) {
    delta.subVectors(end, joint);
    part.position.copy(joint).addScaledVector(delta, 0.5);
    part.scale.set(1, delta.length(), 1);
    part.quaternion.setFromUnitVectors(axis, delta.normalize());
    put(legs, base, color);
    joint.copy(end);
  }
  /** `kit` and `grip` scale the skis or board and the poles, which come and go. */
  function draw(base, board, color, turn = 0, sit = 0, kit = 1, grip = 1) {
    if (torsos[0].count + torsos[1].count >= limit) return;
    const bend = Math.abs(turn),
      lean = -0.39 * turn;
    // Keep skis against the slope and balance the upper body against gravity.
    const balance = -0.82 * Math.atan2(base.elements[1], base.elements[5]);
    const hip = 0.825 - 0.096 * bend - 0.065 * sit,
      side = lean * 0.39;
    part.position.set(-0.061, hip, side);
    part.rotation.set(
      lean,
      -0.17 * turn,
      -0.19 - 0.17 * bend + 0.14 * sit + balance,
    );
    part.scale.setScalar(1);
    put(torsos[+(board && sit < 0.5)], base, color);
    part.rotation.set(0, 0, 0);
    const forward = 0.53 * sit;
    part.position.set(forward, 0, 0);
    if (kit > 0) {
      part.scale.setScalar(kit);
      part.rotation.set(0, board ? 0.19 * sit : 0, 0.095 * sit);
      put(gear[+board], base, color);
      part.scale.setScalar(1);
    }
    if (poles && !board && grip > 0) {
      part.scale.setScalar(grip);
      part.position.set(0.078 + 0.13 * bend, hip - 0.34, side);
      part.rotation.set(lean, 0, 0.035 + balance);
      put(poles, base, color);
      part.scale.setScalar(1);
    }
    if (spray && bend > 0.48) {
      part.position.set(0, 0.012, 0);
      part.rotation.set(0, 0, 0);
      const width = T.MathUtils.smoothstep(bend, 0.48, 0.95);
      part.scale.set(1, width, width);
      if (turn < 0) part.rotation.y = -0.78;
      put(spray, base, color);
    }
    for (const s of sides) {
      const spread = board ? 1 - sit : 0;
      joint.set(forward + spread * s * 0.275, 0.119, s * 0.14 * (1 - spread));
      end.set(
        0.165 + 0.081 * bend + 0.27 * sit + spread * s * 0.242,
        0.473 + 0.233 * sit - 0.05 * bend,
        s * 0.14 + side * 0.39,
      );
      link(base, color);
      end.set(
        -0.061 + spread * s * 0.112,
        hip,
        side + s * 0.109 * (1 - spread),
      );
      link(base, color);
    }
  }
  function clear() {
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      mesh.count = 0;
      mesh.visible = false;
    }
  }
  function finish() {
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      if (mesh.count) {
        mesh.visible = true;
        matrices(mesh);
      }
    }
  }
  return { draw, clear, finish, meshes };
}
