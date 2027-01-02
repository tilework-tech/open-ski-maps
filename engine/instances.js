/**
 * Show a mesh while it has instances. One in `fresh` also shows once while it is
 * empty, which sends its model to the GPU ahead of the first close view.
 */
export function show(mesh, fresh, changed = true) {
  const isNew = fresh.delete(mesh);
  mesh.visible = mesh.count > 0 || isNew;
  if (mesh.count && changed) matrices(mesh);
}

// Three empties updateRanges after each transfer. Reuse the range, keeping
// pending changes if several ticks reach the same mesh before a render.
const ranges = new WeakMap();
function send(attribute, count) {
  let range = ranges.get(attribute);
  if (!range) {
    range = { start: 0, count };
    ranges.set(attribute, range);
  }
  if (!attribute.updateRanges.length) {
    range.count = count;
    attribute.updateRanges[0] = range;
  } else range.count = Math.max(range.count, count);
  attribute.needsUpdate = true;
}

/** Colors often stay in the same slots even when every carrier moves. */
export function paintAt(mesh, index, color) {
  const attribute = mesh.instanceColor,
    rgb = attribute.array,
    i = index * 3;
  const r = Math.fround(color.r),
    g = Math.fround(color.g),
    b = Math.fround(color.b);
  if (rgb[i] === r && rgb[i + 1] === g && rgb[i + 2] === b) return;
  rgb[i] = r;
  rgb[i + 1] = g;
  rgb[i + 2] = b;
  send(attribute, i + 3);
}

/** Send only the instances in use. Meshes are sized for every carrier at once. */
export function matrices(mesh) {
  send(mesh.instanceMatrix, mesh.count * 16);
}

export function upload(mesh) {
  matrices(mesh);
  if (mesh.instanceColor) send(mesh.instanceColor, mesh.count * 3);
}
