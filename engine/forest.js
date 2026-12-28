import * as T from "three";
import { CLUSTER, ROW, TURN } from "./prepare.js";
import { swap } from "./shader.js";

// GPUs start instances slowly when each one is only a few triangles, so an
// instance is a cluster of trees. Placement comes from a texture with one texel
// per tree: x, y, z and size. The heading follows from its number in the block.

// A tree is two five-sided cones. Each side needs its own flat normal, so the
// base vertex that starts a side carries that side's normal and the shader
// reads it with `flat` interpolation. That shades 12 vertices per tree in place
// of 30.
function cones(firstVertex) {
  const position = [],
    normal = [],
    member = [],
    index = [];
  for (let n = 0; n < CLUSTER; n++)
    for (const [base, radius, tip] of [
      [0, 0.31, 0.72],
      [0.32, 0.245, 1],
    ]) {
      const start = position.length / 3,
        apex = start + 5;
      const rim = (i) =>
        new T.Vector3(
          radius * Math.cos(i * Math.PI * 0.4),
          base,
          radius * Math.sin(i * Math.PI * 0.4),
        );
      const top = new T.Vector3(0, tip, 0);
      for (let i = 0; i < 5; i++) {
        const p = rim(i),
          side = top
            .clone()
            .sub(p)
            .cross(rim(i + 1).sub(p))
            .normalize(),
          next = start + ((i + 1) % 5);
        position.push(...p);
        normal.push(...side);
        member.push(n, Math.cos(n * TURN), Math.sin(n * TURN));
        if (firstVertex) index.push(start + i, apex, next);
        else index.push(apex, next, start + i);
      }
      position.push(...top);
      normal.push(0, 1, 0);
      member.push(n, Math.cos(n * TURN), Math.sin(n * TURN));
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  g.setAttribute("member", new T.Float32BufferAttribute(member, 3));
  g.setIndex(index);
  return g;
}

/** Draw the forest that `prepare` planted. */
export function forest({ places, rows, blocks }, gl) {
  // Drivers built on Direct3D shade flat inputs faster from the first vertex.
  function convention() {
    const provoking = gl.getExtension("WEBGL_provoking_vertex");
    provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);
    return !!provoking;
  }
  const tree = cones(convention()),
    texture = new T.DataTexture(places, ROW, rows, T.RGBAFormat, T.FloatType);
  texture.needsUpdate = true;

  // Distant blocks draw a share of their trees. They are in random order, so any
  // leading share is an even thinning. The shader hides the trees past the
  // share, because an instance can only stop at a whole cluster.
  // Distance combines how far the block is from the focus and how far the eye
  // is, which is their average over a full turn. Turning the map therefore
  // leaves every tree in place.
  const view = { value: new T.Vector4() },
    share = (block, { x, y, z, w }) =>
      1 -
      0.61 *
        T.MathUtils.clamp(
          (Math.hypot(block.x - x, block.y - y, block.z - z, w) - 4800) / 2600,
          0,
          1,
        );
  // Replace the standard placement with the lookup above.
  function place(shader) {
    shader.uniforms.treePlaces = { value: texture };
    shader.uniforms.treeView = view;
    let code = swap(
      shader.vertexShader,
      "void main() {",
      `void main() {
 int id=int(first.x+member.x);
 vec4 spot=texelFetch(treePlaces,ivec2(id%${ROW},id/${ROW}),0);
 // Turn the cluster's heading by this tree's share of it.
 vec2 turn=vec2(first.z*member.y-first.w*member.z,first.w*member.y+first.z*member.z);
 float shown=floor(stand.w*(1.-.61*clamp((length(vec4(stand.xyz-treeView.xyz,treeView.w))-4800.)/2600.,0.,1.)));
 if(first.y+member.x>=shown)spot.w=0.;
 `,
    );
    code = swap(
      code,
      "#include <beginnormal_vertex>",
      `
 vec3 objectNormal=vec3(turn.x*normal.x+turn.y*normal.z,normal.y,turn.x*normal.z-turn.y*normal.x);
 `,
    );
    code = swap(
      code,
      "#include <begin_vertex>",
      `
 vec3 transformed=vec3(turn.x*position.x+turn.y*position.z,position.y,turn.x*position.z-turn.y*position.x)*spot.w+spot.xyz;
 `,
    );
    shader.vertexShader =
      "uniform highp sampler2D treePlaces;\nuniform vec4 treeView;\nattribute vec4 first;\nattribute vec4 stand;\nattribute vec3 member;\n" +
      code;
  }
  // Vertices shared between sides also break the shadow offset, which three.js
  // applies along each vertex normal. Carry it per side instead. The shadow
  // transform is affine, so adding it per pixel gives the same coordinate.
  // Expects the caller to have expanded the light loop in the fragment shader.
  function shade(shader) {
    place(shader);
    const flat = "flat varying vec3 vNormal;\nflat varying vec4 shadowLift;\n";
    shader.vertexShader = swap(
      swap(shader.vertexShader, "#include <normal_pars_vertex>", flat),
      "#include <shadowmap_vertex>",
      `
 #if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
 vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*worldPosition;
 shadowLift=directionalShadowMatrix[0]*vec4(inverseTransformDirection(transformedNormal,viewMatrix)*directionalLightShadows[0].shadowNormalBias,0.);
 #endif
 `,
    );
    shader.fragmentShader = swap(
      swap(shader.fragmentShader, "#include <normal_pars_fragment>", flat),
      "vDirectionalShadowCoord[ i ]",
      "vDirectionalShadowCoord[ i ]+shadowLift",
    );
  }

  const shadow = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  shadow.onBeforeCompile = place;
  shadow.customProgramCacheKey = () => "tree-shadow";
  const group = new T.Group();
  for (const { first, stand, radius, trees } of blocks) {
    const g = new T.InstancedBufferGeometry(),
      count = first.length / 4,
      stands = new Float32Array(first.length);
    for (let i = 0; i < count; i++) stands.set([...stand, trees], i * 4);
    g.setIndex(tree.index);
    for (const name of ["position", "normal", "member"])
      g.setAttribute(name, tree.attributes[name]);
    g.setAttribute("first", new T.InstancedBufferAttribute(first, 4));
    g.setAttribute("stand", new T.InstancedBufferAttribute(stands, 4));
    // Bounds cover every tree, even when distance reduces the draw count.
    g.boundingSphere = new T.Sphere(new T.Vector3(...stand), radius);
    const mesh = new T.Mesh(g);
    mesh.customDepthMaterial = shadow;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.trees = trees;
    group.add(mesh);
  }
  let drawn = 0;
  /**
   * Thin the forest for an eye that turns around `focus`. Leaves out what the
   * ground pushed the eye away. Returns how many clusters of trees it draws.
   */
  function thin(eye, focus, pushed = 0) {
    // Turning changes both in their last digits. Ignore moves under a meter.
    const { value: last } = view,
      range = Math.max(0, eye.distanceTo(focus) - pushed);
    if (drawn && focus.distanceTo(last) + Math.abs(range - last.w) < 1)
      return drawn;
    last.set(...focus, range);
    drawn = 0;
    for (const { geometry, userData } of group.children)
      drawn += geometry.instanceCount = Math.ceil(
        (userData.trees * share(geometry.boundingSphere.center, last)) /
          CLUSTER,
      );
    return drawn;
  }
  return {
    group,
    shade,
    thin,
    /** Set the vertex convention again after the GPU context comes back. */
    restore: convention,
    dispose() {
      texture.dispose();
      shadow.dispose();
    },
  };
}
