import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function triangles(root) {
  let sum = 0;
  root.traverseVisible((o) => {
    if (o.isMesh)
      sum +=
        ((o.geometry.index ?? o.geometry.attributes.position).count / 3) *
        (o.isInstancedMesh ? o.count : 1);
  });
  return sum;
}

// Bake rigid parts in local coordinates, retaining the pivots that need animation.
export function batch(source, movable = ["Hood", "Bar", "Wheel", "Bullwheel"]) {
  const out = new T.Group();
  out.name = source.name;
  const groups = new Map();
  const visit = (o, parent) => {
    o.updateMatrix();
    const transform = parent.clone().multiply(o.matrix);
    if (movable.includes(o.name)) {
      const pivot = batch(o, movable);
      transform.decompose(pivot.position, pivot.quaternion, pivot.scale);
      out.add(pivot);
      return;
    }
    if (o.isMesh) {
      const geom = o.geometry;
      const g = geom.index ? geom.toNonIndexed() : geom.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(transform);
      const normals = g.attributes.normal;
      for (let i = 0; i < normals.count; i++) {
        if (!normals.getX(i) && !normals.getY(i) && !normals.getZ(i))
          normals.setXYZ(i, 0, 1, 0);
      }
      if (transform.determinant() < 0) {
        for (const a of Object.values(g.attributes)) {
          for (let i = 0; i < a.count; i += 3)
            for (let j = 0; j < a.itemSize; j++) {
              const k = i * a.itemSize + j,
                l = k + a.itemSize;
              [a.array[k], a.array[l]] = [a.array[l], a.array[k]];
            }
        }
      }
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      const pieces = Array.isArray(o.material)
        ? geom.groups
        : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
      for (const { start, count, materialIndex } of pieces) {
        const m = materials[materialIndex];
        const piece = new T.BufferGeometry();
        for (const name of [
          "position",
          "normal",
          ...(m.vertexColors ? ["color"] : []),
        ]) {
          const a = g.getAttribute(name);
          piece.setAttribute(
            name,
            new T.BufferAttribute(
              a.array.subarray(
                start * a.itemSize,
                (start + count) * a.itemSize,
              ),
              a.itemSize,
              a.normalized,
            ),
          );
        }
        if (!groups.has(m)) groups.set(m, []);
        groups.get(m).push(piece);
      }
    }
    o.children.forEach((child) => visit(child, transform));
  };
  source.children.forEach((c) => visit(c, new T.Matrix4()));
  for (const [mat, geos] of groups) {
    const mesh = new T.Mesh(mergeGeometries(geos), mat);
    mesh.name = mat.name || "Assembly";
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
