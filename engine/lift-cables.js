import * as T from "three";
import { swap } from "./shader.js";

// Each bend owns one four-corner ring shared by both spans. The two signed
// byte vectors give the corner offset and the direction of the haul rope.
// The latter is zero on carpets and tows, which have no glint.
export function haulRopes(cables, { sun, sky }) {
  const ranges = new Map();
  let rings = 0;
  for (const [i, { path }] of cables.entries()) {
    if (!ranges.has(path))
      ranges.set(path, { first: i, start: rings, count: 0 });
    const range = ranges.get(path);
    range.last = i;
    rings += path.carpet || range.count === 0 ? 2 : 1;
    range.count = rings - range.start;
  }
  const n = rings * 4,
    position = new Float32Array(n * 3),
    offset = new Int8Array(n * 4),
    tangent = new Int8Array(n * 4),
    paint = new T.BufferAttribute(new Uint16Array(n * 4), 4, true),
    index = new (n > 65535 ? Uint32Array : Uint16Array)(cables.length * 24);
  const along = new T.Vector3(),
    across = new T.Vector3(),
    up = new T.Vector3(),
    v = new T.Vector3();
  const turn = new T.Quaternion(),
    forward = new T.Vector3(1, 0, 0);
  let at = 0;
  function ring(p, carpet) {
    for (let j = 0; j < 4; j++, at++) {
      v.copy(up)
        .multiplyScalar(j < 2 ? 1 : -1)
        .addScaledVector(across, j === 0 || j === 3 ? -1 : 1);
      if (carpet) {
        v.add(p).toArray(position, at * 3);
        offset[at * 4 + 3] = 127;
      } else {
        p.toArray(position, at * 3);
        v.multiplyScalar(127)
          .round()
          .toArray(offset, at * 4);
        along.toArray(tangent, at * 4);
      }
    }
  }
  function bend(p, before, after) {
    along.subVectors(after, before).normalize();
    across.set(-along.z, 0, along.x).normalize();
    up.crossVectors(across, along).multiplyScalar(0.5);
    across.multiplyScalar(0.5);
    along.multiplyScalar(127).round();
    ring(p, false);
  }
  for (let i = 0; i < cables.length; i++) {
    const { a, b, path } = cables[i],
      { first, last } = ranges.get(path);
    if (path.carpet) {
      // Keep separate corners on the ground. The picker uses this same
      // rotation for each sloping rectangular belt.
      const tow = path.lift.surface === "rope";
      turn.setFromUnitVectors(forward, along.subVectors(b, a).normalize());
      up.set(0, tow ? 0.35 : 1, 0).applyQuaternion(turn);
      across.set(0, 0, tow ? 0.35 : 3).applyQuaternion(turn);
      ring(a, true);
      ring(b, true);
    } else {
      const loop = cables[first].a === cables[last].b;
      if (i === first) bend(a, loop ? cables[last].a : a, b);
      bend(b, a, i < last ? cables[i + 1].b : loop ? cables[first].b : b);
    }
    const base = at - 8;
    for (let j = 0; j < 4; j++) {
      const u = base + j,
        w = base + ((j + 1) % 4),
        k = i * 24 + j * 6;
      index[k] = u;
      index[k + 1] = w;
      index[k + 2] = u + 4;
      index[k + 3] = w;
      index[k + 4] = w + 4;
      index[k + 5] = u + 4;
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("spread", new T.BufferAttribute(offset, 4, true));
  g.setAttribute("axis", new T.BufferAttribute(tangent, 4, true));
  g.setAttribute("paint", paint);
  g.setIndex(new T.BufferAttribute(index, 1));
  const material = new T.MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = (s) => {
    s.uniforms.liftSun = sun;
    s.uniforms.liftSky = sky;
    s.vertexShader =
      "attribute vec4 spread,axis,paint; uniform vec3 liftSun; varying vec2 glint;\n" +
      swap(
        swap(s.vertexShader, "#include <color_vertex>", "vColor=paint.rgb;"),
        "#include <begin_vertex>",
        `
      vec3 eye=cameraPosition-position;
      float away=length(eye);
      float width=paint.w*8.*mix(.15,1.,smoothstep(95.,1600.,away));
      vec3 transformed=position+spread.xyz*width;
      // A cylinder reflects where its tangent is perpendicular to the
      // half-vector. Keep the signed angle across each bend.
      vec3 halfway=liftSun+eye/max(.001,away);
      glint=vec2(dot(axis.xyz,halfway)*inversesqrt(max(.0001,dot(halfway,halfway))),
                 (1.-spread.w)*(1.-smoothstep(120.,460.,away)));`,
      );
    s.fragmentShader =
      "uniform vec3 liftSky; varying vec2 glint;\n" +
      swap(
        s.fragmentShader,
        "#include <opaque_fragment>",
        `
      float width=.065+fwidth(glint.x);
      float d=glint.x/width;
      float lobe=1./(1.+d*d);
      outgoingLight+=vec3(1.,.83,.59)*(.031*liftSky.x*glint.y*lobe*lobe/width);
      #include <opaque_fragment>`,
      );
  };
  const mesh = new T.Mesh(g, material);
  mesh.name = "Haul ropes";
  mesh.frustumCulled = false;
  function style(path, tint, thickness) {
    const range = ranges.get(path);
    if (
      !range ||
      (range.thickness === thickness && range.tint === tint.getHex())
    )
      return;
    range.thickness = thickness;
    range.tint = tint.getHex();
    const { start, count } = range;
    for (let i = start * 4; i < (start + count) * 4; i++)
      paint.setXYZW(i, tint.r, tint.g, tint.b, thickness / 8);
    paint.addUpdateRange(start * 16, count * 16);
    paint.needsUpdate = true;
  }
  return { mesh, style };
}
