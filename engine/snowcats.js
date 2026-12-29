import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "./compact.js";
import { swap } from "./shader.js";

function machine() {
  const parts = [],
    rubber = 0x171b2c,
    iron = 0x485069,
    red = 0xe74124,
    gold = 0xffad38;
  function part(hex, x, y, z, w, h, d, angle = 0, shape = new T.BoxGeometry()) {
    const g = shape
      .toNonIndexed()
      .scale(w, h, d)
      .rotateZ(angle)
      .translate(x, y, z);
    g.deleteAttribute("uv");
    const n = g.attributes.position.count,
      colors = new Float32Array(n * 3),
      c = new T.Color(hex);
    for (let i = 0; i < n; i++) c.toArray(colors, 3 * i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(g);
  }
  const wheel = () => new T.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2);
  part(iron, 0, 1, 0, 5, 0.6, 3);
  part(red, -1.45, 1.52, 0, 2.25, 0.7, 2.7);
  part(red, 1, 1.65, 0, 2.7, 0.92, 2.8);
  part(0x264567, 1, 2.59, 0, 2.24, 1.34, 2.64, -0.04);
  part(iron, 2.14, 2.62, 0, 0.11, 1.29, 0.084, 0.04);
  part(rubber, 2.37, 1.63, 0, 0.09, 0.42, 1.2);
  for (let i = -2; i <= 2; i++)
    part(iron, 2.43, 1.63, i * 0.22, 0.035, 0.32, 0.06);
  part(iron, 1, 3.19, 0, 2.66, 0.1, 3.03);
  part(red, 1, 3.33, 0, 2.64, 0.22, 3);
  part(iron, 0, 3.58, 0, 0.25, 0.4, 0.25);
  for (const s of [-1, 1]) {
    part(rubber, 0, 0.58, s * 1.65, 5.6, 1.1, 1.35);
    for (let i = -2; i <= 2; i++)
      part(iron, i, 0.56, s * 2.34, 0.44, 0.44, 0.12, 0, wheel());
    for (let i = -6; i <= 6; i++)
      part(iron, i * 0.43, 1.15, s * 1.65, 0.13, 0.12, 1.4);
    part(gold, -1.46, 1.61, 1.37 * s, 1.8, 0.12, 0.1);
    part(iron, -1.7, 2.18, 1.07 * s, 1.1, 0.1, 0.1);
    for (const x of [-2.2, -1.2])
      part(iron, x, 2.01, 1.07 * s, 0.09, 0.4, 0.09);
    part(red, -0.08, 2.55, s * 1.34, 0.16, 1.47, 0.12);
    part(iron, 2.12, 2.55, s * 1.34, 0.12, 1.44, 0.12, 0.09);
    part(0xfff3c6, 2.42, 1.91, s * 1, 0.14, 0.38, 0.55);
    part(iron, 3, 1, s * 1.1, 1.9, 0.21, 0.2, -0.21);
    part(iron, -3, 1, s * 1.1, 2, 0.24, 0.22, 0.24);
    part(red, 4, 0.9, s * 3.1, 1, 1.62, 0.13, -0.16);
  }
  // Cutting edge and the comb behind the rotary tiller.
  part(red, 3.7, 0.92, 0, 0.32, 1.65, 6.2, -0.18);
  part(0xc0cee1, 3.61, 0.18, 0, 0.32, 0.22, 6.25);
  part(rubber, -4, 0.45, 0, 0.42, 0.42, 6, 0, wheel());
  part(gold, -4, 0.85, 0, 1, 0.35, 6.1);
  for (let i = -9; i <= 9; i++)
    part(iron, -4.57, 0.24, i * 0.32, 0.46, 0.28, 0.14, 0.35);
  return compact(mergeGeometries(parts));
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
 if(vColor.r>.97 && vColor.g>.8) outgoingLight=vec3(5.,2.8,1.);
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
        pose.position.y += 0.4;
        b.sub(a);
        if (phase > span) b.negate();
        pose.rotation.set(
          0,
          -Math.atan2(b.z, b.x),
          Math.atan2(b.y, Math.hypot(b.x, b.z)),
          "YXZ",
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
