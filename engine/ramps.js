// Ramps of graded snow between the decks of lifts and the ground. They belong to
// the picture of the ground, with its light, shadows and haze.
import * as T from "three";
import { BERM, HALF } from "./approach.js";
import { noiseGLSL } from "./noise.js";
import { EXAGGERATION } from "./pack.js";
import { swap } from "./shader.js";

/** A bank is this much wider than high, up to so many meters. */
const SLOPE = 1.25,
  WIDEST = 15;
/** The height of the ridge of snow along both sides, in meters. */
const RIDGE = 0.95;
/** How far the snow below a deck reaches under it, in meters. */
const EDGE_BANK = 9;
/** Meters between two sections of a ramp. */
const STEP = 3.6;
/** Across one half of a ramp: the track, its ridge, and the bank outside it. */
const ACROSS = [0, 3.4, HALF, 8, BERM];
const EVERY = 2 * ACROSS.length - 1 + 4;

const { lerp, smoothstep } = T.MathUtils;

/** Where the sections of a ramp are along its way, from below the deck to the snow. */
function sections({ edge, foot, apron, place, level, clear, slim }, snow) {
  const { x, z } = place(edge, 0, {}),
    spot = {};
  // Snow below the deck and beyond the foot ends before whatever stands there.
  const open = (out) =>
    [-1, -0.5, 0, 0.5, 1].every((part) => {
      place(out, part * (BERM * slim + 1.4), spot);
      return clear(spot.x, spot.z);
    });
  /** How far it gets from a place, `most` at best. */
  const room = (from, most, sign) => {
    let d = 0;
    while (d < most && open(from + sign * Math.min(most, d + 1)))
      d = Math.min(most, d + 1);
    return d;
  };
  const corner = room(edge, apron, -1),
    start = edge - corner,
    deep = Math.min(EDGE_BANK, 0.7 * Math.max(0, level - snow(x, z))),
    outs = [start - 0.1 - (corner < apron ? 0 : room(start, deep, -1))];
  if (corner) outs.push(start, (start + edge) / 2);
  const n = Math.ceil((foot - edge) / STEP);
  for (let k = 0; k <= n; k++) outs.push(edge + (k * (foot - edge)) / n);
  return [...outs, foot + 0.1 + room(foot, 4, 1)];
}
/** How far the banks reach at each section, on one side. */
function banks({ bends, place, clear, slim }, outs, sign, high, snow) {
  const berm = BERM * slim,
    spot = {};
  const last = outs.length - 1,
    wide = outs.map((out, k) => {
      // Both ends are as wide as the section beside them.
      const from = Math.min(last - 1, Math.max(1, k)),
        { x, z } = place(outs[from], sign * berm, spot),
        // Banks inside a bend stay short of its middle.
        most = Math.min(WIDEST, 1 / bends[+(sign > 0)] - berm - 0.5),
        wanted = Math.max(1.4, SLOPE * (high(from, x, z) - snow(x, z)) + 1.2);
      for (let d = 0.7; d < Math.min(most, wanted); d += 0.7) {
        place(out, sign * (berm + d), spot);
        if (!clear(spot.x, spot.z)) return Math.max(0.3, d - 0.7);
      }
      return Math.max(0.3, Math.min(most, wanted));
    });
  // No corner of an obstacle fits between two sections.
  return wide.map((w, k) =>
    Math.min(w, (wide[k - 1] ?? w) + 2.5, (wide[k + 1] ?? w) + 2.5),
  );
}

/**
 * One geometry for all ramps among `ways`, which come from approach.js. `lay` has
 * the slope to the east and the south, how much of the snow covers the ground, and
 * the place across the ramp.
 */
export function rampGeometry(ways, snow) {
  const ramps = ways
      .filter((way) => way.rise)
      .map((way) => ({ ...way, clear: way.survey() }))
      .map((way) => ({ way, outs: sections(way, snow) })),
    points = ramps.reduce((n, { outs }) => n + outs.length * EVERY, 0),
    position = new Float32Array(points * 3),
    lay = new Int8Array(points * 4),
    index = new (points > 65535 ? Uint32Array : Uint16Array)(
      ramps.reduce((n, { outs }) => n + (outs.length - 1) * (EVERY - 1) * 6, 0),
    ),
    spot = {};
  let at = 0,
    used = 0;
  for (const { way, outs } of ramps) {
    const { edge, foot, place, rise, slim } = way,
      last = outs.length - 1,
      // Snow starts below the deck and ends beyond the foot, level with the ground.
      bare = (k) => !k || k === last;
    const high = (k, x, z) =>
      bare(k)
        ? snow(x, z) + 0.05
        : rise(outs[k], x, z) - (outs[k] < edge ? 0.05 : 0);
    const wide = [-1, 1].map((sign) => banks(way, outs, sign, high, snow));
    /** One point, `side` meters from the middle. */
    const point = (x, y, z, cover, side) => {
      position.set([x, y, z], at * 3);
      lay.set([127 * cover, (127 * side) / (BERM + WIDEST)], at * 4 + 2);
      at++;
    };
    outs.forEach((out, k) => {
      const t = T.MathUtils.clamp((out - edge) / (foot - edge), 0, 1),
        // Skiers wear the ridges down where they come and go.
        ridge = bare(k) ? 0 : RIDGE * smoothstep(t, 0, 0.16) * (1 - 0.8 * t),
        cover = +!bare(k);
      const bank = (sign, part) => {
        const edgeSide = sign * BERM * slim,
          { x, z } = place(out, edgeSide, spot),
          top = high(k, x, z) + 0.35 * ridge,
          side = edgeSide + sign * wide[+(sign > 0)][k] * part,
          { x: u, z: v } = place(out, side, spot),
          ground = snow(u, v);
        if (part === 1) point(u, ground + 0.03, v, 0, side);
        else
          point(
            u,
            lerp(ground, Math.max(ground, top), bare(k) ? 0 : 0.36) + 0.06,
            v,
            cover,
            side,
          );
      };
      bank(-1, 1);
      bank(-1, 0.5);
      for (let i = 1 - ACROSS.length; i < ACROSS.length; i++) {
        const side = Math.sign(i) * ACROSS[Math.abs(i)] * slim,
          up = [0, 0, 0, ridge, 0.35 * ridge][Math.abs(i)],
          { x, z } = place(out, side, spot);
        point(x, high(k, x, z) + up, z, cover, side);
      }
      bank(1, 0.5);
      bank(1, 1);
      if (!k) return;
      for (let i = 1; i < EVERY; i++) {
        const b = at - EVERY + i,
          a = b - 1,
          c = a - EVERY,
          d = b - EVERY;
        index.set([c, a, d, d, a, b], used);
        used += 6;
      }
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("lay", new T.BufferAttribute(lay, 4, true));
  g.setIndex(new T.BufferAttribute(index, 1));
  g.computeVertexNormals();
  // Ramps never face down, so two numbers are enough for where they face.
  const { normal } = g.attributes;
  for (let i = 0; i < normal.count; i++) {
    lay[i * 4] = Math.round(127 * normal.getX(i));
    lay[i * 4 + 1] = Math.round(127 * normal.getZ(i));
  }
  g.deleteAttribute("normal");
  return g;
}

/**
 * The mesh for all ramps of a map, in the scene of the ground. It has no shape
 * until somebody gives it a `rampGeometry`. `air` has the uniforms, the haze
 * and the light of the ground, from `landscape`.
 */
export function createRamps(air) {
  const material = new T.MeshLambertMaterial({
    transparent: true,
    forceSinglePass: true,
  });
  material.customProgramCacheKey = () => "ramps" + air.pars.length;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, air.uniforms);
    s.vertexShader =
      "attribute vec4 lay;\nvarying vec2 laid;\nvarying vec3 loc;\n" +
      swap(
        swap(
          s.vertexShader,
          "#include <project_vertex>",
          "#include <project_vertex>\n loc=transformed; laid=lay.zw;",
        ),
        "#include <beginnormal_vertex>",
        "vec3 objectNormal=vec3(lay.x,sqrt(max(0.,1.-dot(lay.xy,lay.xy))),lay.y);",
      );
    s.fragmentShader =
      `varying vec2 laid;
varying vec3 loc;
uniform vec3 toSun;
${air.pars}
${noiseGLSL}
` +
      swap(
        air.lit(s.fragmentShader),
        "#include <opaque_fragment>",
        `
 float shadow=clamp(reflectedLight.directDiffuse.r,0.,1.);
 float sun=smoothstep(.01,.85,shadow)*.65+shadow*.35;
 float elev=loc.y/${EXAGGERATION.toFixed(2)}+frame.y;
 bool night=styleId==3.;
 vec3 eyeward=cameraPosition-loc;
 vec3 up=inverseTransformDirection(normal,viewMatrix);
 float turned=max(0.,1.-dot(up,toSun)/max(toSun.y,.25));
 vec3 tone=mix(shade,snow,sun);
 // Banks are loose snow, which the track between them is not.
 float across=abs(laid.y)*${(BERM + WIDEST).toFixed(1)},loose=smoothstep(${HALF.toFixed(1)},${BERM.toFixed(1)},across);
 float lumps=soft(loc.xz*.31)+.6*soft(loc.zx*.83);
 tone=mix(tone,shade,sun*clamp(1.15*turned+lumps*mix(.1,.5,loose),0.,.55));
 // Banks get less of the sky, which gives them shape in the shade too.
 tone*=mix(.88,1.,smoothstep(.45,1.,up.y));
 // The machine that shaped the track leaves fine ridges along it.
 float ridge=across/.74;
 float fine=(1.-smoothstep(.16,.5,fwidth(ridge)))*(1.-smoothstep(${(HALF - 0.9).toFixed(1)},${HALF.toFixed(1)},across));
 tone=mix(tone,shade,.17*fine*smoothstep(.1,.45,abs(fract(ridge)-.5)));
 ${air.air}
 outgoingLight=pow(max(vec3(.012),tone),vec3(2.28))*.92;
 diffuseColor.a=smoothstep(0.,.55,laid.x);
 #include <opaque_fragment>
`,
      );
  };
  const mesh = new T.Mesh(rampGeometry([]), material);
  mesh.name = "Ramps";
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = mesh.visible = false;
  return mesh;
}
