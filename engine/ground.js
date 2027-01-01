import * as T from "three";
import { swap } from "./shader.js";

/** Geometry for the tiles of `tileData`. What tiles share, they share here. */
export function groundTiles(tiles) {
  const shared = new Map();
  const share = (array, size) => {
    if (!shared.has(array))
      shared.set(array, new T.BufferAttribute(array, size));
    return shared.get(array);
  };
  return tiles.map(({ level, tilt, cell, corner, index, center, radius }) => {
    const g = new T.InstancedBufferGeometry();
    // One instance, so that a single value places the whole tile.
    g.instanceCount = 1;
    g.setAttribute("level", new T.BufferAttribute(level, 1));
    g.setAttribute("tilt", new T.BufferAttribute(tilt, 2, true));
    g.setAttribute("cell", share(cell, 2));
    g.setAttribute(
      "corner",
      new T.InstancedBufferAttribute(new Float32Array(corner), 2),
    );
    g.setIndex(share(index, 1));
    g.boundingSphere = new T.Sphere(new T.Vector3(...center), radius);
    return g;
  });
}
/**
 * Let a shader read those tiles. It adds up whole cells before it scales them,
 * so the edges of two tiles meet exactly.
 */
export function placeGround(shader, spacing) {
  shader.uniforms.spacing = { value: spacing };
  shader.vertexShader =
    "uniform float spacing;\nattribute float level;\nattribute vec2 tilt,cell,corner;\n" +
    swap(
      swap(
        shader.vertexShader,
        "#include <beginnormal_vertex>",
        "vec3 objectNormal=vec3(tilt.x,sqrt(max(0.,1.-dot(tilt,tilt))),tilt.y);",
      ),
      "#include <begin_vertex>",
      `
 vec2 across=(corner+cell)*spacing;
 vec3 transformed=vec3(across.x,level,across.y);
 `,
    );
}
