import * as T from "three";
import { swap } from "./shader.js";

/** Geometry for the tiles of `tilesOf`. */
export function groundTiles(tiles) {
  return tiles.map(({ spot, tilt, corner, index, center, radius }) => {
    const g = new T.InstancedBufferGeometry();
    // One instance, so that a single value places the whole tile.
    g.instanceCount = 1;
    g.setAttribute("spot", new T.BufferAttribute(spot, 2));
    g.setAttribute("tilt", new T.BufferAttribute(tilt, 2, true));
    g.setAttribute(
      "corner",
      new T.InstancedBufferAttribute(new Float32Array(corner), 2),
    );
    g.setIndex(new T.BufferAttribute(index, 1));
    g.boundingSphere = new T.Sphere(new T.Vector3(...center), radius);
    return g;
  });
}
/**
 * Let a shader read the tiles of some `{ spacing, rise }`. It adds up whole cells
 * before it scales them, so the edges of two tiles meet exactly.
 */
export function placeGround(shader, { spacing, rise }) {
  shader.uniforms.spacing = { value: spacing };
  shader.uniforms.rise = { value: new T.Vector2(...rise) };
  shader.vertexShader =
    "uniform float spacing;\nuniform vec2 rise;\nattribute vec2 spot,tilt,corner;\n" +
    swap(
      swap(
        shader.vertexShader,
        "#include <beginnormal_vertex>",
        "vec3 objectNormal=vec3(tilt.x,sqrt(max(0.,1.-dot(tilt,tilt))),tilt.y);",
      ),
      "#include <begin_vertex>",
      `
 vec2 across=(corner+vec2(mod(spot.y,256.),floor(spot.y/256.)))*spacing;
 float level=spot.x*rise.x+rise.y;
 vec3 transformed=vec3(across.x,level,across.y);
 `,
    );
}
