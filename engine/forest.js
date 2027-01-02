import * as T from "three";
import { boughs } from "./astra/boughs.js";
import { BIRCH, TIERS, side } from "./cones.js";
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
const THIRD = [2300, 2950], // The last skirt shrinks into the one below.
  SECOND = [2700, 4200], // Two skirts turn into one.
  THIN = [4600, 7700], // Distant stands lose most of their trees.
  LEAST = 0.39,
  // The share of a stand that is shrinking or growing at any time.
  FADE = 0.15;
// The skirts that go come first and last, so that each detail is one range of
// the index: 15, 10 and 7 triangles a tree.
const SIDE = CLUSTER * 3,
  RANGES = {
    near: [0, 15 * SIDE],
    middle: [5 * SIDE, 10 * SIDE],
    far: [5 * SIDE, 7 * SIDE],
  };
// At 36 degrees a tree 30 m high spans about 3% of the screen at 1,500 m.
// The wider vertical field on upright phones brings the cutoff closer.
const SLOTS = 4000,
  ELEVENTH = 11; // So often a tree is a birch.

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
    index = [];
  TIERS.forEach((tier, t) => {
    const { sides, tip, far } = tier,
      plain = { ...tier, ...far };
    for (let n = 0; n < CLUSTER; n++) {
      const start = position.length / 3,
        apex = start + sides;
      for (let i = 0; i < sides; i++) {
        const now = side(tier, i),
          then = side(plain, i),
          next = start + ((i + 1) % sides);
        position.push(...now.a);
        normal.push(...now.normal);
        // The last number marks the skirt that goes first.
        bend.push(...then.a, +!t);
        lean.push(...then.normal);
        if (firstVertex) index.push(start + i, apex, next);
        else index.push(apex, next, start + i);
      }
      position.push(0, tip, 0);
      bend.push(0, plain.tip, 0, +!t);
      normal.push(0, 1, 0);
      lean.push(0, 1, 0);
      for (let i = 0; i <= sides; i++)
        member.push(n, Math.cos(n * TURN), Math.sin(n * TURN));
    }
  });
  const g = new T.BufferGeometry();
  for (const [name, values, size] of [
    ["position", position, 3],
    ["normal", normal, 3],
    ["bend", bend, 4],
    ["lean", lean, 3],
    ["member", member, 3],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(values, size));
  g.setIndex(index);
  return g;
}

/** Draw the forest that `prepare` planted. `fine` is the streamed ground, if any. */
export function forest({ places, rows, blocks, sprays }, gl, fine) {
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
  const atlas = new T.Texture(sprays);
  atlas.minFilter = T.LinearMipmapLinearFilter;
  atlas.needsUpdate = !!sprays;
  const materials = new Map();
  // Terrain selects the normal or hazard material before each view. Only the
  // two close batches need UVs and discard. Keep early depth on whole stands.
  function detailed(base) {
    if (!materials.has(base)) {
      const mat = base.clone();
      mat.defines = { BOUGHS: 1 };
      mat.alphaToCoverage = true;
      mat.customProgramCacheKey = () =>
        base.customProgramCacheKey() + "-sprays";
      mat.onBeforeCompile = (s, renderer) => {
        base.onBeforeCompile(s, renderer);
        paint(s);
        if (renderer.getRenderTarget()?.samples) feather(s);
      };
      materials.set(base, mat);
    }
    return materials.get(base);
  }
  // Size sparse maps by the densest block. On a full map the two species
  // share a draw budget, with room for local variation in the birch count.
  const largest = blocks.reduce((n, b) => Math.max(n, b.trees), 0),
    capacity = Math.min(SLOTS, Math.min(blocks.length, 8) * largest),
    hero = new T.Group(),
    species = [false, true].map((birch) => {
      const slots = birch ? Math.ceil((capacity * 2) / ELEVENTH) : capacity,
        mesh = new T.Mesh(boughs(slots, birch));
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
  // Perspective divides by forward depth. Using the length of the sight
  // line instead would shrink the boughs on both sides of a wide view.
  function select(eye, range, camera) {
    if (sprays === null) return;
    // Fade the entire view before the distant stands start losing skirts.
    // A shallow overview can still see trees close to the eye.
    const detail = T.MathUtils.clamp((1800 - range) / 640, 0, 1);
    if (!detail && !masked.size) return;
    const perspective = camera?.isPerspectiveCamera,
      reach = perspective ? 490 * camera.projectionMatrix.elements[5] : 1200,
      slots = perspective
        ? Math.min(capacity, Math.ceil(2400 * camera.aspect))
        : capacity;
    if (camera)
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
    // The clip-space w row of a perspective camera is positive into the view.
    const m = projection.elements;
    const depth = (p) =>
      perspective
        ? m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15]
        : p.distanceTo(eye);
    let n = 0;
    levels.fill(0);
    for (const { geometry, userData } of group.children) {
      if (!detail) break;
      const bounds = geometry.boundingSphere;
      if (
        depth(bounds.center) - bounds.radius >= reach ||
        (camera && !frustum.intersectsSphere(bounds))
      )
        continue;
      const { hidden } = geometry.attributes,
        start = userData.start;
      for (let j = 0; j < userData.trees; j++) {
        const id = start + j,
          size = places[id * 4 + 3];
        crown.center.fromArray(places, id * 4);
        crown.center.y += size * 0.5;
        // Spread the tail of the transition across neighboring trees.
        const vary = 1 - ((id * 73) % 256) / 2048;
        const amount = 1 - Math.max(0, depth(crown.center)) / (reach * vary);
        if (amount <= 0) continue;
        crown.radius = size * 0.65 + 5;
        if (camera && !frustum.intersectsSphere(crown)) continue;
        const pick = (picks[n++] ??= {});
        pick.hidden = hidden;
        pick.id = id;
        pick.j = j;
        pick.amount = amount;
        levels[Math.min(511, Math.floor(amount * 512))]++;
      }
    }
    // With more trees than slots, hold all boughs back by as much as the first
    // tree without a slot has grown. None then shows a boundary.
    let held = 0;
    if (n > slots) {
      let level = 511,
        kept = 0;
      while (kept + levels[level] <= slots) kept += levels[level--];
      held = (level + 1) / 512;
    }
    const counts = [0, 0];
    let count = 0,
      moved = false,
      swapped = false;
    for (let k = 0; k < n; k++) {
      const pick = picks[k],
        { id, j, amount } = pick;
      if (amount <= held) continue;
      const kind = +(id % ELEVENTH === 0),
        ids = species[kind].geometry.attributes.packedTree;
      if (counts[kind] === ids.count) continue;
      // Keep the list in order, with the chosen trees in front.
      picks[k] = picks[count];
      picks[count++] = pick;
      // A zoom moves distant crowns farther in one step. Avoid concentrating
      // most of the growth halfway through the transition.
      const depthRatio = (1 - amount) / (1 - held),
        now = detail * (1 - depthRatio * depthRatio * (2 - depthRatio)),
        at = counts[kind]++;
      // Two words address the placement texture, one measures growth and
      // one stores the heading in turns. A full revolution wraps to zero.
      if (ids.getX(at) + ids.getY(at) * 65536 !== id) swapped = true;
      else if (Math.abs(ids.getZ(at) / 65535 - now) < 0.001) continue;
      moved = true;
      ids.setXYZW(
        at,
        id & 65535,
        id >>> 16,
        Math.round(now * 65535),
        Math.round((j * TURN * 65536) / (2 * Math.PI)) & 65535,
      );
    }
    species.forEach((mesh, i) => {
      const { geometry } = mesh,
        { packedTree: first } = geometry.attributes;
      if (geometry.instanceCount !== counts[i]) swapped = true;
      geometry.instanceCount = counts[i];
      mesh.visible = counts[i] > 0;
      if (mesh.visible && sprays)
        mesh.material = detailed(group.children[0].material);
      if (!moved || !counts[i]) return;
      first.clearUpdateRanges();
      first.addUpdateRange(0, 4 * counts[i]);
      first.needsUpdate = true;
    });
    if (!swapped) return;
    // One bit per cone in its 16-tree cluster. Only blocks that gained
    // or lost boughs need to send their small instance buffers again.
    for (const hidden of masked) {
      hidden.array.fill(0);
      hidden.needsUpdate = true;
    }
    masked.clear();
    for (let k = 0; k < count; k++) {
      const { hidden, j } = picks[k],
        cluster = Math.floor(j / CLUSTER);
      hidden.array[cluster] |= 1 << (j % CLUSTER);
      hidden.needsUpdate = true;
      masked.add(hidden);
    }
  }
  const shrink = TIERS[0].far.radius / TIERS[0].radius;
  const ramp = ([from, to], at) =>
    `clamp((${at}-${from.toFixed(1)})/${(to - from).toFixed(1)},0.,1.)`;
  // Replace the standard placement with the lookup above. Shadows have no detail
  // that follows the view: they show every tree in its plainest shape, so they
  // stay as they are while the map moves.
  function place(shader) {
    shader.uniforms.treePlaces = { value: texture };
    shader.uniforms.treeView = view;
    if (fine) Object.assign(shader.uniforms, fine.uniforms);
    let code = swap(
      shader.vertexShader,
      "void main() {",
      `
 // The crown of a birch starts higher and is narrower.
 vec3 slender(vec3 p,vec3 n){
   return p.y>.1&&p.y<.7?vec3(p.x*${BIRCH.width},p.y+${BIRCH.raise}+${BIRCH.vary}*n.z,p.z*${BIRCH.width}):p;
 }
 void main() {
 #ifdef BOUGHS
 float angle=packedTree.w*(6.28318530718/65536.);
 vec4 first=vec4(packedTree.x+65536.*packedTree.y,packedTree.z/65535.,cos(angle),sin(angle));
 #else
 vec4 first=vec4(blockStart+float(gl_InstanceID*${CLUSTER}),hidden,heading);
 #endif
 int id=int(first.x+member.x);
 vec4 spot=texelFetch(treePlaces,ivec2(id%${ROW},id/${ROW}),0);
 ${fine ? "spot.y+=rise(spot.xz);" : ""}
 #ifdef BOUGHS
 const bool detailed=true;
 #else
 const bool detailed=false;
 #endif
 bool birch=(id%${ELEVENTH})==0;
 // Turn the cluster's heading by this tree's share of it.
 vec2 turn=detailed?first.zw:vec2(first.z*member.y-first.w*member.z,first.w*member.y+first.z*member.z);
 // How much of the detail is gone.
 float plain=1.,at=length(vec4(spot.xyz-treeView.xyz,treeView.w));
 vec3 shape=position,rough=bend.xyz;
 #ifdef TREE_SHADE
 if(detailed){
   plain=1.-first.y;
   // The core starts as the plain tree that it replaces.
   if(member.y>2.5){
     if(bend.w>.5)rough.xz*=mix(1.,${shrink.toFixed(4)},${ramp(THIRD, "at")});
     if(birch)rough=slender(rough,normal);
   }
 }else{
   plain=bend.w>.5?${ramp(THIRD, "at")}:${ramp(SECOND, "at")};
   float shown=stand.w*mix(${(1 + FADE).toFixed(3)},${LEAST.toFixed(3)},clamp((length(vec4(stand.xyz-treeView.xyz,treeView.w))-${THIN[0].toFixed(1)})/${(THIN[1] - THIN[0]).toFixed(1)},0.,1.));
   spot.w*=clamp((shown-float(gl_InstanceID*${CLUSTER})-member.x)/(${FADE.toFixed(3)}*stand.w),0.,1.);
   if((int(first.y) & (1 << int(member.x))) != 0)spot.w=0.;
 }
 #endif
 if(birch&&!detailed){shape=slender(shape,normal);rough=slender(rough,lean);}
 vec3 branch=mix(shape,rough,plain);
 if(!birch){
   float form=float(id%3);
   float width=form==0.?.74:1.;
   #ifdef BOUGHS
   float profile=form==0.?.68+.24*branch.y:form==1.?1.09:.89-.24*branch.y;
   width=mix(profile,width,plain);
   branch.x+=.055*branch.y*(1.-plain)*(float(id%13)/6.-1.);
   #endif
   branch.xz*=width;
 }
 `,
    );
    code = swap(
      code,
      "#include <beginnormal_vertex>",
      `
 #ifdef BOUGHS
 vec3 tilt=normal;
 #else
 vec3 tilt=mix(normal,lean,plain);
 #endif
 vec3 objectNormal=vec3(turn.x*tilt.x+turn.y*tilt.z,tilt.y,turn.x*tilt.z-turn.y*tilt.x);
 `,
    );
    code = swap(
      code,
      "#include <begin_vertex>",
      `
 #ifdef TREE_SHADE
 // Every skirt goes from dark needles to a snow cap, independently of height.
 float shade=bend.y==0.?-1.:(bend.y>.72?1.17:.28);
 foliage=vec4(shade,float(birch),float(id%7)/7.,-1.);
 #ifdef BOUGHS
 spray=vec4(uv,member.y,first.y);
 if(member.y==1.)foliage.x=position.y;
 // Skirts become sprays near the trunk. Only the middle of a spray is solid, so
 // its cut edge comes with growth.
 if(member.y==3.){
   vec2 heart=.5*floor(2.*uv)+.25;
   spray.xyz=vec3(mix(heart,uv,.3+.7*first.y),1.);
 }
 #endif
 #endif
 vec3 transformed=vec3(turn.x*branch.x+turn.y*branch.z,branch.y,turn.x*branch.z-turn.y*branch.x)*spot.w+spot.xyz;
 `,
    );
    shader.vertexShader =
      `uniform highp sampler2D treePlaces;
      uniform vec4 treeView;
      #ifdef BOUGHS
        attribute vec4 packedTree;
      #else
        attribute float blockStart,hidden;
        attribute vec2 heading;
      #endif
      attribute vec4 stand;
      attribute vec4 bend;
      attribute vec3 member,lean;
      ` +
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
    const close = shader.defines?.BOUGHS;
    const qualifier = close ? "" : "flat ";
    const varyings = `varying vec4 foliage;
      ${close ? "varying vec4 spray;" : ""}
      ${qualifier}varying vec3 vNormal;
      ${qualifier}varying vec4 shadowLift;
    `;
    if (close) {
      shader.uniforms.sprays = { value: atlas };
      shader.fragmentShader =
        "uniform sampler2D sprays;\n" +
        swap(
          shader.fragmentShader,
          "#include <normal_fragment_maps>",
          `
        vec4 pigment=texture2D(sprays,spray.xy);
        bool needles=abs(spray.z-1.)<.5;
        // An edge-on spray stretches its texels into thin streaks. Fade
        // the cutout with the ratio of projected area to squared span.
        vec2 dx=dFdx(spray.xy),dy=dFdy(spray.xy);
        float area=abs(dx.x*dy.y-dx.y*dy.x);
        float span=dot(dx,dx)+dot(dy,dy);
        float edge=clamp(1.-6.*area/max(span,1e-12),0.,1.);
        if(needles && pigment.a<.47+edge*spray.w) discard;
      `,
        );
    }
    shader.vertexShader = swap(
      swap(shader.vertexShader, "#include <normal_pars_vertex>", varyings),
      "#include <shadowmap_vertex>",
      `
 #if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
 vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*worldPosition;
 shadowLift=directionalShadowMatrix[0]*vec4(inverseTransformDirection(transformedNormal,viewMatrix)*directionalLightShadows[0].shadowNormalBias,0.);
 #endif
 `,
    );
    shader.fragmentShader = swap(
      swap(shader.fragmentShader, "#include <normal_pars_fragment>", varyings),
      "vDirectionalShadowCoord[ i ]",
      "vDirectionalShadowCoord[ i ]+shadowLift",
    );
  }

  const shadow = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  shadow.onBeforeCompile = place;
  shadow.customProgramCacheKey = () => "tree-shadow";
  const group = new T.Group();
  // All blocks start at the same heading. One rotation table serves every
  // block, so each cluster only needs its 16-bit visibility mask.
  const longest = Math.ceil(largest / CLUSTER);
  const turns = new Float32Array(longest * 2);
  for (let i = 0; i < longest; i++) {
    turns[2 * i] = Math.cos(i * CLUSTER * TURN);
    turns[2 * i + 1] = Math.sin(i * CLUSTER * TURN);
  }
  const headings = new T.InstancedBufferAttribute(turns, 2);
  for (const { start, stand, radius, trees } of blocks) {
    const g = new T.InstancedBufferGeometry(),
      count = Math.ceil(trees / CLUSTER),
      stands = new Float32Array([...stand, trees]);
    g.setIndex(tree.index);
    for (const name of ["position", "normal", "bend", "lean", "member"])
      g.setAttribute(name, tree.attributes[name]);
    g.setAttribute("heading", headings);
    g.setAttribute(
      "blockStart",
      new T.InstancedBufferAttribute(
        new Float32Array([start]),
        1,
        false,
        count,
      ),
    );
    g.setAttribute(
      "hidden",
      new T.InstancedBufferAttribute(new Uint16Array(count), 1).setUsage(
        T.DynamicDrawUsage,
      ),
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
    mesh.userData.start = start;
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
            least >= SECOND[1] ? "far" : least >= THIRD[1] ? "middle" : "near"
          ],
        );
        geometry.instanceCount = Math.ceil(
          (userData.trees * Math.min(1, share(center, last))) / CLUSTER,
        );
      }
    }
    select(eye, range, camera);
  }
  return {
    group,
    hero,
    shade,
    thin,
    /** Set the vertex convention again after the GPU context comes back. */
    restore: convention,
    dispose() {
      atlas.dispose();
      for (const mat of materials.values()) mat.dispose();
      texture.dispose();
      shadow.dispose();
    },
  };
}

/**
 * A cutout covers whole pixels, and samples only smooth the edges of triangles.
 * Cover as many samples as a spray fills of the pixel.
 */
function feather(shader) {
  shader.fragmentShader = swap(
    shader.fragmentShader,
    "if(needles && pigment.a<.47+edge*spray.w) discard;",
    `
    if(needles){
      diffuseColor.a=clamp((pigment.a-.47-edge*spray.w)/clamp(fwidth(pigment.a),.001,.5)+.5,0.,1.);
      if(diffuseColor.a==0.)discard;
    }
    `,
  );
}

// Apply the same fog, trail tint, snow palette and shadow as the plain tree.

function paint(shader) {
  // Interpolate filtered light across each spray. A tuft is small relative
  // to the shadow texels, and overlapping branches then pay once per vertex.
  const light = "varying float canopyLight;\n";
  shader.vertexShader =
    light +
    "uniform highp sampler2DShadow sunDepth;\n" +
    swap(
      shader.vertexShader,
      "#include <fog_vertex>",
      `
    #include <fog_vertex>
    #if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
      vec4 point=vDirectionalShadowCoord[0]+shadowLift;
      vec3 atSun=point.xyz/point.w;
      atSun.z+=directionalLightShadows[0].shadowBias;
      canopyLight=any(lessThan(atSun,vec3(0.)))||any(greaterThan(atSun,vec3(1.)))?1.:texture(sunDepth,atSun);
    #else
      canopyLight=1.;
    #endif
    // A lower branch sees more snow. The projected ground hemisphere
    // shrinks as the crown normal tilts toward the sky.
    // Negative keeps the plain skirt cap throughout the transition.
    foliage.w=-1.-(1.-objectNormal.y)*max(0.,1.-position.y);
    `,
    );
  shader.fragmentShader =
    light +
    swap(
      shader.fragmentShader,
      "getShadow( sunDepth, directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ]+shadowLift )",
      "canopyLight",
    );
  shader.fragmentShader = swap(
    shader.fragmentShader,
    "tone+=smoothstep(.7,1.02,level)*.06;",
    `
    float daylight=night||deck>0.?0.:1.-cloudiness;
    float bounce=daylight*toSun.y*(-1.-foliage.w)*(1.-sun);
    vec3 closeColor;
    if(needles){
      float load=foliage.z;
      float rim=1.-abs(dot(normal,normalize(vViewPosition)));
      vec3 green=mix(woodsDark,woodsLight,.16+sun*.77);
      green*=.82+.58*pigment.g+.12*load;
      // The shadow map sees an opaque cone. Its outer needles still
      // transmit some light at grazing angles even in the cone's shade.
      float forward=max(0.,dot(normalize(loc-cameraPosition),toSun));
      forward*=forward;
      float glow=forward*forward*daylight*clamp(2.-2.5*toSun.y,0.,1.);
      green+=vec3(.74,.34,.08)*glow*(.29+rim)*(.22+.78*canopyLight);
      float sheen=rim*rim*sun*daylight;
      vec3 snowLight=mix(shade,snow,.04+.89*sun)+vec3(.12,.14,.17)*sheen;
      float cover=smoothstep(.52,.94,pigment.r+.22*load-.23+.19*level);
      closeColor=mix(green,snowLight,cover)*mix(.62,1.,smoothstep(.04,.39,foliage.x));
      closeColor+=vec3(.08,.16,.25)*bounce;
      closeColor*=.18+.81*pigment.b;
    } else {
      float grain=2.*pigment.g-1.;
      closeColor=foliage.y>.5?mix(shade,snow,sun)*(.73+.05*grain):
        mix(woodsDark,vec3(.52,.31,.19),.28+.48*sun+.07*grain);
      closeColor+=vec3(.08,.16,.25)*bounce;
    }
    tone=mix(tone,closeColor,spray.w);
    tone+=smoothstep(.7,1.02,level)*.06;
    `,
  );
}
