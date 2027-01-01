import * as T from "three";
import { boughs } from "./astra/boughs.js";
import { CLUSTER, ROW, TURN } from "./prepare.js";
import { swap } from "./shader.js";

// GPUs start instances slowly when each one is only a few triangles, so an
// instance is a cluster of trees. Placement comes from a texture with one texel
// per tree: x, y, z and size. The heading follows from its number in the block.

// A tapered trunk costs three faces. Two staggered skirts take 7,
// with five more near the focus. The overview uses one wider skirt. The
// base vertex that starts a side carries that side's normal and the shader
// reads it with `flat` interpolation. The apex is shared.
function cones(firstVertex) {
  const position = [],
    normal = [],
    member = [],
    index = [];
  for (const [base, radius, tip, sides] of [
    [0, 0.044, 0.76, 3],
    [0.21, 0.298, 0.76, 4],
    [0.466, 0.231, 1.02, 3],
    [0.625, 0.156, 1.02, 5],
    [0, 0.044, 0.76, 3],
    [0.212, 0.29, 1.02, 5],
  ])
    for (let n = 0; n < CLUSTER; n++) {
      const start = position.length / 3,
        apex = start + sides;
      const rim = (i) => {
        i %= sides;
        const a = (i * 2 * Math.PI) / sides + base * 7.4;
        return new T.Vector3(
          radius * Math.cos(a),
          base ? base + 0.029 * Math.sin(i * 5) : 0,
          radius * Math.sin(a),
        );
      };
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

/** Draw the forest that `prepare` planted. `fine` is the streamed ground, if any. */
export function forest({ places, rows, blocks }, gl, fine) {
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
  const slots = 4000,
    detail = boughs(slots),
    ids = detail.attributes.first;
  const hero = new T.Mesh(detail);
  hero.name = "Snow boughs";
  hero.visible = false;
  hero.frustumCulled = false;
  hero.castShadow = hero.receiveShadow = true;

  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    crown = new T.Sphere();
  const candidates = [],
    masked = new Set();
  let revision = 0;
  function select(eye, focus, range, camera) {
    if (range >= 2000 && !detail.instanceCount) return;
    // Keep the foreground as well as the inspected slope. Shrink the focus
    // patch gradually as we back away, even when the eye is high above it.
    const near = 750 * T.MathUtils.clamp((2000 - range) / 700, 0, 1),
      patch = 500 * T.MathUtils.clamp((1400 - range) / 500, 0, 1);
    if (camera)
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
    let n = 0;
    for (const { geometry, userData } of group.children) {
      const bounds = geometry.boundingSphere;
      if (
        (!near || bounds.distanceToPoint(eye) > near) &&
        (!patch || bounds.distanceToPoint(focus) > patch)
      )
        continue;
      const first = geometry.attributes.first;
      for (let j = 0; j < userData.trees; j++) {
        const id = first.getX(0) + j,
          i = id * 4;
        crown.center.fromArray(places, i);
        const score = Math.min(
          near ? crown.center.distanceToSquared(eye) / (near * near) : Infinity,
          patch
            ? crown.center.distanceToSquared(focus) / (patch * patch)
            : Infinity,
        );
        // Vary the cutoff by tree ID to avoid a visible ring.
        if (score > 1 - ((id * 73) % 256) / 1024) continue;
        const size = places[i + 3];
        crown.center.y += size * 0.5;
        crown.radius = size * 0.65 + 5;
        if (camera && !frustum.intersectsSphere(crown)) continue;
        const pick = (candidates[n++] ??= {});
        pick.first = first;
        pick.j = j;
        pick.score = score;
      }
    }
    if (n > slots) {
      candidates.length = n;
      candidates.sort((a, b) => a.score - b.score);
      n = slots;
    }
    // One bit per cone in its 16-tree cluster. Only blocks that gained
    // or lost boughs need to send their small instance buffers again.
    let changed = n !== detail.instanceCount;
    for (let k = 0; k < n && !changed; k++) {
      const { first, j } = candidates[k];
      changed = ids.getX(k) !== first.getX(0) + j;
    }
    if (!changed) return;
    revision++;
    for (const first of masked) {
      for (let k = 0; k < first.count; k++) first.setY(k, 0);
      first.needsUpdate = true;
    }
    masked.clear();
    for (let k = 0; k < n; k++) {
      const { first, j } = candidates[k],
        cluster = Math.floor(j / CLUSTER);
      first.setY(cluster, first.getY(cluster) | (1 << (j % CLUSTER)));
      masked.add(first);
      ids.setXYZW(
        k,
        first.getX(0) + j,
        j,
        Math.cos(j * TURN),
        Math.sin(j * TURN),
      );
    }
    for (const first of masked) first.needsUpdate = true;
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
    if (fine) Object.assign(shader.uniforms, fine.uniforms);
    let code = swap(
      shader.vertexShader,
      "void main() {",
      `void main() {
 int id=int(first.x+member.x);
 vec4 spot=texelFetch(treePlaces,ivec2(id%${ROW},id/${ROW}),0);
 ${fine ? "spot.y+=rise(spot.xz);" : ""}
 // Turn the cluster's heading by this tree's share of it.
 vec2 turn=vec2(first.z*member.y-first.w*member.z,first.w*member.y+first.z*member.z);
 float shown=floor(stand.w*(1.-.61*clamp((length(vec4(stand.xyz-treeView.xyz,treeView.w))-4800.)/2600.,0.,1.)));
 bool detailed=stand.w<0.;
 if(detailed)turn=first.zw;
 else if(float(gl_InstanceID*${CLUSTER})+member.x>=shown || (int(first.y) & (1 << int(member.x))) != 0)spot.w=0.;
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
 }else if(birch&&position.y>.1&&position.y<.7){
   branch.y+=.19+.116*normal.z;
   branch.xz*=.76;
 }
 if(!birch&&id%3==0)branch.xz*=.74;
 #ifdef TREE_SHADE
 // Map every skirt from dark needles to a snow cap independently of height.
 float shade=position.y==0.?-1.:(position.y>.72?1.17:.28);
 foliage=vec3(detailed?member.z:shade, float(birch),float(id%7)/7.);
 #endif
 vec3 transformed=vec3(turn.x*branch.x+turn.y*branch.z,branch.y,turn.x*branch.z-turn.y*branch.x)*spot.w+spot.xyz;
 `,
    );
    shader.vertexShader =
      "uniform highp sampler2D treePlaces;\nuniform vec4 treeView;\nattribute vec4 first;\nattribute vec4 stand;\nattribute vec3 member;\n" +
      (fine?.riseGLSL ?? "") +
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
    g.setAttribute(
      "first",
      new T.InstancedBufferAttribute(first, 4).setUsage(T.DynamicDrawUsage),
    );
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
   * ground pushed the eye away. The shadow key tracks cone
   * density and tiers as well as changes in which trees carry boughs.
   */
  function thin(eye, focus, pushed = 0, camera) {
    // Turning changes both in their last digits. Ignore moves under a meter.
    const { value: last } = view,
      range = Math.max(0, eye.distanceTo(focus) - pushed);
    select(eye, focus, range, camera);
    if (drawn && focus.distanceTo(last) + Math.abs(range - last.w) < 1)
      return `${drawn}/${revision}`;
    last.set(...focus, range);
    drawn = 0;
    for (const { geometry, userData } of group.children) {
      const close =
        range < 2000 && focus.distanceTo(geometry.boundingSphere.center) < 2500;
      // The eight-face overview has its own trunk and crown.
      const far = range > 4000;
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
    return `${drawn}/${revision}`;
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
