import * as T from "three";

/** Meters along a road from one streetlight to the next. */
export const APART = 58;
/** How far from the middle of the road a post stands, and its lamp hangs. */
const ASIDE = 4.7,
  ARM = 1.15,
  /** How far posts keep from the middle of every road. Lanes end at 3.95 m. */
  CLEAR = 4.4,
  /** And how far from each other, where two roads run side by side. */
  CROWDED = 8,
  /** Room for a lift station and the ramp in front of it, from the end of the lift. */
  STATION = 30,
  /** How wide water can be where the map does not say, from bank to bank. */
  RIVER = 24,
  BROOK = 8,
  /** A street that is shorter than this has no streetlight. */
  SHORT = 40;
export const LAMP = ASIDE - ARM;
/** The middle of the lamp, for a post at the origin that faces +X. */
const BULB = [ARM, 4.72, 0];
/** Posts are a few pixels high where they fade out, in meters from the eye. */
const FADE = [450, 800];
/** Side of the squares whose streetlights are drawn together, in meters. */
const SQUARE = 1200;
/** How far a streetlight reaches from its foot, also on streamed ground. */
const SPARE = 40;
const WARM = "vec3(4.,1.87,.55)";

/**
 * Roads in the order in which one leads into the next. A map splits them at bridges
 * and where their names change, which nobody sees on the ground. Each street is a
 * list of `{ path, back }`, where `back` says that it runs along the path in reverse.
 */
function streets(roads) {
  const ends = new Map(),
    name = ([x, z]) => x + 65536 * z;
  roads = roads.filter(({ path }) => path.length > 1);
  for (const { path } of roads)
    for (const end of [path[0], path.at(-1)])
      ends.set(name(end), [...(ends.get(name(end)) ?? []), path]);
  const walked = new Set(),
    /** The road after the end of another one, unless there is a junction. */
    next = (end, path) => {
      const here = ends.get(name(end));
      return here.length === 2 && here.find((p) => p !== path);
    },
    found = [];
  function walk(path, back) {
    const street = [];
    for (let end; path && !walked.has(path); path = next(end, path)) {
      walked.add(path);
      if (street.length) back = name(path[0]) !== name(end);
      street.push({ path, back });
      end = path.at(back ? 0 : -1);
    }
    if (street.length) found.push(street);
  }
  for (const { path } of roads)
    if (!next(path[0], path)) walk(path, false);
    else if (!next(path.at(-1), path)) walk(path, true);
  // Only circles are left.
  for (const { path } of roads) walk(path, false);
  return found;
}

/** Two places for each streetlight, on both sides of the road. */
function findSpots(pack) {
  const { roads, buildings, water, lifts, radius } = pack,
    rows = new Map(),
    spots = [], // Two in a row for each streetlight, the better one first.
    cells = new Map(),
    // Whether a cell of 32 m has any spot. Most have none.
    wide = Math.ceil(radius / 16),
    used = new Uint8Array(wide * wide),
    none = [],
    cell = (v) =>
      Math.max(0, Math.min(wide - 1, Math.floor((v + radius) / 32)));
  for (const street of streets(roads)) {
    const stretches = [];
    let whole = 0;
    for (const { path, back } of street) {
      const points = back ? path.toReversed() : path,
        start = whole;
      for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i - 1],
          dx = points[i][0] - x,
          dz = points[i][1] - z,
          d = Math.hypot(dx, dz);
        if (d) stretches.push({ x, z, d, dx: dx / d, dz: dz / d, at: whole });
        whole += d;
      }
      rows.set(path, { from: back ? whole : start, way: back ? -1 : 1 });
    }
    const count = whole < SHORT ? 0 : Math.max(1, Math.floor(whole / APART)),
      first = (whole - APART * (count - 1)) / 2,
      sides = Array(count).fill(0);
    for (const { path } of street) {
      const row = rows.get(path);
      row.from -= first;
      row.sides = sides;
    }
    let k = 0;
    for (const { x, z, d, dx, dz, at } of stretches)
      for (; k < count && first + k * APART < at + d; k++) {
        const along = first + k * APART - at,
          turn = k % 2 ? 1 : -1;
        for (const side of [turn, -turn]) {
          const u = x + dx * along - dz * side * ASIDE,
            v = z + dz * along + dx * side * ASIDE,
            here = cell(v) * wide + cell(u),
            free = Math.max(Math.abs(u), Math.abs(v)) < radius - 20,
            spot = { x: u, z: v, dx, dz, side, free, sides, k };
          used[here] = 1;
          if (!cells.has(here)) cells.set(here, []);
          cells.get(here).push(spot);
          spots.push(spot);
        }
      }
  }
  /** The spots in a box that are still free. */
  function within(west, north, east, south) {
    const left = cell(west),
      right = cell(east),
      bottom = cell(south);
    let found = none;
    for (let j = cell(north); j <= bottom; j++)
      for (let at = j * wide + left; at <= j * wide + right; at++)
        if (used[at])
          for (const spot of cells.get(at))
            if (spot.free) {
              if (found === none) found = [];
              found.push(spot);
            }
    return found;
  }
  /** The free spots around a path, as far as a box can tell. */
  function around(path, reach) {
    if (!path.length) return none;
    let [west, north] = path[0],
      [east, south] = path[0];
    // Most of the work is here, for every corner of every house on the map, and a
    // phone runs this only once. Plain steps are the fastest then.
    for (let i = 1; i < path.length; i++) {
      const p = path[i],
        x = p[0],
        z = p[1];
      if (x < west) west = x;
      else if (x > east) east = x;
      if (z < north) north = z;
      else if (z > south) south = z;
    }
    return within(west - reach, north - reach, east + reach, south + reach);
  }
  function line(path, reach) {
    if (!around(path, reach).length) return;
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        dx = path[i][0] - x,
        dz = path[i][1] - z,
        d = Math.hypot(dx, dz) || 1,
        // A long slanted line has a large box around it, and its parts do not.
        parts = Math.ceil(d / 64);
      for (let k = 0; k < parts; k++) {
        const a = x + (dx * k) / parts,
          b = z + (dz * k) / parts,
          u = a + dx / parts,
          v = b + dz / parts;
        for (const p of within(
          Math.min(a, u) - reach,
          Math.min(b, v) - reach,
          Math.max(a, u) + reach,
          Math.max(b, v) + reach,
        )) {
          const t = ((p.x - x) * dx + (p.z - z) * dz) / (d * d),
            on = Math.max(0, Math.min(1, t));
          if (Math.hypot(x + on * dx - p.x, z + on * dz - p.z) < reach)
            p.free = false;
        }
      }
    }
  }
  function area(path, reach) {
    const near = around(path, reach);
    if (!near.length) return;
    line([...path, path[0]], reach);
    // A lake can have thousands of sides. Only those on the same row decide.
    const levels = new Map();
    path.forEach(([x, z], i) => {
      const [u, v] = path.at(i - 1);
      for (let j = cell(Math.min(z, v)); j <= cell(Math.max(z, v)); j++) {
        if (!levels.has(j)) levels.set(j, []);
        levels.get(j).push([x, z, u, v]);
      }
    });
    for (const p of near)
      if (
        (levels.get(cell(p.z)) ?? []).filter(
          ([x, z, u, v]) =>
            z > p.z !== v > p.z && p.x < ((u - x) * (p.z - z)) / (v - z) + x,
        ).length % 2
      )
        p.free = false;
  }
  if (spots.length) {
    for (const { path } of roads) line(path, CLEAR);
    for (const { path } of buildings) area(path, 1.5);
    for (const { path, lake, kind, underground, width_m } of water)
      if (lake) area(path, 1.5);
      else if (!underground)
        line(path, (width_m ?? (kind === "river" ? RIVER : BROOK)) / 2 + 2);
    for (const { path } of lifts)
      for (const end of path.length ? [path[0], path.at(-1)] : [])
        line([end, end], STATION);
  }
  return { rows, spots, within };
}

const found = new WeakMap();
/**
 * Look for the places early, while the page waits for the ground. This goes through
 * every house and stream of the map, which a phone notices.
 */
export const expectStreetlights = (pack) => found.set(pack, findSpots(pack));

/**
 * Where streetlights stand. Gives for each path of a road the streetlights of its
 * street in `sides`: 1 or -1 for the side of each, and 0 where no post can stand.
 * `from` is how far its start is past the first of them, and `way` is -1 where the
 * street runs along it in reverse. Then the sides swap, too.
 *
 * They take turns, unless one side is in a lane, a house, water or on a deck.
 * Half a gap is free at both ends of a street, which keeps them out of junctions.
 */
export function placeStreetlights(pack, spans) {
  const { rows, spots, within } = found.get(pack) ?? findSpots(pack);
  found.delete(pack);
  for (const { x, z, dx, dz, length } of spans) {
    const half = length / 2 + 2,
      reach = half + 8;
    for (const p of within(x - reach, z - reach, x + reach, z + reach)) {
      const along = (p.x - x) * dx + (p.z - z) * dz,
        across = (p.z - z) * dx - (p.x - x) * dz;
      if (Math.abs(along) < half && Math.abs(across) < 7) p.free = false;
    }
  }
  const posts = [];
  for (let n = 0; n < spots.length; n += 2) {
    const spot = [spots[n], spots[n + 1]].find(
      ({ x, z, free }) =>
        free &&
        !within(x - CROWDED, z - CROWDED, x + CROWDED, z + CROWDED).some(
          (p) => p.taken && Math.hypot(p.x - x, p.z - z) < CROWDED,
        ),
    );
    if (!spot) continue;
    spot.taken = true;
    spot.sides[spot.k] = spot.side;
    posts.push(spot);
  }
  return { rows, posts };
}

const PART = { plain: 0, snow: 1, glass: 2, lit: 3 };

/** A timber post on an iron foot, with a lantern on a short arm. */
function post() {
  const corners = [],
    paints = [],
    indices = [];
  const corner = (x, y, z, color, part) => {
    paints.push(color >> 16, (color >> 8) & 255, color & 255, part);
    return corners.push(x, y, z) / 3 - 1;
  };
  /** Six-sided rings of [radius, height] around an axis, with a point for 0. */
  function turned(x, rings, color, part = PART.plain) {
    let below;
    for (const [r, y] of rings) {
      const ring = r
        ? Array.from({ length: 6 }, (_, i) => {
            const a = (i * Math.PI) / 3;
            return corner(
              x + r * Math.cos(a),
              y,
              -r * Math.sin(a),
              color,
              part,
            );
          })
        : Array(6).fill(corner(x, y, 0, color, part));
      for (let i = 0; below && i < 6; i++) {
        const next = (i + 1) % 6;
        if (below[i] !== below[next])
          indices.push(below[i], below[next], ring[next]);
        if (ring[i] !== ring[next]) indices.push(below[i], ring[next], ring[i]);
      }
      below = ring;
    }
  }
  /** A square bar between two places of the plane that holds the lantern. */
  function bar([a, b], [c, d], half, color) {
    const long = Math.hypot(c - a, d - b),
      u = (-(d - b) / long) * half,
      v = ((c - a) / long) * half,
      ends = [
        [a, b],
        [c, d],
      ].map(([x, y]) =>
        [
          [1, 1],
          [1, -1],
          [-1, -1],
          [-1, 1],
        ].map(([s, t]) =>
          corner(x + s * u, y + s * v, t * half, color, PART.plain),
        ),
      );
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      indices.push(ends[0][i], ends[1][i], ends[1][next]);
      indices.push(ends[0][i], ends[1][next], ends[0][next]);
    }
    indices.push(ends[1][0], ends[1][3], ends[1][2]);
    indices.push(ends[1][0], ends[1][2], ends[1][1]);
  }
  const timber = 0x7e4c38,
    iron = 0x37323d,
    white = 0xffffff,
    [out] = BULB;
  turned(0, [[0.2, -1.5], [0.15, 5.9]], timber); // prettier-ignore
  turned(0, [[0.34, -1.5], [0.34, 0.42], [0.18, 0.66]], iron); // prettier-ignore
  turned(0, [[0.24, 5.84], [0.21, 6.02], [0, 6.14]], white, PART.snow); // prettier-ignore
  bar([0, 5.62], [out + 0.1, 5.62], 0.07, iron);
  bar([0.1, 4.86], [out - 0.3, 5.6], 0.05, iron);
  // The glass, and then the hood over it.
  turned(out, [[0, 4.38], [0.19, 4.4], [0.27, 5]], white, PART.glass); // prettier-ignore
  turned(out, [[0, 5.02], [0.5, 4.94]].reverse(), iron, PART.lit); // prettier-ignore
  turned(out, [[0.5, 4.94], [0.14, 5.36], [0.07, 5.6]], iron); // prettier-ignore
  turned(out, [[0.44, 5.06], [0.17, 5.43], [0, 5.47]], white, PART.snow); // prettier-ignore
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  g.setAttribute("paint", new T.Uint8BufferAttribute(paints, 4, true));
  g.setIndex(indices);
  return g;
}

const standGLSL = (fine) => `
 ${fine?.riseGLSL ?? ""}
 // Where a corner of a streetlight is. All of it follows the ground at its post.
 vec4 stand(vec3 corner){
 vec4 spot=modelMatrix*(instanceMatrix*vec4(corner,1.));
 ${fine ? "spot.y+=rise((modelMatrix*instanceMatrix[3]).xz);" : ""}
 return spot;
 }
`;

const postGLSL = {
  vertex: (fine) => `
 uniform mat4 sunView;
 attribute vec4 paint;
 varying vec3 place;
 varying vec4 finish,sunSpot;
 varying vec2 shine;
 #include <fog_pars_vertex>
 ${standGLSL(fine)}
 void main(){
 vec4 spot=stand(position);
 place=spot.xyz-cameraPosition;
 sunSpot=sunView*spot;
 finish=paint;
 float part=floor(paint.w*255.+.5);
 vec3 apart=position-vec3(${BULB.map((v) => v.toFixed(2)).join()});
 // How much the post shows, and how much of the lamp falls on it.
 shine=vec2(1.-smoothstep(${FADE.map((v) => v.toFixed(1)).join()},length(place)),
 part==3.?.9:part==0.?.07+.45*exp2(-dot(apart,apart)*.7):0.);
 vec4 mvPosition=viewMatrix*spot;
 // The GPU drops a triangle without an area before it shades anything.
 gl_Position=shine.x>0.?projectionMatrix*mvPosition:vec4(0.,0.,2.,1.);
 #include <fog_vertex>
 }
`,
  fragment: `
 uniform sampler2DShadow sunDepth;
 uniform vec3 snow,shade,toSun;
 uniform float night,brightness;
 varying vec3 place;
 varying vec4 finish,sunSpot;
 varying vec2 shine;
 #include <common>
 #include <fog_pars_fragment>
 void main(){
 vec3 normal=normalize(cross(dFdx(place),dFdy(place)));
 vec3 q=sunSpot.xyz/sunSpot.w;
 float light=all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))?texture(sunDepth,q-vec3(0.,0.,.00022)):1.;
 float sun=clamp(brightness*max(0.,dot(normal,toSun))*light,0.,1.);
 vec3 crust=mix(shade,snow,.24+.66*sun);
 float part=floor(finish.w*255.+.5);
 vec3 tone=part==1.?crust:finish.rgb*(.62+.5*sun)*mix(vec3(1.),crust,.4);
 tone=tone*(1.-night*.32)+night*shine.y*vec3(1.,.53,.165);
 vec3 color=pow(max(vec3(.01),tone),vec3(2.28))*.92;
 // Milky glass by day.
 if(part==2.)color=mix(vec3(.72,.62,.42)*(.55+.45*sun),${WARM},night);
 gl_FragColor=vec4(color,shine.x);
 #include <fog_fragment>
 }
`,
};

/** Half the side of the square that holds a halo, in meters. */
const HALO = 5.75;
const haloGLSL = {
  vertex: (fine) => `
 varying vec2 bulb;
 varying float near;
 #include <fog_pars_vertex>
 ${standGLSL(fine)}
 void main(){
 bulb=uv*2.-1.;
 vec4 mvPosition=viewMatrix*stand(position-vec3(bulb*${HALO},0.));
 // Cover a few pixels at map scale, and ease down to a glow around the lantern.
 float far=length(mvPosition.xyz),grown=smoothstep(80.,1550.,far);
 near=1.-smoothstep(150.,800.,far);
 // A large halo would cut into the ground beneath it, so bring it toward the eye.
 mvPosition.xyz*=1.-min(.2,6.*grown/far);
 mvPosition.xy+=bulb*${HALO}*mix(.3,1.,grown);
 gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
 }
`,
  fragment: `
 varying vec2 bulb;
 varying float near;
 #include <common>
 #include <fog_pars_fragment>
 void main(){
 // Nothing is left well before the sides of the square, or they would show.
 float inside=max(0.,1.-dot(bulb,bulb)/.81);
 float alpha=mix(smoothstep(0.,.86,inside),.5*inside*inside*inside,near);
 gl_FragColor=vec4(${WARM},alpha);
 #include <fog_fragment>
 }
`,
};

/**
 * Streetlights on their posts, for the `posts` of `placeStreetlights`. `ground` is
 * the height that is drawn, and `uniforms` are those of the roads.
 */
export function streetlights(scene, posts, ground, uniforms, fine) {
  // Without any post, an empty square still has the shaders ready for the rest.
  const squares = new Map(posts.length ? [] : [["", []]]);
  for (const spot of posts) {
    const at = [spot.x, spot.z].map((v) => Math.floor(v / SQUARE)).join();
    if (!squares.has(at)) squares.set(at, []);
    squares.get(at).push(spot);
  }
  const model = post(),
    square = new T.PlaneGeometry(2 * HALO, 2 * HALO).translate(...BULB);
  const material = ({ vertex, fragment }, depthWrite) =>
    new T.ShaderMaterial({
      uniforms,
      vertexShader: vertex(fine),
      fragmentShader: fragment,
      fog: true,
      transparent: true,
      depthWrite,
    });
  const body = material(postGLSL, true),
    glow = material(haloGLSL, false),
    halos = [],
    matrix = new T.Matrix4();
  for (const list of squares.values()) {
    const stands = new T.InstancedMesh(model, body, list.length),
      halo = new T.InstancedMesh(square, glow, 0),
      levels = list.map(({ x, z }) => ground(x, z)),
      mean = (values) =>
        Math.round(
          values.reduce((sum, v) => sum + v, 0) / (values.length || 1),
        ),
      middle = new T.Vector3(
        mean(list.map((spot) => spot.x)),
        mean(levels),
        mean(list.map((spot) => spot.z)),
      );
    let radius = 0;
    list.forEach(({ x, z, dx, dz, side }, i) => {
      // Each lantern hangs over the road.
      const u = dz * side,
        v = -dx * side,
        place = [x - middle.x, levels[i] - middle.y, z - middle.z];
      radius = Math.max(radius, Math.hypot(...place) + SPARE);
      matrix.set(
        u, 0, -v, place[0],
        0, 1, 0, place[1],
        v, 0, u, place[2],
        0, 0, 0, 1,
      ); // prettier-ignore
      stands.setMatrixAt(i, matrix);
    });
    stands.name = "Lampposts";
    halo.name = "Streetlights";
    halo.instanceMatrix = stands.instanceMatrix;
    halo.count = list.length;
    stands.boundingSphere = halo.boundingSphere = new T.Sphere(
      new T.Vector3(),
      radius,
    );
    // Roads are drawn nearer to the eye than they are, and would cover the feet.
    stands.renderOrder = 5.9;
    // After water, which would paint over those in front of it.
    halo.renderOrder = 6;
    const near = new T.LOD();
    near.addLevel(stands, 0);
    near.addLevel(new T.Object3D(), FADE[1] + radius);
    near.position.copy(middle);
    halo.position.copy(middle);
    halos.push(halo);
    scene.add(near, halo);
  }
  return {
    update({ style }) {
      for (const halo of halos) halo.visible = style === 3;
    },
  };
}
