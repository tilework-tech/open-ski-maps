// Real ground close up. Tiles of 1 m survey heights arrive while somebody looks
// closely, and stand in for the drawn ground inside a disc around the view. The
// disc never reaches past the tiles that are there and fades to exactly the
// drawn ground at its rim, so there is no seam to hide. From farther away the
// whole disc shows less of the survey, so there is no step on the way closer.
import * as T from "three";
import { helper } from "./background.js";
import { DETAIL, clamp } from "./pack.js";
import { CENTI, KNOWN, surveyJob } from "./survey-tile.js";
import { swap } from "./shader.js";
import { tileStream } from "./stream.js";

const { tile } = DETAIL;
/** Fine ground belongs to views from closer than this, in meters. */
const CLOSE = 1200;
/** It comes in over this much of an approach. */
const APPROACH = 250;
/** From here inwards, the survey shows in full. */
const FULL = 550;
/** How fast the disc opens, in meters per second. */
const OPENING = 240;
/** How long the survey takes to rise out of the drawn ground, in seconds. */
const RISING = 1.6;
/** Shadows follow the ground in steps this large, of 1. */
const RELIGHT = 0.25;
/** The survey fades out between these distances from the rim. */
const FADE = [260, 70];
/**
 * The drawn ground sinks away from here inwards. Fine ground shows from a disc
 * of this size on, so that it always covers the hole.
 */
const SINK = FADE[1];
/** Side of a block of fine ground, and how far apart its nodes are by range. */
const BLOCK = 80;
const LEVELS = [
  { step: 1, until: 150 },
  { step: 2, until: 380 },
  { step: 4, until: 850 },
  { step: 10, until: Infinity },
];
/** Tiles whose files stay in memory, for a visitor who pans back and forth. */
const KEPT = 24;

/** The places that keep the drawn ground, because something stands on it. */
function footings({ lifts, trails, buildings, lodges }) {
  const out = [];
  /** A strip along a line. */
  const strip = (path, r, fade) => {
    for (let k = 1; k < path.length; k++) {
      const [[a, b], [c, d]] = [path[k - 1], path[k]],
        n = Math.ceil(Math.hypot(c - a, d - b) / r) || 1;
      for (let s = 0; s <= n; s++)
        out.push([a + ((c - a) * s) / n, b + ((d - b) * s) / n, r, fade]);
    }
  };
  for (const { path, archetype, surface } of lifts) {
    if (archetype === "carpet" || surface === "rope") strip(path, 9, 10);
    path.forEach(([x, z], k) => {
      const end = !k || k === path.length - 1;
      // Ramps and lines of waiting skiers reach this far from a station.
      out.push(end ? [x, z, 62, 30] : [x, z, 3, 24]);
    });
  }
  for (const { path, park } of trails) if (park) strip(path, 22, 12);
  for (const { path } of buildings) {
    const range = (k) => {
      const all = path.map((p) => p[k]);
      return [Math.min(...all), Math.max(...all)];
    };
    const [west, east] = range(0),
      [north, south] = range(1);
    out.push([
      (west + east) / 2,
      (north + south) / 2,
      Math.hypot(east - west, south - north) / 2 + 6,
      14,
    ]);
  }
  for (const { x, z } of lodges) out.push([x, z, 24, 14]);
  return out;
}

/**
 * One block of cells with a skirt, which hides the steps between two levels. A
 * cell also holds how far apart its nodes are, and a corner how much the block
 * has already taken the shape of the next level.
 */
function block(step, places) {
  const n = BLOCK / step,
    cell = [],
    index = [];
  const quad = (a, b, c, d) => index.push(a, b, d, b, c, d);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) cell.push(i * step, j * step, 0, step);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      quad(a, a + n + 1, a + n + 2, a + 1);
    }
  // Around the edge with the block on the left, so that the skirt faces out.
  const rim = [];
  for (let k = 0; k < n; k++) rim.push([k, 0]);
  for (let k = 0; k < n; k++) rim.push([n, k]);
  for (let k = n; k > 0; k--) rim.push([k, n]);
  for (let k = n; k > 0; k--) rim.push([0, k]);
  const first = cell.length / 4;
  for (const [i, j] of rim) cell.push(i * step, j * step, 2 * step, step);
  rim.forEach(([i, j], k) => {
    const next = (k + 1) % rim.length,
      [u, v] = rim[next];
    quad(j * (n + 1) + i, v * (n + 1) + u, first + next, first + k);
  });
  const g = new T.InstancedBufferGeometry();
  g.setAttribute("cell", new T.BufferAttribute(new Uint8Array(cell), 4));
  g.setIndex(new T.BufferAttribute(new Uint16Array(index), 1));
  g.setAttribute(
    "corner",
    new T.InstancedBufferAttribute(new Float32Array(3 * places), 3).setUsage(
      T.DynamicDrawUsage,
    ),
  );
  g.instanceCount = 0;
  return g;
}

/**
 * Streamed ground for a pack that has some. `near` is the drawn ground from
 * `prepare`. `wake` asks for another frame, and `add` puts something into the
 * scene and gets its shaders ready.
 */
export function survey(
  pack,
  near,
  { renderer, roomy, still, signal, wake, add, fetch: get = fetch },
) {
  const { radius, detail } = pack,
    gl = renderer.getContext(),
    count = roomy ? 4 : 3,
    side = count * tile,
    shape = helper(signal),
    files = new Map();
  let flats = null,
    kept = [];
  async function load(i, j, stop) {
    const key = detail.url(i, j);
    let bytes = null;
    if (detail.has(i, j)) {
      bytes = files.get(key);
      if (!bytes) {
        if (navigator.onLine === false) throw new Error("No connection");
        const response = await get(key, {
          signal: AbortSignal.any([signal, stop]),
        });
        if (!response.ok) throw new Error(key + " " + response.status);
        bytes = new Uint8Array(await response.arrayBuffer());
      }
    }
    flats ??= [...footings(pack), ...kept.flatMap((list) => list())];
    const made = await shape(surveyJob(pack, i, j, flats), bytes);
    // Only now is it known to be a tile, and not the page of a captive network.
    if (bytes) {
      files.delete(key);
      files.set(key, bytes);
      if (files.size > KEPT) files.delete(files.keys().next().value);
    }
    return made;
  }
  const stream = tileStream({
    count,
    width: 2 * radius,
    load,
    ready(slot, made) {
      put(slot, made);
      wake();
    },
  });

  // Everything on the GPU waits for the first close look. A sampler of whole
  // numbers needs such a texture from the start, because the trees have one.
  const whole = (data, width, height, format, type) => {
    const texture = new T.DataTexture(data, width, height, format, type);
    texture.needsUpdate = true;
    return texture;
  };
  const textures = {
    lift: whole(new Int16Array(1), 1, 1, T.RedIntegerFormat, T.ShortType),
    tilt: null,
    known: null,
    drawn: null,
  };
  const uniforms = {
    liftMap: { value: textures.lift },
    tiltMap: { value: null },
    knownMap: { value: null },
    drawnMap: { value: null },
    drawnRise: { value: new T.Vector2(...near.rise) },
    // The middle of the disc and how far it reaches.
    disc: { value: new T.Vector3() },
    // How much of the survey shows inside it, from 0 to 1.
    strength: { value: 0 },
  };
  const disc = uniforms.disc.value,
    strength = uniforms.strength;
  const share = (distance) =>
    strength.value *
    (1 - T.MathUtils.smoothstep(distance, disc.z - FADE[0], disc.z - FADE[1]));
  /** The drawn ground: a level below, and x and z of its normal above. */
  function drawnGround() {
    const { levels } = pack.drawn,
      { lean } = near,
      data = new Uint32Array(levels.length);
    for (let k = 0; k < data.length; k++)
      data[k] =
        levels[k] |
        ((lean[2 * k] + 128) << 16) |
        ((lean[2 * k + 1] + 128) << 24);
    return whole(
      data,
      pack.size,
      pack.size,
      T.RedIntegerFormat,
      T.UnsignedIntType,
    );
  }
  /** Storage without any pixels. Tiles fill it. */
  function storage(format, type, size = side) {
    const texture = new T.DataTexture(null, size, size, format, type);
    texture.source.dataReady = false;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    return texture;
  }
  // Heights of the survey over the drawn ground, every 2 m, for what moves on it.
  const half = side / 2;
  let coarse = null;
  function open() {
    textures.lift.dispose();
    textures.lift = storage(T.RedIntegerFormat, T.ShortType);
    textures.tilt = storage(T.RGFormat, T.UnsignedByteType);
    Object.assign(textures.tilt, {
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      anisotropy: 4,
    });
    textures.known = storage(T.RedFormat, T.UnsignedByteType, count * KNOWN);
    textures.known.minFilter = textures.known.magFilter = T.LinearFilter;
    textures.drawn = drawnGround();
    for (const [name, texture] of Object.entries(textures)) {
      texture.needsUpdate = true;
      renderer.initTexture(texture);
      uniforms[name + "Map"].value = texture;
    }
    coarse = new Int16Array(half * half);
  }
  let blurred = false,
    observe;
  function put([a, b], { lift, tilt, known }) {
    if (gl.isContextLost()) return;
    const { state, properties } = renderer;
    const send = (texture, format, type, data, size = tile) => {
      state.activeTexture(gl.TEXTURE0);
      state.bindTexture(
        gl.TEXTURE_2D,
        properties.get(texture).__webglTexture,
        gl.TEXTURE0,
      );
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        a * size,
        b * size,
        size,
        size,
        format,
        type,
        data,
      );
    };
    send(textures.lift, gl.RED_INTEGER, gl.SHORT, lift);
    send(textures.tilt, gl.RG, gl.UNSIGNED_BYTE, tilt);
    send(textures.known, gl.RED, gl.UNSIGNED_BYTE, known, KNOWN);
    observe?.(a, b, lift);
    blurred = true;
    for (let z = 0; z < tile; z += 2)
      for (let x = 0; x < tile; x += 2)
        coarse[((b * tile + z) / 2) * half + (a * tile + x) / 2] =
          lift[z * tile + x];
  }
  /** The smaller sizes of the normals, once for all tiles that just came. */
  function blur() {
    if (!blurred) return;
    blurred = false;
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(
      gl.TEXTURE_2D,
      renderer.properties.get(textures.tilt).__webglTexture,
      gl.TEXTURE0,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  const places = Math.ceil((stream.most * 2) / BLOCK + 2) ** 2,
    group = new T.Group(),
    meshes = LEVELS.map(({ step }) => {
      const mesh = new T.Mesh(block(step, places));
      let seen = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      // Ahead of the sunken ground, which then costs no shading.
      mesh.renderOrder = -1;
      // Blocks behind the eye cast shadows into the picture too.
      mesh.onBeforeShadow = (...[, , , , g]) => {
        seen = g.instanceCount;
        g.instanceCount = mesh.userData.all;
      };
      mesh.onAfterShadow = (...[, , , , g]) => (g.instanceCount = seen);
      group.add(mesh);
      return mesh;
    });
  group.name = "Fine ground";
  group.visible = false;
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4(),
    bounds = new T.Sphere(new T.Vector3(), 130),
    middle = bounds.center;
  /** Choose the blocks inside the disc, and how finely each is drawn. */
  function arrange(cam) {
    group.visible = disc.z > SINK;
    if (!group.visible) return;
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    const lists = LEVELS.map(() => ({ seen: [], rest: [] })),
      last = Math.ceil((2 * radius) / BLOCK) - 1,
      reach = disc.z + BLOCK * Math.SQRT1_2;
    const range = (v) => [
      Math.max(0, Math.floor((v + radius - disc.z) / BLOCK)),
      Math.min(last, Math.floor((v + radius + disc.z) / BLOCK)),
    ];
    const [west, east] = range(disc.x),
      [north, south] = range(disc.y);
    for (let j = north; j <= south; j++)
      for (let i = west; i <= east; i++) {
        middle.x = (i + 0.5) * BLOCK - radius;
        middle.z = (j + 0.5) * BLOCK - radius;
        if (Math.hypot(middle.x - disc.x, middle.z - disc.y) > reach) continue;
        middle.y = pack.height(middle.x, middle.z);
        const away = cam.position.distanceTo(middle),
          level = LEVELS.findIndex(({ until }) => away < until),
          { until } = LEVELS[level],
          half = ((LEVELS[level - 1]?.until ?? 0) + until) / 2;
        lists[level][frustum.intersectsSphere(bounds) ? "seen" : "rest"].push(
          i * BLOCK,
          j * BLOCK,
          until < Infinity ? clamp((away - half) / (until - half)) : 0,
        );
      }
    lists.forEach(({ seen, rest }, k) => {
      const { geometry, userData } = meshes[k],
        { corner } = geometry.attributes;
      corner.array.set(seen);
      corner.array.set(rest, seen.length);
      corner.clearUpdateRanges();
      corner.addUpdateRange(0, seen.length + rest.length);
      corner.needsUpdate = true;
      geometry.instanceCount = seen.length / 3;
      userData.all = (seen.length + rest.length) / 3;
    });
  }

  let wanted = 0,
    opened = false,
    compiled = false,
    due = 0, // How much of the survey belongs to this range.
    risen = 0, // How much of it has risen since it arrived.
    lit = 0;
  const discGLSL = `
 uniform vec3 disc; uniform float strength;
 // How much of the survey shows at a place, from 0 to 1.
 float surveyed(vec2 at){return strength*(1.-smoothstep(disc.z-${FADE[0]}.,disc.z-${FADE[1]}.,distance(at,disc.xy)));}
`,
    liftGLSL = `
 uniform highp isampler2D liftMap;
 float liftAt(ivec2 node){return float(texelFetch(liftMap,node%${side},0).r)*${CENTI};}
`;
  return {
    group,
    uniforms,
    // A close observer needs the same one-metre heights that go to the GPU.
    // Refill an existing window from the tile cache when it starts listening.
    observe(fn) {
      observe = fn;
      if (fn && opened) stream.forget();
      return { count, disc, share };
    },
    /** Sink the drawn ground where fine ground lies. Goes after `placeGround`. */
    sink(shader) {
      shader.uniforms.disc = uniforms.disc;
      shader.vertexShader =
        "uniform vec3 disc;\n" +
        swap(
          shader.vertexShader,
          "vec3 transformed=vec3(across.x,level,across.y);",
          `vec3 transformed=vec3(across.x,level,across.y);
 if(distance(across,disc.xy)<disc.z-${SINK}.)transformed.y-=600.;`,
        );
    },
    /** Let a shader read the blocks of fine ground. */
    lay(shader) {
      const { spacing } = near;
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        `${discGLSL}${liftGLSL}
 uniform highp usampler2D drawnMap;
 uniform vec2 drawnRise;
 attribute vec4 cell;
 attribute vec3 corner;
 vec4 drawnAt(ivec2 node){
  uint t=texelFetch(drawnMap,min(node,ivec2(${(2 * radius) / spacing})),0).r;
  vec2 tilt=(vec2(t>>16&255u,t>>24)-128.)/127.;
  return vec4(tilt.x,sqrt(max(0.,1.-dot(tilt,tilt))),tilt.y,float((t&65535u)>>1)*drawnRise.x+drawnRise.y);
 }
` +
        swap(
          swap(
            swap(
              shader.vertexShader,
              // The depth pass leaves out the normal, so this cannot wait for it.
              "void main() {",
              `void main() {
 // The last blocks end with the terrain.
 vec2 node=min(corner.xy+cell.xy,vec2(${2 * radius})),at=node/${spacing}.;
 ivec2 from=ivec2(floor(at));
 vec2 part=at-vec2(from);
 // On the same triangles as the drawn ground. Where the first and last corner
 // share a side, turn the square so that they do not.
 bool falls=(texelFetch(drawnMap,min(from,ivec2(${(2 * radius) / spacing})),0).r&1u)>0u;
 ivec2 start=falls?ivec2(0,1):ivec2(0),turnedX=falls?ivec2(1,1):ivec2(1,0),turnedY=falls?ivec2(0,0):ivec2(0,1);
 if(falls)part.y=1.-part.y;
 bool lower=part.x+part.y>=1.;
 vec4 drawn=(lower?drawnAt(from+turnedX+turnedY-start)*(part.x+part.y-1.):drawnAt(from+start)*(1.-part.x-part.y))
  +drawnAt(from+turnedX)*(lower?1.-part.y:part.x)
  +drawnAt(from+turnedY)*(lower?1.-part.x:part.y);
`,
            ),
            "#include <beginnormal_vertex>",
            "vec3 objectNormal=normalize(drawn.xyz);",
          ),
          "#include <begin_vertex>",
          `
 vec2 across=node-${radius}.;
 float much=surveyed(across),high=liftAt(ivec2(node));
 // Before the next level takes over, take its shape: that of its larger cells,
 // which are divided the same way.
 if(corner.z>0.){
  int next=cell.w<2.?2:cell.w<4.?4:10;
  ivec2 first=ivec2(node)/next*next;
  vec2 rest=(node-vec2(first))/float(next);
  bool past=rest.x+rest.y>=1.;
  high=mix(high,(past?liftAt(min(first+next,${2 * radius}))*(rest.x+rest.y-1.):liftAt(first)*(1.-rest.x-rest.y))
   +liftAt(min(first+ivec2(next,0),${2 * radius}))*(past?1.-rest.y:rest.x)
   +liftAt(min(first+ivec2(0,next),${2 * radius}))*(past?1.-rest.x:rest.y),corner.z);
 }
 vec3 transformed=vec3(across.x,drawn.w+much*high-cell.z,across.y);
`,
        );
    },
    /** Names for the fragment shader of fine ground. */
    parsGLSL: `${discGLSL} uniform sampler2D tiltMap,knownMap;
 vec3 leaning(vec2 stored){
  vec2 lean=(stored*255.-128.)/127.;
  return vec3(lean.x,sqrt(max(0.,1.-dot(lean,lean))),lean.y);
 }
`,
    /**
     * Turn the normal of the elevation grid into that of the survey. `up` is the
     * normal in map directions, and `even` that of the drawn ground.
     */
    normalGLSL: `
 vec2 tiltAt=(loc.xz+${radius}.5)/${side}.;
 float known=texture2D(knownMap,tiltAt).r*surveyed(loc.xz);
 // The slope of the ground over some meters. Rock depends on that one.
 vec3 stone=normalize(mix(up,leaning(textureLod(tiltMap,tiltAt,2.).rg),known));
 even=mix(even,leaning(textureLod(tiltMap,tiltAt,4.).rg),known);
 up=normalize(mix(up,leaning(texture2D(tiltMap,tiltAt).rg),known));
 normal=normalize((viewMatrix*vec4(up,0.)).xyz);
`,
    /** Adds what the survey found to the shapes that the wind made. */
    driftGLSL: `
 drift+=dot(up-even,lowSun)*2.4*known;
`,
    /** For shaders of what stands on the ground: how far it rises at a place. */
    riseGLSL: `${discGLSL}${liftGLSL}
 float rise(vec2 at){
  return distance(at,disc.xy)<disc.z?surveyed(at)*liftAt(ivec2(at+${radius}.5)):0.;
 }
`,
    /** The same for the page, in display meters. */
    rise(x, z) {
      const far = Math.hypot(x - disc.x, z - disc.y);
      if (far >= disc.z) return 0;
      const u = (x + radius) / 2,
        v = (z + radius) / 2,
        [i, j] = [Math.floor(u), Math.floor(v)],
        [a, b] = [u - i, v - j],
        at = (p, q) => coarse[(q % half) * half + (p % half)];
      return (
        ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
          (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) *
        share(far) *
        CENTI
      );
    },
    /**
     * Follow the view. Asks for the ground that it needs, and returns a key that
     * changes when shadows no longer fit the ground.
     */
    follow(cam, focus, pushed = 0) {
      const eye = cam.position,
        range = Math.max(0, eye.distanceTo(focus) - pushed);
      wanted = stream.most * clamp((CLOSE - range) / APPROACH);
      // Nearer, the same step of a zoom brings a larger part of the approach.
      due = clamp(
        Math.log(CLOSE / Math.max(range, 1)) / Math.log(CLOSE / FULL),
      );
      if (wanted && !opened) {
        opened = true;
        open();
        add(group);
      }
      if (!opened) return "";
      // From close by, look past the focus. From far, stay between it and the eye.
      const dx = focus.x - eye.x,
        dz = focus.z - eye.z,
        flat = Math.hypot(dx, dz),
        // Keep the ground under a rider steady through sharp turns.
        ahead = observe
          ? 0
          : ((400 - flat) * (flat < 400 ? 0.6 : 0.35)) / (flat || 1);
      disc.x = focus.x + dx * ahead;
      disc.y = focus.z + dz * ahead;
      stream.aim(disc.x + radius, disc.y + radius, wanted);
      disc.z = compiled ? Math.min(disc.z, stream.safe()) : 0;
      if (disc.z <= FADE[1]) risen = 0;
      strength.value = due * T.MathUtils.smoothstep(risen, 0, 1);
      blur();
      arrange(cam);
      return disc.z > FADE[1]
        ? [disc.x, disc.y, disc.z, 500 * strength.value]
            .map((v) => Math.round(v / 10))
            .join()
        : "";
    },
    /**
     * Open the disc a little more and raise the survey in it. Returns whether
     * that needs a new picture.
     */
    tick(ms) {
      if (!opened) return false;
      if (!compiled) {
        if (renderer.info.programs.some((p) => !p.isReady())) return false;
        compiled = true;
      }
      const goal = stream.safe(),
        opening = disc.z < goal,
        rising = goal > FADE[1] && risen < 1,
        passed = still() ? Infinity : Math.min(ms, 80) / 1000;
      if (opening) disc.z = Math.min(goal, disc.z + passed * OPENING);
      if (rising) risen = Math.min(1, risen + passed / RISING);
      return opening || rising;
    },
    /**
     * Whether shadows have to follow the ground now: when the survey shows, when
     * it has changed by a step since, and when it has come or gone in full.
     * Smaller changes wait until the map rests.
     */
    relight() {
      const now = disc.z > FADE[1] ? strength.value : 0;
      if (now === lit || (Math.abs(now - lit) < RELIGHT && now > 0 && now < 1))
        return false;
      lit = now;
      return true;
    },
    /**
     * `list` gives more places that keep the drawn ground, each [x, z, radius,
     * fade]. It is asked once, when the first tile arrives.
     */
    keep: (list) => kept.push(list),
    /** A graphics context that comes back has lost the tiles. */
    restore() {
      for (const texture of Object.values(textures))
        if (texture) texture.needsUpdate = true;
      disc.z = 0;
      stream.forget();
      if (!opened) return;
      for (const texture of Object.values(textures))
        renderer.initTexture(texture);
    },
    dispose() {
      stream.stop();
      files.clear();
      for (const texture of Object.values(textures)) texture?.dispose();
    },
  };
}
