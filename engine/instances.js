/**
 * Show a mesh while it has instances. One in `fresh` also shows once while it is
 * empty, which sends its model to the GPU ahead of the first close view.
 */
export function show(mesh, fresh) {
  const isNew = fresh.delete(mesh);
  mesh.visible = mesh.count > 0 || isNew;
  if (mesh.count) upload(mesh);
}
/** Send only the instances in use. Meshes are sized for every carrier at once. */
export function upload(mesh) {
  for (const a of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!a) continue;
    a.clearUpdateRanges();
    a.addUpdateRange(0, mesh.count * a.itemSize);
    a.needsUpdate = true;
  }
}
