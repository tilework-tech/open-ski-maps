import * as T from "three";
import { machine, beacon } from "./astra/snowcat.js";
import { swap } from "./shader.js";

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
 if(vColor.r>.97 && vColor.g<.05 && vColor.b<.1) outgoingLight=vec3(1.8,.04,.02);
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
  // The reflector turns inside the lens on frames the fleet already draws.
  const reflector = new T.Vector2();
  amber.onBeforeCompile = (s) => {
    s.uniforms.reflector = { value: reflector };
    s.vertexShader =
      "uniform vec2 reflector;\nvarying float sweep;\n" +
      swap(
        s.vertexShader,
        "#include <begin_vertex>",
        "#include <begin_vertex>\nsweep=dot(position.xz,reflector);",
      );
    s.fragmentShader =
      "varying float sweep;\n" +
      swap(
        s.fragmentShader,
        "#include <opaque_fragment>",
        "outgoingLight*=.55+smoothstep(.05,.18,sweep);\n#include <opaque_fragment>",
      );
  };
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
    new T.InstancedMesh(beacon(), amber, capacity),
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
      const angle = (t * 2 * Math.PI) / 1100;
      reflector.set(Math.cos(angle), Math.sin(angle));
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
