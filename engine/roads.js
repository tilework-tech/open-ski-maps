import * as T from "three";
import { drawnGround } from "./lines.js";
import { spanModel, deckSurface } from "./bridges.js";
import { groundColors } from "./palette.js";
import { EXAGGERATION } from "./pack.js";
import {
  APART,
  LAMP,
  placeStreetlights,
  streetlights,
} from "./streetlights.js";

/**
 * The stretch of a road from `start` with a `length`, as the shader reads it: where
 * it starts, in meters from the first streetlight of its street, and how far it
 * goes from there, which is less than nothing where the street runs in reverse.
 * The second number also says on which side the lamps nearest to both ends stand, in
 * steps of 1024.
 */
function stretch({ from, way, sides }, start, length) {
  const at = from + way * start,
    reach = way * length,
    // The shader rounds a little differently halfway between two lamps. Look inside
    // of the ends, so that it never gives a lamp the side of its neighbor.
    [a, b] = [at + way * 0.01, at + reach - way * 0.01].map(
      (v) => way * (sides[Math.round(v / APART)] ?? 0) + 1,
    );
  return [at, reach + 512 + 1024 * (a + 3 * b)];
}
/** The row of a span that skiers cross, and no road. */
const DARK = { from: 0, way: 1, sides: [] };

// A panel shares its ends (including their miters) with both neighbors.
function panels(roads, spans, rows) {
  const joints = new Map();
  // Split ways meet at their common point. Carry the miter across that
  // point too. Branches at a junction keep their own directions.
  for (const { path } of roads)
    for (const end of [0, -1]) {
      if (path.length < 2) continue;
      const [x, z] = path.at(end),
        next = path.at(end === 0 ? 1 : -2);

      const d = Math.hypot(next[0] - x, next[1] - z);
      if (!d) continue;
      const key = x + 65536 * z;
      if (!joints.has(key)) joints.set(key, []);
      joints
        .get(key)
        .push({ path, dx: (next[0] - x) / d, dz: (next[1] - z) / d });
    }
  const out = [];
  const cuts = spans.filter((b) => !b.ski);
  for (const { path } of roads) {
    let at = 0;
    const row = rows.get(path) ?? DARK,
      segments = [];
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [u, v] = path[i],
        length = Math.hypot(u - x, v - z);
      if (length)
        segments.push({
          x,
          z,
          u,
          v,
          length,
          dx: (u - x) / length,
          dz: (v - z) / length,
        });
    }
    function neighbor(x, z, sign) {
      const joint = joints.get(x + 65536 * z);
      if (joint?.length !== 2) return;
      const b = joint.find((v) => v.path !== path);
      if (b) return { dx: b.dx * sign, dz: b.dz * sign };
    }
    const corner = (a, b = a) => {
      const scale = 1 / Math.max(0.65, 1 + a.dx * b.dx + a.dz * b.dz);
      return [-(a.dz + b.dz) * scale, (a.dx + b.dx) * scale];
    };
    for (let i = 0; i < segments.length; i++) {
      const a = segments[i],
        n = Math.ceil(a.length / 24);
      const left = corner(a, segments[i - 1] ?? neighbor(a.x, a.z, -1)),
        right = corner(a, segments[i + 1] ?? neighbor(a.u, a.v, 1)),
        square = corner(a);
      for (let j = 0; j < n; j++) {
        const x = a.x + ((a.u - a.x) * j) / n,
          z = a.z + ((a.v - a.z) * j) / n;
        const start = at + (j * a.length) / n,
          end = at + ((j + 1) * a.length) / n;
        const crossing = cuts.find(
          (b) =>
            b.path === path &&
            b.at + b.length / 2 > start &&
            b.at - b.length / 2 < end,
        );
        out.push([
          x,
          z,
          a.x + ((a.u - a.x) * (j + 1)) / n,
          a.z + ((a.v - a.z) * (j + 1)) / n,
          ...(j ? square : left),
          ...(j === n - 1 ? right : square),
          ...stretch(row, start, a.length / n),
          crossing ? row.from + row.way * crossing.at : 0,
          crossing ? crossing.length / 2 : 0,
        ]);
      }
      at += a.length;
    }
  }
  return out;
}

// Draw banks first so asphalt covers intersecting snow at junctions.
function ribbon(fine) {
  const lanes = fine ? 4 : 2,
    along = fine ? 8 : 6;
  const g = new T.PlaneGeometry(1, 12, along, lanes + 4);
  g.rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  const p = g.attributes.position;
  const across = [
    -6,
    -4.6,
    ...Array.from({ length: lanes + 1 }, (_, i) => 7.9 * (i / lanes - 0.5)),
    4.6,
    6,
  ];
  for (let i = 0; i < p.count; i++)
    p.setZ(i, across[Math.floor(i / (along + 1))]);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  // In the overview the ridge and center samples have converged on
  // the asphalt edges. Two quads preserve each panel's bend.
  const asphalt = [];
  for (const t of [0, along / 2]) {
    const a = 2 * (along + 1) + t,
      b = a + lanes * (along + 1),
      h = along / 2;
    asphalt.push(a, b, a + h, b, b + h, a + h);
  }
  return { g, side: 2 * along * 6, asphalt };
}

function model(ski) {
  const vertices = [],
    colors = [],
    deck = [],
    details = [];
  // Face normals come from the surface derivatives, so a timber only
  // needs its eight corners. Lift one end to form a diagonal brace.
  spanModel(ski, (x, y, z, w, h, d, color, rise = 0) => {
    const first = vertices.length / 3,
      indices = color === 0 || color === 0xfeffff ? deck : details;
    for (const a of [-0.5, 0.5])
      for (const b of [-0.5, 0.5])
        for (const c of [-0.5, 0.5]) {
          vertices.push(x + w * a, y + h * b + rise * a, z + d * c);
          // The fourth byte distinguishes a groomed deck from caps,
          // masonry from timber and asphalt from both.
          const kind =
            color === 0
              ? 0
              : color === 0xfeffff
                ? 1
                : color === 0x746979
                  ? 2
                  : 3;
          colors.push(color >> 16, (color >> 8) & 255, color & 255, kind);
        }
    function face(a, b, c, d) {
      indices.push(
        first + a,
        first + b,
        first + c,
        first + c,
        first + d,
        first + a,
      );
    }
    face(0, 1, 3, 2);
    face(4, 6, 7, 5);
    face(0, 4, 5, 1);
    face(2, 3, 7, 6);
    face(0, 2, 6, 4);
    face(1, 5, 7, 3);
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("paint", new T.Uint8BufferAttribute(colors, 4, true));
  g.setIndex([...deck, ...details]);
  g.userData.deck = deck.length;
  return g;
}

// The water pass already holds the height of every second grid node. A map
// with no visible water has no such material to share it with.
function heights(pack) {
  const { size, dem } = pack,
    side = (size + 1) / 2,
    data = new Uint16Array(side * side);
  for (let j = 0, k = 0; j < side; j++)
    for (let i = 0; i < side; i++) data[k++] = dem[2 * (j * size + i)];
  const map = new T.DataTexture(
    data,
    side,
    side,
    T.RedIntegerFormat,
    T.UnsignedShortType,
  );
  map.needsUpdate = true;
  return map;
}

const vertex = (pack, fine) => `
 uniform highp usampler2D levels;
 uniform mat4 sunView;
 uniform float wide;
 attribute vec4 ends,turn;
 attribute vec4 run;
 varying vec2 gap;
 #ifdef SPAN
 attribute vec4 paint;
 varying vec4 finish;
 varying float level;
 #endif
 varying vec3 place;
 varying vec2 road;
 varying vec4 lamps;
 varying vec4 sunSpot;
 #include <fog_pars_vertex>
 ${fine?.riseGLSL ?? ""}
 float node(ivec2 p){
 return float(texelFetch(levels,clamp(p,ivec2(0),textureSize(levels,0)-1),0).r);
 }
 // Interpolate the same diagonal as drawnGround, including on a cross slope.
 float ground(vec2 at){
 vec2 q=(at+${pack.radius.toFixed(2)})/${(2 * pack.spacing).toFixed(2)};
 ivec2 p=ivec2(floor(q));
 vec2 f=fract(q);
 float h=node(p+ivec2(1,0))*min(f.x,1.-f.y)+node(p+ivec2(0,1))*min(f.y,1.-f.x)
 + (f.x+f.y<1.?node(p)*(1.-f.x-f.y):node(p+1)*(f.x+f.y-1.));
 return (h*${pack.demScale.toFixed(7)}-${pack.datum.toFixed(4)})*${EXAGGERATION.toFixed(2)}${fine ? "+rise(at)" : ""};
 }
 void main(){
 float t=position.x,z=position.z;
 #ifdef SPAN
 // At overview scale retract rails and supports into the deck before
 // dropping their triangles. Keep the full crossing itself at every range.
 float fold=wide*step(1.5,paint.w*255.);
 z*=1.-.25*fold;
 vec2 across=normalize(vec2(ends.y-ends.w,ends.z-ends.x));
 #else
 t=mix(t,floor(t*2.+.5)*.5,wide);
 z=mix(z,z<0.?-3.95:3.95,wide);
 vec2 across=mix(turn.xy,turn.zw,t);
 #endif
 vec2 at=mix(ends.xy,ends.zw,t)+across*z;
 float sides=floor(run.y/1024.),reach=run.y-1024.*sides-512.;
 road=vec2(z,run.x+reach*t);
 // How far along the street the two lamps are, each with its side or 0 for none.
 vec2 lamp=floor(vec2(run.x,run.x+reach)/${APART}.+.5);
 lamps=vec4(road.y-${APART}.*lamp.x,mod(sides,3.)-1.,road.y-${APART}.*lamp.y,floor(sides/3.)-1.);
 float y;
 gap=vec2(1.,0.);
 #ifdef SPAN
 finish=paint;
 level=mix(position.y,.14,fold);
 // Three interior heights and cross slope in turn. Bank heights in run.
 float bay=clamp(4.*t,0.,4.);
 int i=min(int(bay),3);
 y=mix(vec4(run.z,turn.xyz)[i],vec4(turn.xyz,run.w)[i],bay-float(i))+z*turn.w+level${fine ? "+rise(at)" : ""};
 #else
 gap=vec2(road.y-run.z,run.w);
 y=ground(at)+.05+.24*smoothstep(3.8,4.65,abs(road.x))*(1.-smoothstep(4.65,6.,abs(road.x)));
 #endif
 place=vec3(at.x,y,at.y);
 sunSpot=sunView*vec4(place,1.);
 vec4 mvPosition=viewMatrix*vec4(place,1.);
 #ifndef SPAN
 // Resolve depth against the ground without lifting the silhouette. The
 // survey can bend between samples while adjacent tiles change resolution.
 float far=length(mvPosition.xyz);
 mvPosition.xyz*=1.-min(.2,(1.3+.0006*far${fine ? "+1.6*surveyed(at)" : ""})/far);
 #endif
 gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
 }
`;

const fragment = `
 uniform sampler2DShadow sunDepth;
 uniform vec3 snow,shade,toSun;
 uniform float night,brightness;
 varying vec2 gap;
 varying vec3 place;
 varying vec2 road;
 varying vec4 lamps;
 varying vec4 sunSpot;
 #ifdef SPAN
 varying vec4 finish;
 varying float level;
 #endif
 #include <common>
 #include <fog_pars_fragment>
 void main(){
 vec3 normal=normalize(cross(dFdx(place),dFdy(place)));
 vec3 q=sunSpot.xyz/sunSpot.w;
 float light=all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))?texture(sunDepth,q-vec3(0.,0.,.00022)):1.;
 float sun=clamp(brightness*max(0.,dot(normal,toSun))*light,0.,1.);
 vec3 crust=mix(shade,snow,.24+.66*sun);
 float side=abs(road.x),aa=clamp(.55*fwidth(road.x),.025,2.);
 float edge=smoothstep(3.9-.2*aa,4.28+aa,side);
 float track=1.-smoothstep(.15,.34+aa,abs(abs(side-1.93)-.8));
 float center=1.-smoothstep(.025,.09+aa,side);
 vec3 asphalt=vec3(.28,.312,.365)*(.78+.36*sun+.082*track+.1*center);
 asphalt*=mix(vec3(1.),crust,.37);
 vec2 lamp=abs(lamps.x)<abs(lamps.z)?lamps.xy:lamps.zw;
 float across=road.x-${LAMP.toFixed(2)}*lamp.y;
 float glow=night*abs(lamp.y)*exp2(-lamp.x*lamp.x*.008-across*across*.019);
 vec3 amber=vec3(1.,.53,.165)*glow;
 vec3 tone=mix(asphalt,crust*(.88+.16*smoothstep(4.1,4.65,side)),edge);
 float alpha=(1.-smoothstep(4.8,5.98,side))*smoothstep(-1.,-.45,abs(gap.x)-gap.y);
 #ifdef SPAN
 alpha=1.;
 tone=asphalt;
 float kind=floor(finish.w*255.+.5);
 if(kind>0.){
 tone=finish.r>.99?crust:finish.rgb*(.68+.42*sun)*mix(vec3(1.),crust,.4);
 // Groomed ridges and a soft blue wash beside the rails.
 if(kind==1.){
 float ridges=cos(road.x*10.)*(1.-smoothstep(.08,.3,aa));
 tone*=vec3(.94,.97,1.)*(1.+.034*ridges-.21*smoothstep(4.7,5.55,side));
 amber=vec3(0.);
 }else{
 // Stagger the courses of masonry on each abutment.
 if(kind==2.){
 float row=level*2.8;
 vec2 brick=vec2((road.y+road.x)*.91+.5*floor(row),row);
 vec2 mortar=abs(fract(brick)-.5);
 tone*=.92+.12*fract(dot(floor(brick),vec2(.32,.57)))-.22*smoothstep(.43,.48,max(mortar.x,mortar.y));
 }
 amber*=.22;
 }
 }
 #endif
 tone*=1.-night*.32;
 tone+=amber*.82;
 gl_FragColor=vec4(pow(max(vec3(.01),tone),vec3(2.28))*.92,alpha);
 #include <fog_fragment>
 }
`;

export function roads(scene, pack, { spans, points }, sun, fine, orbit) {
  const ground = drawnGround(pack);
  deckSurface(spans, ground, points);
  if (!spans.length && !pack.roads.length) return { update() {}, dispose() {} };
  const borrowed =
    scene.getObjectByName("Water")?.children[0]?.material.uniforms.levelMap;
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    wide: { value: 0 },
    levels: borrowed ?? { value: heights(pack) },
    ...(fine
      ? {
          disc: fine.uniforms.disc,
          strength: fine.uniforms.strength,
          liftMap: fine.uniforms.liftMap,
        }
      : {}),
    sunDepth: { value: sun.shadow.map.depthTexture },
    sunView: { value: sun.shadow.matrix },
    snow: { value: new T.Vector3() },
    shade: { value: new T.Vector3() },
    toSun: { value: new T.Vector3() },
    night: { value: 0 },
    brightness: { value: 1 },
  };
  const vertexShader = vertex(pack, fine);
  const depth = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    defines: { SPAN: 1 },
    fragmentShader: `#include <packing>
      void main(){gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}`,
    side: T.DoubleSide,
  });
  function batch(name, base, items, span, grid) {
    const g = new T.InstancedBufferGeometry();
    g.index = base.index;
    g.attributes = base.attributes;
    // Twelve floats per panel or span. Both have endpoints, distance
    // along the way and length. The rest hold miters and a gap for a
    // crossing, or five heights and a cross slope for a deck.
    const data = new T.InstancedInterleavedBuffer(
      new Float32Array(items.flat()),
      12,
    );
    for (const [name, size, offset] of [
      ["ends", 4, 0],
      ["turn", 4, 4],
      ["run", 4, 8],
    ])
      g.setAttribute(
        name,
        new T.InterleavedBufferAttribute(data, size, offset),
      );
    g.instanceCount = items.length;
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader: fragment,
      defines: span ? { SPAN: 1 } : {},
      fog: true,
      transparent: true,
      depthWrite: span,
    });
    const mesh = new T.Mesh(g, material);
    mesh.frustumCulled = false;
    mesh.name = name;
    // After the biased water ribbons, before the streetlights.
    mesh.renderOrder = span ? 5.8 : 5.5;
    mesh.receiveShadow = true;
    mesh.castShadow = span;
    if (span) {
      mesh.customDepthMaterial = depth;
      mesh.onBeforeShadow = mesh.onBeforeRender = () => {
        const wide = T.MathUtils.smoothstep(orbit.getDistance(), 1400, 2500);
        uniforms.wide.value = wide;
        g.setDrawRange(0, wide === 1 ? base.userData.deck : g.index.count);
      };
    }
    if (grid) {
      const { side, asphalt } = grid;
      const margins = new T.InstancedBufferGeometry();
      margins.attributes = g.attributes;
      margins.instanceCount = g.instanceCount;
      const index = g.index.array;

      const banks = new T.Mesh(margins, material);
      function simplify(object, near, far) {
        const geo = object.geometry;
        geo.setIndex([...near, ...far]);
        object.onBeforeRender = () => {
          const wide = T.MathUtils.smoothstep(orbit.getDistance(), 1000, 2100);
          uniforms.wide.value = wide;
          if (wide === 1) geo.setDrawRange(near.length, far.length);
          else geo.setDrawRange(0, near.length);
        };
      }
      simplify(banks, [...index.slice(0, side), ...index.slice(-side)], []);
      simplify(mesh, index.slice(side, -side), asphalt);
      banks.frustumCulled = false;
      banks.receiveShadow = true;
      banks.renderOrder = 5.4;
      scene.add(banks);
    }
    scene.add(mesh);
  }
  const { rows, posts } = placeStreetlights(pack, spans),
    lights = streetlights(scene, posts, ground, uniforms, fine),
    strips = panels(pack.roads, spans, rows);
  if (strips.length) {
    const grid = ribbon(fine);
    batch("Plowed roads", grid.g, strips, false, grid);
  }
  for (const ski of [false, true]) {
    const items = spans
      .filter((b) => b.ski === ski)
      .map(({ path, x, z, dx, dz, length, at, grade, tilt }) => {
        const h = length / 2,
          row = rows.get(path) ?? DARK;
        return [
          x - h * dx,
          z - h * dz,
          x + h * dx,
          z + h * dz,
          grade[1],
          grade[2],
          grade[3],
          tilt,
          ...stretch(row, at - h, length),
          grade[0],
          grade[4],
        ];
      });
    if (items.length)
      batch(ski ? "Ski bridges" : "Road bridges", model(ski), items, true);
  }
  return {
    update({ style, sky }) {
      lights.update({ style });
      const colors = groundColors(style, sky);
      uniforms.snow.value.fromArray(colors.snow);
      uniforms.shade.value.fromArray(colors.shade);
      uniforms.night.value = +(style === 3);
      uniforms.toSun.value.copy(sun.position).normalize();
      uniforms.brightness.value = sun.intensity / Math.PI;
    },
    dispose() {
      if (!borrowed) uniforms.levels.value.dispose();
      depth.dispose();
    },
  };
}
