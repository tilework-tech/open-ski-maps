// Shadows of what stands on the ground or hangs over it. Lifts are drawn apart
// from the ground, so plain models cast their shadows for them.
import * as T from "three";

/**
 * Things that only cast shadows. They join the scene while the shadow map is
 * drawn, which happens when the light or something in the list changes, and never
 * while the view turns. Call `attach` again after a lost graphics context, because
 * three.js then starts over with a new shadow map.
 */
export function createCasters(scene, renderer) {
  const group = new T.Group(),
    dot = new T.BoxGeometry(0, 0, 0);
  group.name = "Casters";
  // Casters that come later find their shaders ready, because these two dots need
  // them for the first picture, behind the loading cover.
  const plain = new T.Mesh(dot, new T.MeshBasicMaterial());
  plain.castShadow = true;
  plain.frustumCulled = false;
  group.add(plain, caster(dot, [new T.Matrix4()], "Dot"));
  function attach() {
    const { shadowMap } = renderer,
      { render } = shadowMap;
    shadowMap.render = (...all) => {
      if (!shadowMap.needsUpdate) return;
      group.updateMatrixWorld();
      scene.add(group);
      render.apply(shadowMap, all);
      scene.remove(group);
    };
  }
  attach();
  return { group, attach };
}
/** Copies of one model that only cast shadows. */
export function caster(geometry, poses, name) {
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial(),
    Math.max(1, poses.length),
  );
  mesh.name = name;
  mesh.count = poses.length;
  mesh.castShadow = true;
  poses.forEach((pose, i) => mesh.setMatrixAt(i, pose));
  mesh.frustumCulled = false;
  return mesh;
}

/** Soft patches of shade for what moves. They take no part in the shadow map. */
export function patches(geometry, count) {
  const colors = new Float32Array(geometry.attributes.position.count * 4).fill(
    1,
  );
  // Only the middle of the disc is dark.
  for (let i = 7; i < colors.length; i += 4) colors[i] = 0;
  geometry.setAttribute("color", new T.BufferAttribute(colors, 4));
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({
      color: 0x162955,
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      toneMapped: false,
    }),
    count,
  );
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return mesh;
}
/** Give patches the color and the depth of shade in this light. */
export function tint({ material }, { color, dark }) {
  material.color.setHex(color);
  material.opacity = dark;
}
/** A flat disc of one meter, for `patches`. */
export const disc = () => new T.CircleGeometry(1, 12).rotateX(-Math.PI / 2);
