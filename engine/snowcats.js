import * as T from "three";
import { prop } from "./astra/prop.js";
import { swap } from "./shader.js";

function machine() {
  const { part, finish } = prop(),
    rubber = 0x171b2c,
    iron = 0x485069,
    red = 0xe74124,
    gold = 0xffad38;
  const wheel = () => new T.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2);
  part(iron, 0, 1, 0, 5, 0.6, 3);
  part(red, -1.45, 1.52, 0, 2.25, 0.7, 2.7);
  part(red, 1, 1.65, 0, 2.7, 0.92, 2.8);
  // Slanted windshield and wraparound cab, with a high reflected horizon.
  const cab = new T.BoxGeometry();
  const points = cab.attributes.position;
  for (let i = 0; i < points.count; i++) {
    if (points.getY(i) > 0) points.setX(i, points.getX(i) * 0.81 - 0.05);
  }
  cab.computeVertexNormals();
  part(0x315c7c, 1, 2.59, 0, 2.48, 1.34, 2.67, 0, cab);
  part(iron, 2.07, 2.62, 0, 0.11, 1.29, 0.084, 0.265);
  part(rubber, 2.37, 1.63, 0, 0.09, 0.42, 1.2);
  for (let i = -2; i <= 2; i++)
    part(iron, 2.43, 1.63, i * 0.22, 0.035, 0.32, 0.06);
  part(iron, 1, 3.19, 0, 2.66, 0.1, 3.03);
  part(red, 1, 3.33, 0, 2.64, 0.22, 3);
  part(iron, 0, 3.58, 0, 0.25, 0.4, 0.25);
  part(rubber, 1.95, 3.53, 0, 0.3, 0.27, 2.44);
  for (let i = -2; i <= 2; i++)
    part(0xffebbc, 2.12, 3.54, i * 0.45, 0.085, 0.16, 0.36);
  for (const s of [-1, 1]) {
    part(rubber, 0, 0.58, s * 1.65, 4.57, 1.1, 1.35);
    for (const x of [-2.27, 2.27])
      part(rubber, x, 0.58, s * 1.65, 0.55, 0.55, 1.35, 0, wheel());
    part(iron, 0, 0.55, s * 2.31, 4.58, 0.76, 0.055);
    for (let i = -2; i <= 2; i++) {
      part(0x242b42, i, 0.56, s * 2.36, 0.44, 0.44, 0.12, 0, wheel());
      part(0x8796a5, i, 0.56, s * 2.43, 0.16, 0.16, 0.06, 0, wheel());
    }
    for (let i = -5; i <= 5; i++)
      part(iron, i * 0.43, 1.15, s * 1.65, 0.13, 0.12, 1.4);
    part(gold, -1.46, 1.61, 1.37 * s, 1.8, 0.12, 0.1);
    part(iron, -1.7, 2.18, 1.07 * s, 1.1, 0.1, 0.1);
    for (const x of [-2.2, -1.2])
      part(iron, x, 2.01, 1.07 * s, 0.09, 0.4, 0.09);
    part(red, -0.18, 2.55, s * 1.34, 0.16, 1.47, 0.12, -0.08);
    part(iron, 0.54, 2.55, s * 1.35, 0.095, 1.4, 0.07);
    part(0x80afc2, 1.24, 2.98, s * 1.344, 1.3, 0.11, 0.024);
    part(iron, 1.81, 2.89, s * 1.54, 0.08, 0.08, 0.46);
    part(rubber, 1.81, 2.73, s * 1.76, 0.17, 0.42, 0.15);
    part(iron, 2.07, 2.55, s * 1.34, 0.12, 1.44, 0.12, 0.265);
    part(0xfff3c6, 2.42, 1.91, s * 1, 0.14, 0.38, 0.55);
    part(iron, 3, 1, s * 1.1, 1.9, 0.21, 0.2, -0.21);
    part(iron, -3, 1, s * 1.1, 2, 0.24, 0.22, 0.24);
    part(red, 4.02, 0.86, s * 2.99, 0.22, 1.49, 1.37, 0, undefined, s * 0.48);
    part(
      0xc0cee1,
      4.12,
      0.16,
      s * 2.95,
      0.32,
      0.2,
      1.42,
      0,
      undefined,
      s * 0.48,
    );
    part(gold, 4.32, 1.58, s * 3.53, 0.21, 0.18, 0.13);
    part(red, -4.27, 0.63, s * 2.89, 1.13, 0.92, 0.2);
    // Snow kicks out from the two outer ends of the comb.
    for (let j = 0; j < 8; j++) {
      const t = j / 8;
      part(
        j % 2 ? 0xaccbe5 : 0xe0eff7,
        -4.42 - 1.54 * t,
        0.25 +
          Math.sin(t * Math.PI) * (0.29 + 0.31 * Math.abs(Math.cos(7 * j))),
        s * (2.64 + t * 0.91 + 0.15 * Math.sin(j * 2)),
        0.26,
        0.14,
        0.13,
        t,
        new T.OctahedronGeometry(),
      );
    }
  }
  // Cutting edge and the comb behind the rotary tiller.
  part(red, 3.69, 0.98, 0, 0.2, 1.29, 4.92, 0.05);
  part(0xbd3527, 3.83, 0.41, 0, 0.25, 0.66, 4.94, 0.48);
  part(iron, 3.67, 1.89, 0, 0.11, 0.09, 4.92);
  for (let i = -3; i <= 3; i++)
    part(iron, 3.67, 1.72, i * 0.78, 0.09, 0.38, 0.075);
  part(0xc0cee1, 4, 0.15, 0, 0.32, 0.22, 5);
  part(rubber, -4, 0.45, 0, 0.42, 0.42, 6, 0, wheel());
  part(gold, -4, 0.85, 0, 1, 0.35, 6.1);
  for (let i = -9; i <= 9; i++)
    part(iron, -4.57, 0.24, i * 0.32, 0.46, 0.28, 0.14, 0.35);
  return finish();
}

// Sample by distance, not vertex number, and smooth the heading over a track length.
function route({ path }) {
  const points = path.map(([x, z]) => new T.Vector3(x, 0, z));
  const line = new T.CurvePath();
  for (let i = 1; i < points.length; i++)
    if (!points[i - 1].equals(points[i])) {
      const segment = new T.LineCurve3(points[i - 1], points[i]);
      segment.arcLengthDivisions = 1;
      line.add(segment);
    }
  return line;
}
export function snowcats(scene, height) {
  const capacity = 4,
    group = new T.Group();
  scene.add(group);
  const body = new T.MeshLambertMaterial({ vertexColors: true });
  body.onBeforeCompile = (s) => {
    s.fragmentShader = swap(
      s.fragmentShader,
      "#include <opaque_fragment>",
      `
 if(vColor.r>.97 && vColor.g>.8) outgoingLight=vec3(4.5,2.3,.75);
 #include <opaque_fragment>
 `,
    );
  };
  const amber = new T.MeshBasicMaterial(),
    beam = new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      color: 0xffc46b,
    });
  beam.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec2 beamUV;\n" +
      swap(
        s.vertexShader,
        "#include <begin_vertex>",
        "#include <begin_vertex>\nbeamUV=uv;",
      );
    s.fragmentShader =
      "varying vec2 beamUV;\n" +
      swap(
        s.fragmentShader,
        "#include <opaque_fragment>",
        `
 vec2 q=beamUV-.5;
 float fade=1.-smoothstep(.0,.5,length(q));
 diffuseColor.a=.65*fade*fade;
 #include <opaque_fragment>`,
      );
  };
  const meshes = [
    new T.InstancedMesh(machine(), body, capacity),
    new T.InstancedMesh(
      new T.CylinderGeometry(0.31, 0.32, 0.42, 8).translate(0, 3.95, 0),
      amber,
      capacity,
    ),
    new T.InstancedMesh(
      new T.PlaneGeometry(22, 11).rotateX(-Math.PI / 2).translate(10, 0.55, 0),
      beam,
      capacity,
    ),
  ];
  group.add(...meshes);
  const flashing = (t) => t % 1100 < 320;
  const pose = new T.Object3D(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    at = new T.Vector3();
  pose.scale.setScalar(1.9);
  function sample(line, d, p) {
    line.getPoint(d / line.getLength(), p);
    p.y = height(p.x, p.z);
  }
  let routes,
    lines = [],
    last;
  return {
    get visible() {
      return group.visible;
    },
    update(runs, on) {
      if (routes === (on ? runs : null)) return;
      routes = on ? runs : null;
      lines = on
        ? runs
            .map(route)
            .filter((l) => l.curves.length && l.getLength() > 40)
            .sort((a, b) => b.getLength() - a.getLength())
            .slice(0, capacity)
        : [];
      group.visible = lines.length > 0;
      for (const m of meshes) m.count = lines.length;
      last = undefined;
    },
    tick(t, eye, focal) {
      if (!group.visible || t === last) return false;
      // At overview scale the vehicles move much less than a pixel per frame.
      if (
        focal &&
        last !== undefined &&
        flashing(t) === flashing(last) &&
        lines.every(
          (_, i) =>
            at
              .fromArray(meshes[0].instanceMatrix.array, 16 * i + 12)
              .distanceToSquared(eye) >
            ((t - last) * 0.003 * focal * 4) ** 2,
        )
      )
        return false;
      last = t;
      amber.color.setRGB(
        ...(flashing(t) ? [3.7, 0.62, 0.002] : [0.38, 0.052, 0.002]),
      );
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i],
          span = line.getLength() - 22,
          phase = (t * 0.003 + span * (0.35 + i * 0.52)) % (2 * span),
          d = 11 + Math.min(phase, 2 * span - phase);
        sample(line, d - 6, a);
        sample(line, d + 6, b);
        sample(line, d, at);
        pose.position.copy(at);
        pose.position.y += 0.09;
        b.sub(a);
        if (phase > span) b.negate();
        const yaw = -Math.atan2(b.z, b.x),
          pitch = Math.atan2(b.y, Math.hypot(b.x, b.z));
        // The track centres are just over six metres apart at map scale.
        const dx = 3 * Math.sin(yaw),
          dz = 3 * Math.cos(yaw);
        const cross =
          (height(at.x + dx, at.z + dz) - height(at.x - dx, at.z - dz)) / 6;
        pose.rotation.set(
          -Math.atan(cross * Math.cos(pitch)),
          yaw,
          pitch,
          "YZX",
        );
        pose.updateMatrix();
        for (const m of meshes) m.setMatrixAt(i, pose.matrix);
      }
      for (const m of meshes) {
        m.instanceMatrix.needsUpdate = true;
        m.boundingSphere = null;
        m.boundingBox = null;
      }
      return true;
    },
  };
}
