import * as T from "three";
import { boughs } from "./astra/boughs.js";
import { SIDES, TIERS, farSide, nearSide } from "./cones.js";
import { CLUSTER, ROW, TURN } from "./prepare.js";
import { swap } from "./shader.js";

// GPUs start instances slowly when each one is only a few triangles, so an
// instance is a cluster of trees. Placement comes from a texture with one texel
// per tree: x, y, z and size. The heading follows from its number in the block.

// No tree ever swaps its model in view. Each loses its detail over a stretch of
// the way, until nothing is left to see of it, and only then does a block stop
// drawing it. These distances, in meters, combine how far a tree is from the
// focus and how far the eye is, which is their average over a full turn. Turning
// the map therefore leaves every tree as it is.
const THIRD = [2300, 2950], // The last tier shrinks into the one below.
  FIFTH = [2700, 4200], // Five sides turn into four.
  THIN = [4600, 7700], // Distant stands lose most of their trees.
  LEAST = 0.39,
  // The share of a stand that is shrinking or growing at any time.
  FADE = 0.15;
const TIER = SIDES * CLUSTER * 3,
  // All tiers of the closest trees come first and the four-sided ones last, so
  // that each detail is one range of the index.
  RANGES = {
    near: [0, 3 * TIER],
    middle: [TIER, 2 * TIER],
    far: [3 * TIER, 8 * CLUSTER * 3],
  };
// Boughs cover the trees this close to the eye, and those this close to the
// focus. They grow out of the cones as a tree comes within reach and while the
// eye comes down between the two heights, as much with each step of a zoom.
const FRONT = { reach: 800, from: 2000, to: 800 },
  MIDDLE = { reach: 600, from: 1800, to: 650 };
// The most trees with boughs at once, far from and close to the focus.
const SLOTS = [400, 4000];
const BIRCH = 11; // Every eleventh tree is one.
const growth = ({ from, to }, range) =>
  T.MathUtils.clamp(Math.log(from / range) / Math.log(from / to), 0, 1);

// Each side needs its own flat normal, so the base vertex that starts a side
// carries that side's normal and the shader reads it with `flat` interpolation.
// The apex is shared. `bend` and `lean` are the place and the normal of a vertex
// once its detail is gone.
function cones(firstVertex) {
  const position = [],
    normal = [],
    bend = [],
    lean = [],
    member = [],
    index = [],
    far = [];
  const triangle = (list, a, apex, b) =>
    firstVertex ? list.push(a, apex, b) : list.push(apex, b, a);
  for (const tier of TIERS)
    for (let n = 0; n < CLUSTER; n++) {
      const start = position.length / 3,
        apex = start + SIDES,
        { sides } = tier.far;
      for (let i = 0; i < SIDES; i++) {
        const near = nearSide(tier, i),
          plain = farSide(tier, i % sides);
        position.push(...near.a);
        normal.push(...near.normal);
        bend.push(...plain.a);
        lean.push(...plain.normal);
        triangle(index, start + i, apex, start + ((i + 1) % SIDES));
        if (sides < SIDES && i < sides)
          triangle(far, start + i, apex, start + ((i + 1) % sides));
      }
      position.push(0, tier.tip, 0);
      bend.push(0, tier.tip, 0);
      normal.push(0, 1, 0);
      lean.push(0, 1, 0);
      for (let i = 0; i <= SIDES; i++)
        member.push(n, Math.cos(n * TURN), Math.sin(n * TURN));
    }
  const g = new T.BufferGeometry();
  for (const [name, values] of Object.entries({
    position,
    normal,
    bend,
    lean,
    member,
  }))
    g.setAttribute(name, new T.Float32BufferAttribute(values, 3));
  g.setIndex([...index, ...far]);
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
  // leading share is an even thinning. The last trees of the share shrink away.
  // The shader hides those past it, because an instance can only stop at a whole
  // cluster.
  const view = { value: new T.Vector4() }, // Focus, and its distance to the eye.
    share = (block, { x, y, z, w }) =>
      T.MathUtils.mapLinear(
        T.MathUtils.clamp(
          Math.hypot(block.x - x, block.y - y, block.z - z, w),
          ...THIN,
        ),
        ...THIN,
        1 + FADE,
        LEAST,
      );
  const hero = new T.Group(),
    species = [false, true].map((birch) => {
      const mesh = new T.Mesh(boughs(SLOTS[1], birch));
      mesh.name = "Snow boughs";
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      hero.add(mesh);
      return mesh;
    });

  const frustum = new T.Frustum(),
    projection = new T.Matrix4(),
    crown = new T.Sphere();
  const masked = new Set(),
    picks = [], // Block and number of each tree that could have boughs.
    levels = new Uint32Array(512);
  /**
   * Choose the trees with boughs, for an eye at some distance from `focus`, and
   * grow them.
   */
  function select(eye, focus, range, camera) {
    const front = growth(FRONT, range),
      middle = growth(MIDDLE, range);
    if (!front && !masked.size) return;
    if (camera)
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
    /** How far the boughs of the tree at `crown` have grown, from 0 to 1. */
    const grown = (from, { reach }, vary, most) =>
      most &&
      most *
        (1 -
          T.MathUtils.smoothstep(
            crown.center.distanceToSquared(from) / (reach * reach * vary),
            0.1,
            1,
          ));
    let n = 0;
    levels.fill(0);
    for (const { geometry, userData } of group.children) {
      const bounds = geometry.boundingSphere;
      if (
        (!front || bounds.distanceToPoint(eye) > FRONT.reach) &&
        (!middle || bounds.distanceToPoint(focus) > MIDDLE.reach)
      )
        continue;
      const { first } = geometry.attributes,
        start = first.getX(0);
      for (let j = 0; j < userData.trees; j++) {
        const id = start + j,
          // Vary the reach by tree to avoid a visible ring.
          vary = 1 - ((id * 73) % 256) / 1024;
        crown.center.fromArray(places, id * 4);
        const amount = Math.max(
          grown(eye, FRONT, vary, front),
          grown(focus, MIDDLE, vary, middle),
        );
        if (amount <= 0) continue;
        const size = places[id * 4 + 3];
        crown.center.y += size * 0.5;
        crown.radius = size * 0.65 + 5;
        if (camera && !frustum.intersectsSphere(crown)) continue;
        const pick = (picks[n++] ??= {});
        pick.first = first;
        pick.j = j;
        pick.amount = amount;
        levels[Math.min(511, Math.floor(amount * 512))]++;
      }
    }
    // With more trees than slots, hold all boughs back by as much as the first
    // tree without a slot has grown. None then shows a boundary.
    const slots = T.MathUtils.lerp(...SLOTS, middle ** 1.2);
    let held = 0;
    if (n > slots) {
      let level = 511,
        kept = 0;
      while (kept + levels[level] <= slots) kept += levels[level--];
      held = Math.min(0.99, (level + 1 - (slots - kept) / levels[level]) / 512);
    }
    const counts = [0, 0];
    let count = 0,
      moved = false,
      swapped = false;
    for (let k = 0; k < n && count < SLOTS[1]; k++) {
      const pick = picks[k],
        { first, j, amount } = pick;
      if (amount <= held) continue;
      // Keep the list in order, with the chosen trees in front.
      picks[k] = picks[count];
      picks[count++] = pick;
      const id = first.getX(0) + j,
        kind = +(id % BIRCH === 0),
        now = (amount - held) / (1 - held),
        ids = species[kind].geometry.attributes.first,
        at = counts[kind]++;
      if (ids.getX(at) !== id) swapped = true;
      else if (Math.abs(ids.getY(at) - now) < 0.001) continue;
      moved = true;
      ids.setXYZW(at, id, now, Math.cos(j * TURN), Math.sin(j * TURN));
    }
    species.forEach((mesh, i) => {
      const { geometry } = mesh,
        { first } = geometry.attributes;
      if (geometry.instanceCount !== counts[i]) swapped = true;
      geometry.instanceCount = counts[i];
      mesh.visible = counts[i] > 0;
      if (!moved || !counts[i]) return;
      first.clearUpdateRanges();
      first.addUpdateRange(0, 4 * counts[i]);
      first.needsUpdate = true;
    });
    if (!swapped) return;
    // One bit per cone in its 16-tree cluster. Only blocks that gained
    // or lost boughs need to send their small instance buffers again.
    for (const first of masked) {
      for (let k = 0; k < first.count; k++) first.setY(k, 0);
      first.needsUpdate = true;
    }
    masked.clear();
    for (let k = 0; k < count; k++) {
      const { first, j } = picks[k],
        cluster = Math.floor(j / CLUSTER);
      first.setY(cluster, first.getY(cluster) | (1 << (j % CLUSTER)));
      first.needsUpdate = true;
      masked.add(first);
    }
  }
  const [{ base: third, radius, far: last }] = TIERS,
    shrink = last.radius / radius;
  const ramp = ([from, to], at) =>
    `clamp((${at}-${from.toFixed(1)})/${(to - from).toFixed(1)},0.,1.)`;
  // Replace the standard placement with the lookup above. Shadows have no detail
  // that follows the view: they show every tree in its plainest shape, so they
  // stay as they are while the map moves.
  function place(shader) {
    shader.uniforms.treePlaces = { value: texture };
    shader.uniforms.treeView = view;
    let code = swap(
      shader.vertexShader,
      "void main() {",
      `
 // Slender birches have a pale trunk and narrower, higher crown.
 vec3 slender(vec3 p){
   if(p.y<.01)p.xz*=.16;
   else if(p.y<.4){p.y=.43;p.xz*=.76;}
   return p;
 }
 void main() {
 int id=int(first.x+member.x);
 vec4 spot=texelFetch(treePlaces,ivec2(id%${ROW},id/${ROW}),0);
 bool detailed=stand.w<0.,birch=(id%${BIRCH})==0;
 // Turn the cluster's heading by this tree's share of it.
 vec2 turn=detailed?first.zw:vec2(first.z*member.y-first.w*member.z,first.w*member.y+first.z*member.z);
 // How much of the detail is gone.
 float plain=1.,at=length(vec4(spot.xyz-treeView.xyz,treeView.w));
 vec3 shape=position,rough=bend;
 #ifdef TREE_SHADE
 if(detailed){
   plain=1.-first.y;
   if(!birch&&id%3==0)shape.xz*=.74;
   // The core starts as the cone that it replaces.
   if(member.y>.5&&abs(bend.y-${third.toFixed(3)})<.001)rough.xz*=mix(1.,${shrink.toFixed(4)},${ramp(THIRD, "at")});
   if(birch&&member.y>.5)rough=slender(rough);
 }else{
   plain=position.y>.6?${ramp(THIRD, "at")}:${ramp(FIFTH, "at")};
   float shown=stand.w*mix(${(1 + FADE).toFixed(3)},${LEAST.toFixed(3)},clamp((length(vec4(stand.xyz-treeView.xyz,treeView.w))-${THIN[0].toFixed(1)})/${(THIN[1] - THIN[0]).toFixed(1)},0.,1.));
   spot.w*=clamp((shown-float(gl_InstanceID*${CLUSTER})-member.x)/(${FADE.toFixed(3)}*stand.w),0.,1.);
   if((int(first.y) & (1 << int(member.x))) != 0)spot.w=0.;
 }
 #endif
 if(birch&&!detailed){shape=slender(shape);rough=slender(rough);}
 vec3 branch=mix(shape,rough,plain);
 `,
    );
    code = swap(
      code,
      "#include <beginnormal_vertex>",
      `
 vec3 tilt=mix(normal,lean,plain);
 vec3 objectNormal=vec3(turn.x*tilt.x+turn.y*tilt.z,tilt.y,turn.x*tilt.z-turn.y*tilt.x);
 `,
    );
    code = swap(
      code,
      "#include <begin_vertex>",
      `
 #ifdef TREE_SHADE
 // The boughs start in the colors of the cone that they grow from.
 bool needles=detailed&&member.y<.5;
 // Fresh snow on top of them brightens evenly as the eye comes close.
 float cover=member.z>.4&&!birch?mix(.89+.3*member.z,member.z,smoothstep(300.,1000.,treeView.w)):member.z;
 foliage=vec4(needles?mix(cover,branch.y,plain):branch.y,float(birch),float(id%7)/7.,needles?plain:1.);
 #endif
 vec3 transformed=vec3(turn.x*branch.x+turn.y*branch.z,branch.y,turn.x*branch.z-turn.y*branch.x)*spot.w+spot.xyz;
 `,
    );
    shader.vertexShader =
      "uniform highp sampler2D treePlaces;\nuniform vec4 treeView;\nattribute vec4 first;\nattribute vec4 stand;\nattribute vec3 member,bend,lean;\n" +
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
      "varying vec4 foliage;\nflat varying vec3 vNormal;\nflat varying vec4 shadowLift;\n";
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
      stands = new Float32Array([...stand, trees]);
    g.setIndex(tree.index);
    for (const name of ["position", "normal", "bend", "lean", "member"])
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
    let drawn;
    mesh.onBeforeShadow = () => {
      drawn = [g.instanceCount, g.drawRange.start, g.drawRange.count];
      g.instanceCount = count;
      g.setDrawRange(...RANGES.far);
    };
    mesh.onAfterShadow = () => {
      g.instanceCount = drawn[0];
      g.setDrawRange(drawn[1], drawn[2]);
    };
    group.add(mesh);
  }
  let started = false;
  /**
   * Give the forest the detail for an eye that turns around `focus`. Leaves out
   * what the ground pushed the eye away.
   */
  function thin(eye, focus, pushed = 0, camera) {
    // Turning changes both in their last digits. Ignore moves under a meter.
    const { value: last } = view,
      range = Math.max(0, eye.distanceTo(focus) - pushed);
    if (!started || focus.distanceTo(last) + Math.abs(range - last.w) >= 1) {
      started = true;
      last.set(...focus, range);
      for (const { geometry, userData } of group.children) {
        const { center, radius } = geometry.boundingSphere,
          // No tree of the block counts as closer than this.
          least = Math.hypot(
            Math.max(0, focus.distanceTo(center) - radius),
            range,
          );
        geometry.setDrawRange(
          ...RANGES[
            least >= FIFTH[1] ? "far" : least >= THIRD[1] ? "middle" : "near"
          ],
        );
        geometry.instanceCount = Math.ceil(
          (userData.trees * Math.min(1, share(center, last))) / CLUSTER,
        );
      }
    }
    select(eye, focus, range, camera);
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
