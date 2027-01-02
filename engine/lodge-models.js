// A deliberately narrow GLB reader for the profile in tools/lodges. Never
// follow URIs or instantiate materials, scripts or extensions from a pack.
import * as T from "three";
import { swap } from "./shader.js";

// Keep the village snow, masonry, shadow and fog paths. Only the vertical
// boards and the horizontal grain left by concrete formwork differ.
function finishes(source) {
  return swap(
    source,
    "outgoingLight*=paint;",
    `
    vec2 board=vec2((site.x+site.z*.71)*2.7,site.y*2.3);
    vec2 fine=1.-smoothstep(vec2(.12),vec2(.8),fwidth(board));
    vec2 edge=smoothstep(vec2(.39),vec2(.49),abs(fract(board)-.5));
    vec2 grain=fract(floor(board)*.618)-.5;
    if (vColor.a>.2 && vColor.a<.8) {
      vec2 shade=fine*(grain*.18-edge*.32);
      paint*=1.+(vColor.a<.5?shade.x:shade.y*.62);
    }
    outgoingLight*=paint;
  `,
  );
}

const UNIT = 1 / 128,
  FOOT = -24 / UNIT;
function check(ok) {
  if (!ok) throw Error("Invalid lodge model");
}

function decode(buffer, targets) {
  const file = new DataView(buffer),
    word = (i) => file.getUint32(i, true);
  check(
    buffer.byteLength <= 1e6 &&
      word(0) === 0x46546c67 &&
      word(4) === 2 &&
      word(8) === buffer.byteLength &&
      word(16) === 0x4e4f534a,
  );
  const start = 28 + word(12);
  check(
    word(start - 4) === 0x004e4942 &&
      start + word(start - 8) === buffer.byteLength,
  );
  const doc = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 20, word(12))),
  );
  const { nodes, meshes, accessors, bufferViews } = doc;
  check(
    nodes.length === targets.length &&
      meshes.length === nodes.length &&
      nodes.length <= 64,
  );
  function view(accessor, stride) {
    const { byteOffset, byteLength } = bufferViews[accessor.bufferView];
    check(
      Number.isInteger(byteOffset) &&
        byteOffset >= 0 &&
        byteLength === stride * accessor.count &&
        Number.isInteger(accessor.count) &&
        accessor.count > 0 &&
        start + byteOffset + byteLength <= buffer.byteLength,
    );
    return start + byteOffset;
  }
  const ids = new Set();
  return targets.map(({ model, path }) => {
    const node = nodes.find((n) => n.name === model);
    const {
      extras: { panes, outline },
      primitives,
      name,
    } = meshes[node.mesh];
    const { attributes, indices } = primitives[0];
    const position = accessors[attributes.POSITION],
      index = accessors[indices];
    const [x, , z] = node.translation;
    check(
      name === model &&
        !ids.has(name) &&
        JSON.stringify(path) === JSON.stringify(outline),
    );
    ids.add(name);
    check(
      Number.isFinite(x) &&
        Number.isFinite(z) &&
        Math.hypot(x - path[0][0], z - path[0][1]) < 256,
    );
    const color = accessors[attributes.COLOR_0];
    check(
      node.scale.every((v) => v === UNIT) &&
        position.type === "VEC3" &&
        position.componentType === 5122 &&
        bufferViews[position.bufferView].byteStride === 12 &&
        color.bufferView === position.bufferView &&
        color.byteOffset === 8 &&
        color.type === "VEC4" &&
        color.count === position.count &&
        color.componentType === 5121 &&
        color.normalized &&
        index.componentType === 5123,
    );
    const offset = view(position, 12);
    const data = new Int16Array(buffer, offset, position.count * 6);
    const colors = new Uint8Array(buffer, offset, position.count * 12);
    const corners = new Uint16Array(buffer, view(index, 2), index.count);
    const count = position.count - 4 * panes,
      solid = corners.subarray(0, index.count - 6 * panes);
    check(
      Number.isInteger(panes) &&
        panes > 0 &&
        count > 0 &&
        index.count > 6 * panes &&
        index.count % 3 === 0 &&
        solid.every((i) => i < count),
    );
    return { name, x, z, path, data, colors, solid, count, panes };
  });
}

// The same two-sided contact as on a steep street: a level floor, with the
// stone skirt and every outside post sunk below the lowest approach. Survey
// tiles mask the footprint itself, so opening a tile never lifts a roof.
function floor(path, surface) {
  let high = -Infinity,
    low = Infinity;
  for (let k = 1; k < path.length; k++) {
    const [x, z] = path[k - 1],
      dx = path[k][0] - x,
      dz = path[k][1] - z;
    const steps = Math.ceil(Math.hypot(dx, dz));
    for (let j = 0; j < steps; j++) {
      const y = surface(x + (dx * j) / steps, z + (dz * j) / steps);
      high = Math.max(high, y);
      low = Math.min(low, y);
    }
  }
  return { y: high - 0.35, low };
}

function place(
  { name, x, z, path, data, colors, solid, count, panes },
  surface,
  paint,
  glass,
  windows,
) {
  const { y, low } = floor(path, surface);
  const positions = new Int16Array(count * 4),
    rgba = new Uint8Array(count * 4);
  let depth = low - 2;
  for (let i = 0; i < count; i++) {
    const at = 6 * i;
    positions.set(data.subarray(at, at + 3), 4 * i);
    rgba.set(colors.subarray(2 * at + 8, 2 * at + 12), 4 * i);

    if (data[at + 1] === FOOT)
      depth = Math.min(
        depth,
        surface(x + data[at] * UNIT, z + data[at + 2] * UNIT) - 3,
      );
  }
  check(Number.isFinite(depth) && y - depth < 250);
  for (let i = 1; i < positions.length; i += 4)
    if (positions[i] === FOOT) positions[i] = Math.floor((depth - y) / UNIT);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(positions, 4));
  geometry.setAttribute("color", new T.BufferAttribute(rgba, 4, true));
  geometry.setIndex(new T.BufferAttribute(solid.slice(), 1));
  const mesh = new T.Mesh(geometry, paint);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.scale.setScalar(UNIT);
  const group = new T.Group();
  group.name = name;
  group.position.set(x, y, z);
  group.add(mesh);
  // Four corners of each opening become the very same recessed casings
  // and lit panes as in the village, with their own widths and heights.
  const frames = [];
  const point = (i) =>
    new T.Vector3().fromArray(data, i * 6).multiplyScalar(UNIT);
  for (let j = 0; j < panes; j++) {
    const i = count + j * 4,
      a = point(i),
      right = point(i + 1).sub(a),
      up = point(i + 3).sub(a);
    const normal = new T.Vector3().crossVectors(right, up).setLength(0.15);
    const center = point(i + 2).lerp(a, 0.5);
    frames.push(
      new T.Matrix4().makeBasis(right, up, normal).setPosition(center),
    );
  }
  windows(group, glass, frames);
  return group;
}

export async function replace(
  temporary,
  url,
  targets,
  { signal, fetch: get = fetch, surface },
  { material, windows, glass, finishGLSL },
) {
  signal.throwIfAborted();
  const response = await get(url, { signal });
  check(response.ok);
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const list = decode(bytes, targets);
  const group = new T.Group(),
    paint = material(true, "WOODWORK", finishes(finishGLSL));
  for (const model of list)
    group.add(place(model, surface, paint, glass, windows));
  // No await between detaching the old batch and attaching the new one.
  const parent = temporary.parent;
  if (!parent || signal.aborted) return false;
  parent.remove(temporary);
  parent.add(group);
  temporary.traverse((o) => {
    o.geometry?.dispose();
    if (o.isInstancedMesh) o.dispose();
    if (o.material && o.material !== glass) o.material.dispose();
  });
  temporary.clear();
  return true;
}
