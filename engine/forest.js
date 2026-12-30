import * as T from "three";
import { boughs } from "./astra/boughs.js";
import { CLUSTER, ROW, TURN } from "./prepare.js";
import { swap } from "./shader.js";

// GPUs start instances slowly when each one is only a few triangles, so an
// instance is a cluster of trees. Placement comes from a texture with one texel
// per tree: x, y, z and size. The heading follows from its number in the block.

// Distant trees use two four-sided tiers. Closer trees have five sides and a
// third tier near the focus. Each side needs its own flat normal, so the
// base vertex that starts a side carries that side's normal and the shader
// reads it with `flat` interpolation. The apex is shared.
function cones(firstVertex) {
  const position = [],
    normal = [],
    member = [],
    index = [];
  for (const [base, radius, tip, sides] of [
    [0, 0.31, 0.72, 5],
    [0.32, 0.245, 1, 5],
    [0.61, 0.174, 1.0, 5],
    [0, 0.335, 0.72, 4],
    [0.32, 0.265, 1, 4],
  ])
    for (let n = 0; n < CLUSTER; n++) {
      const start = position.length / 3,
        apex = start + sides;
      const rim = (i) =>
        new T.Vector3(
          radius * Math.cos((i * 2 * Math.PI) / sides),
          base,
          radius * Math.sin((i * 2 * Math.PI) / sides),
        );
      const top = new T.Vector3(0, tip, 0);
      for (let i = 0; i < sides; i++) {
        const p = rim(i),
          side = top
            .clone()
            .sub(p)
            .cross(rim(i + 1).sub(p))
            .normalize(),
          next = start + ((i + 1) % sides);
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
  // A 225 m disk meets at most 26 by 26 of the 19 m planting cells.
  const detail = boughs(),
    slots = 26 ** 2;
  const ids = new T.InstancedBufferAttribute(
    new Float32Array(4 * slots),
    4,
  ).setUsage(T.DynamicDrawUsage);
  detail.setAttribute("first", ids);
  detail.setAttribute(
    "stand",
    new T.InstancedBufferAttribute(
      new Float32Array([0, 0, 0, -1]),
      4,
      false,
      slots,
    ),
  );
  const hero = new T.Mesh(detail);
  hero.name = "Snow boughs";
  hero.visible = false;
  hero.frustumCulled = false;
  hero.castShadow = hero.receiveShadow = true;
  const center = { value: new T.Vector4(0, 0, 0, 0) };
  function select(eye) {
    const { value: c } = center;
    if (c.w && Math.hypot(eye.x - c.x, eye.y - c.y, eye.z - c.z) < 5) return;
    let n = 0;
    for (const { first, stand, radius, trees } of blocks) {
      if (
        Math.hypot(eye.x - stand[0], eye.y - stand[1], eye.z - stand[2]) >
        radius + 225
      )
        continue;
      for (let j = 0; j < trees; j++) {
        const id = first[0] + j,
          i = id * 4;
        if (
          (places[i] - eye.x) ** 2 +
            (places[i + 1] - eye.y) ** 2 +
            (places[i + 2] - eye.z) ** 2 >
          225 ** 2
        )
          continue;
        ids.setXYZW(n++, id, j, Math.cos(j * TURN), Math.sin(j * TURN));
      }
    }
    c.set(...eye, n ? 225 : 0);
    detail.instanceCount = n;
    hero.visible = n > 0;
    if (n) {
      ids.clearUpdateRanges();
      ids.addUpdateRange(0, 4 * n);
      ids.needsUpdate = true;
    }
  }
  // Replace the standard placement with the lookup above.
  function place(shader) {
    shader.uniforms.treePlaces = { value: texture };
    shader.uniforms.treeView = view;
    shader.uniforms.treeCenter = center;
    let code = swap(
      shader.vertexShader,
      "void main() {",
      `void main() {
 int id=int(first.x+member.x);
 vec4 spot=texelFetch(treePlaces,ivec2(id%${ROW},id/${ROW}),0);
 // Turn the cluster's heading by this tree's share of it.
 vec2 turn=vec2(first.z*member.y-first.w*member.z,first.w*member.y+first.z*member.z);
 float shown=floor(stand.w*(1.-.61*clamp((length(vec4(stand.xyz-treeView.xyz,treeView.w))-4800.)/2600.,0.,1.)));
 bool detailed=stand.w<0.;
 if(detailed)turn=first.zw;
 else if(first.y+member.x>=shown || (treeCenter.w>0. && distance(treeCenter.xyz,spot.xyz)<=treeCenter.w))spot.w=0.;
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
 // Slender birches have a pale trunk and narrower, higher crown.
 bool birch=(id%11)==0;
 vec3 branch=position;
 if(detailed){
   if((birch&&member.y==1.)||(!birch&&member.y==2.)) branch=vec3(0.);
   if(!birch&&id%3==0)branch.xz*=.74;
 }else if(birch){
   if(position.y<.01)branch.xz*=.16;
   else if(position.y<.4){branch.y=.43;branch.xz*=.76;}
 }
 #ifdef TREE_SHADE
 foliage=vec3(detailed?member.z:position.y, float(birch),float(id%7)/7.);
 #endif
 vec3 transformed=vec3(turn.x*branch.x+turn.y*branch.z,branch.y,turn.x*branch.z-turn.y*branch.x)*spot.w+spot.xyz;
 `,
    );
    shader.vertexShader =
      "uniform highp sampler2D treePlaces;\nuniform vec4 treeView,treeCenter;\nattribute vec4 first;\nattribute vec4 stand;\nattribute vec3 member;\n" +
      code;
  }
  // Vertices shared between sides also break the shadow offset, which three.js
  // applies along each vertex normal. Carry it per side instead. The shadow
  // transform is affine, so adding it per pixel gives the same coordinate.
  // Expects the caller to have expanded the light loop in the fragment shader.
  function shade(shader) {
    place(shader);
    shader.vertexShader = "#define TREE_SHADE\n" + shader.vertexShader;
    const flat =
      "varying vec3 foliage;\nflat varying vec3 vNormal;\nflat varying vec4 shadowLift;\n";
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
  hero.customDepthMaterial = shadow;
  shadow.onBeforeCompile = place;
  shadow.customProgramCacheKey = () => "tree-shadow";
  const group = new T.Group();
  for (const { first, stand, radius, trees } of blocks) {
    const g = new T.InstancedBufferGeometry(),
      count = first.length / 4,
      stands = new Float32Array([...stand, trees]);
    g.setIndex(tree.index);
    for (const name of ["position", "normal", "member"])
      g.setAttribute(name, tree.attributes[name]);
    g.setAttribute("first", new T.InstancedBufferAttribute(first, 4));
    g.setAttribute(
      "stand",
      new T.InstancedBufferAttribute(stands, 4, false, count),
    );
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
   * ground pushed the eye away. Triangle count tells the shadow pass when to
   * redraw after a density or detail change.
   */
  function thin(eye, focus, pushed = 0) {
    select(eye);
    // Turning changes both in their last digits. Ignore moves under a meter.
    const { value: last } = view,
      range = Math.max(0, eye.distanceTo(focus) - pushed);
    if (drawn && focus.distanceTo(last) + Math.abs(range - last.w) < 1)
      return (
        drawn + (detail.instanceCount * detail.attributes.position.count) / 3
      );
    last.set(...focus, range);
    drawn = 0;
    for (const { geometry, userData } of group.children) {
      const close =
        range < 900 && focus.distanceTo(geometry.boundingSphere.center) < 1500;
      // Match the projected crown width when four faces replace five.
      const far = range > 2500;
      geometry.setDrawRange(
        far ? CLUSTER * 15 * 3 : 0,
        CLUSTER * (far ? 8 : close ? 15 : 10) * 3,
      );
      geometry.instanceCount = Math.ceil(
        (userData.trees * share(geometry.boundingSphere.center, last)) /
          CLUSTER,
      );
      drawn += (geometry.instanceCount * geometry.drawRange.count) / 3;
    }
    return (
      drawn + (detail.instanceCount * detail.attributes.position.count) / 3
    );
  }
  return {
    group,
    hero,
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
