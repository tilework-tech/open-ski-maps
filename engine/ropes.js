import * as T from "three";
import { swap } from "./shader.js";

// All haul ropes and carpets as one mesh. Thousands of 12-triangle instances
// cost more to start than to draw. `spread` holds each corner's offset from
// the cable axis, so the shader can still narrow a rope as the camera nears.
// Things that lie on the snow have a fixed [height, width] instead.
const lying = ({ carpet, lift }) =>
  carpet && (lift.surface === "rope" ? [0.7, 0.7] : [2, 6]);
const cube = new T.BoxGeometry(),
  corner = (i) => {
    const p = cube.attributes.position;
    return (p.getX(i) > 0) + 2 * (p.getY(i) > 0) + 4 * (p.getZ(i) > 0);
  },
  faces = Array.from(cube.index.array, corner);

/** Each cable is { a, b, path }. Cables of one path must be adjacent. */
export function ropes(cables) {
  const n = cables.length * 8,
    position = new Float32Array(n * 3),
    middle = new Float32Array(n * 3),
    spread = new Float32Array(n * 3),
    index = new Uint32Array(cables.length * 36),
    color = new T.BufferAttribute(new Float32Array(n * 3), 3),
    width = new T.BufferAttribute(new Float32Array(n), 1),
    ranges = new Map();
  const axis = new T.Vector3(1, 0, 0),
    along = new T.Vector3(),
    center = new T.Vector3(),
    turn = new T.Quaternion(),
    v = new T.Vector3();
  cables.forEach(({ a, b, path }, i) => {
    if (!ranges.has(path)) ranges.set(path, { start: i * 8, count: 0 });
    ranges.get(path).count += 8;
    const [high, wide] = lying(path) || [1, 1];
    const length = along.subVectors(b, a).length() + 0.12;
    center.lerpVectors(a, b, 0.5);
    turn.setFromUnitVectors(axis, along.normalize());
    for (let c = 0; c < 8; c++) {
      const at = (i * 8 + c) * 3,
        y = c & 2 ? 0.5 : -0.5,
        z = c & 4 ? 0.5 : -0.5;
      center.toArray(middle, at);
      v.set(c & 1 ? length / 2 : -length / 2, 0, 0)
        .applyQuaternion(turn)
        .add(center)
        .toArray(position, at);
      v.set(0, y * high, z * wide)
        .applyQuaternion(turn)
        .toArray(spread, at);
    }
    faces.forEach((c, j) => (index[i * 36 + j] = i * 8 + c));
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("middle", new T.BufferAttribute(middle, 3));
  g.setAttribute("spread", new T.BufferAttribute(spread, 3));
  g.setAttribute("color", color);
  g.setAttribute("width", width);
  g.setIndex(new T.BufferAttribute(index, 1));
  // Keep the rope readable in overview and narrow it to grip scale on approach.
  const material = new T.MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute vec3 middle,spread;\nattribute float width;\n" +
      swap(
        shader.vertexShader,
        "#include <begin_vertex>",
        `
 float eyeDistance=length((modelViewMatrix*vec4(middle,1.)).xyz);
 vec3 transformed=position+spread*width*mix(0.15,1.,smoothstep(95.,1600.,eyeDistance));
 `,
      );
  };
  const mesh = new T.Mesh(g, material);
  mesh.name = "Haul ropes";
  mesh.frustumCulled = false;
  const shown = new Map();
  // Recolor one path. Unchanged paths send nothing.
  function style(path, tint, thickness) {
    const range = ranges.get(path),
      key = tint.getHex() + "/" + thickness;
    if (!range || shown.get(path) === key) return;
    shown.set(path, key);
    const { start, count } = range;
    for (let i = start; i < start + count; i++) {
      color.setXYZ(i, tint.r, tint.g, tint.b);
      width.setX(i, path.carpet ? 1 : thickness);
    }
    color.addUpdateRange(start * 3, count * 3);
    width.addUpdateRange(start, count);
    color.needsUpdate = width.needsUpdate = true;
  }
  return { mesh, style };
}
