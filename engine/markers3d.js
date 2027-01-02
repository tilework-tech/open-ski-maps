// Notes, park features, exits, hazards and old routes as stakes that stand in the
// snow. world.js draws them with the lifts, over the picture of the ground and
// with its depth, so whatever stands in front of a stake covers it. They never
// draw the ground again.
//
// A stake is 1 high in its own model. `look` gives it a size for the view.
import * as T from "three";
import { icons } from "./icons.js";
import { clamp } from "./pack.js";
import { routeStyles } from "./routes.js";
import { giveWay } from "./village.js";

/** Height in map units of a stake close up, where people are about 3 tall. */
const TALL = 6;
/** Height on the screen in CSS pixels, up to the first distance and from the second. */
const SEEN = [72, 42],
  RANGE = [900, 6000];
/** Between these distances from the eye, the plank with the name folds away. */
const FOLD = [1500, 2300];
/** How long a stake takes to rise or sink, in ms. */
const RISE = 180;
/** How far above its foot a stake may show over a ridge. */
const SHOWN = 6;
/** Pixels of one row of the lettering: an icon and then the name. */
const ROW = 64,
  WIDE = 512,
  /** Rows go into columns, because small graphics chips take 4096 pixels. */
  COLUMN = 64,
  COLUMNS = 8,
  /** How high a plank of two lines is, and one of a single line. */
  PLANK = 0.36,
  SINGLE = 0.27;

const BAMBOO = "#d6ad62",
  TIMBER = "#7d4f30",
  WEATHERED = "#8d7261",
  PLUM = "#553069",
  SNOW = "#f6f8ff",
  STEEL = "#8b94a8";

/** What each kind is made of. `ink` is for its icon and `board` for its name. */
const kinds = {
  // A pennant on a bamboo pole.
  note: {
    icon: "note",
    board: ["#0f3a4a", "#a8ffec"],
    build(add) {
      add(pole(0.02, 1), BAMBOO);
      const flag = outline(
        [
          [0.01, 1],
          [0.5, 0.95],
          [0.39, 0.8],
          [0.5, 0.65],
          [0.01, 0.61],
        ],
        0.025,
      );
      add(flag, "#11a392");
      add(sign(0.2, 0.2, 0.805, 0.03), "#11a392", { ink: "#ffffff" });
    },
  },
  // A trailhead board under a small roof.
  community: {
    icon: "info",
    board: ["#f2dfb6", "#4a2c1a"],
    build(add) {
      add(box(0.055, 0.94, 0.055, [0, 0.47, 0]), TIMBER);
      add(box(0.44, 0.31, 0.045, [0, 0.77, 0.03]), TIMBER);
      add(box(0.38, 0.25, 0.02, [0, 0.77, 0.055]), "#f2dfb6");
      add(sign(0, 0.24, 0.77, 0.068), "#f2dfb6", { ink: "#5b3319" });
      for (const side of [-1, 1]) {
        const turn = -side * 0.5,
          at = (up) => [side * 0.135, 0.965 + up, 0.03];
        add(box(0.33, 0.035, 0.17, at(0), turn), "#5f3a24");
        add(box(0.33, 0.035, 0.16, at(0.035), turn), SNOW);
      }
    },
  },
  // A round blaze with the feature on it.
  park: {
    board: ["#3a2149", "#ffd08a"],
    build(add, { face = "#ffb74a" } = {}) {
      add(pole(0.032, 0.66), PLUM);
      add(disc(0.22, 0.05, 0.8), PLUM);
      add(disc(0.185, 0.02, 0.8, 0.03), face);
      add(sign(0, 0.25, 0.8, 0.043), face, { ink: "#3a2149" });
    },
  },
  // The same, for a feature that is no longer as the pin says.
  reshaped: {
    board: ["#4a2029", "#ffb3a0"],
    build: (add) => kinds.park.build(add, { face: "#ff7f63" }),
  },
  // A weathered post with an amber blaze, in a small cairn.
  backcountry: {
    icon: "route",
    board: ["#52311d", "#ffd09a"],
    build(add) {
      add(box(0.065, 0.95, 0.065, [0, 0.475, 0]), WEATHERED);
      for (const [x, y, z, size] of [
        [-0.1, 0.04, 0.05, 0.14],
        [0.09, 0.035, 0.07, 0.12],
        [0.02, 0.1, 0.06, 0.1],
      ])
        add(rock(size, [x, y, z]), "#6c6f80");
      const blaze = [
        [-0.19, 0.95],
        [0.19, 0.95],
        [0.19, 0.74],
        [0, 0.6],
        [-0.19, 0.74],
      ];
      add(outline(blaze, 0.05), TIMBER);
      const inner = blaze.map(([x, y]) => [x * 0.86, 0.79 + (y - 0.79) * 0.86]);
      add(outline(inner, 0.02, 0.035), routeStyles.backcountry.color);
      add(sign(0, 0.23, 0.815, 0.049), routeStyles.backcountry.color, {
        ink: "#4a2511",
      });
    },
  },
  // Two posts with a beam, as at a gate in the boundary rope.
  exit: {
    icon: "exit",
    board: ["#173f35", "#c9ffe0"],
    build(add) {
      for (const side of [-1, 1])
        add(box(0.05, 0.72, 0.05, [side * 0.24, 0.36, 0]), TIMBER);
      add(box(0.62, 0.05, 0.055, [0, 0.7, 0]), TIMBER);
      add(box(0.44, 0.28, 0.05, [0, 0.84, 0.01]), "#0f5c46");
      add(box(0.4, 0.24, 0.02, [0, 0.84, 0.032]), "#1f9a70");
      add(sign(0, 0.23, 0.84, 0.045), "#1f9a70", { ink: "#ffffff" });
    },
  },
  // Ski patrol crosses two bamboo poles in front of a danger.
  hazard: {
    icon: "hazard",
    board: ["#33261b", "#ffe07a"],
    build(add) {
      for (const side of [-1, 1])
        add(pole(0.019, 0.98, side * 0.5, side * -0.25), BAMBOO);
      const lozenge = (r) => [
        [0, 0.78 + r],
        [r, 0.78],
        [0, 0.78 - r],
        [-r, 0.78],
      ];
      add(outline(lozenge(0.25), 0.05, 0.03), "#2b2018");
      add(outline(lozenge(0.205), 0.02, 0.06), "#ffd02e");
      add(sign(0, 0.25, 0.78, 0.074), "#ffd02e", { ink: "#2b2018" });
    },
  },
  // Places in town have street signs, each in a shape and color of its own.
  parking: {
    icon: "parking",
    board: ["#143a80", "#ffffff"],
    build(add) {
      add(pole(0.026, 0.95), STEEL);
      add(box(0.42, 0.42, 0.04, [0, 0.77, 0.01]), SNOW);
      add(box(0.37, 0.37, 0.02, [0, 0.77, 0.035]), "#1f63d8");
      add(sign(0, 0.3, 0.77, 0.049), "#1f63d8", { ink: "#ffffff" });
    },
  },
  transit: {
    icon: "transit",
    board: ["#3c2374", "#ffffff"],
    build(add) {
      add(pole(0.026, 0.95), STEEL);
      add(disc(0.235, 0.04, 0.76, 0.01), SNOW);
      add(disc(0.205, 0.02, 0.76, 0.035), "#7444cc");
      add(sign(0, 0.25, 0.76, 0.049), "#7444cc", { ink: "#ffffff" });
    },
  },
  ski: {
    icon: "ski",
    board: ["#75123c", "#ffffff"],
    build(add) {
      add(pole(0.026, 0.95), STEEL);
      const shield = (r) =>
        [
          [-1, 0.95],
          [1, 0.95],
          [1, -0.2],
          [0, -1.15],
          [-1, -0.2],
        ].map(([x, y]) => [x * r, 0.79 + y * r]);
      add(outline(shield(0.22), 0.04, 0.01), SNOW);
      add(outline(shield(0.19), 0.02, 0.035), "#d42f6d");
      add(sign(0, 0.24, 0.8, 0.049), "#d42f6d", { ink: "#ffffff" });
    },
  },
  // A board that hangs from an arm, as over the door of an inn.
  dining: {
    icon: "dining",
    board: ["#5c2413", "#ffe9c9"],
    build(add) {
      add(pole(0.028, 1, 0, -0.24), TIMBER);
      add(box(0.5, 0.035, 0.035, [-0.02, 0.96, 0]), TIMBER);
      add(box(0.36, 0.34, 0.04, [0.03, 0.74, 0.01]), "#ffe9c9");
      add(box(0.32, 0.3, 0.02, [0.03, 0.74, 0.035]), "#b8451f");
      add(sign(0.03, 0.26, 0.74, 0.049), "#b8451f", { ink: "#ffe9c9" });
    },
  },
  essentials: {
    icon: "essentials",
    board: ["#f6f8ff", "#1c6b48"],
    build(add) {
      add(pole(0.026, 0.95), STEEL);
      const rhombus = (r) => [
        [0, 0.77 + r],
        [r, 0.77],
        [0, 0.77 - r],
        [-r, 0.77],
      ];
      add(outline(rhombus(0.27), 0.04, 0.01), "#1f7a52");
      add(outline(rhombus(0.23), 0.02, 0.035), SNOW);
      add(sign(0, 0.22, 0.77, 0.049), SNOW, { ink: "#1f7a52" });
    },
  },
};

// Parts of the models. They face the eye along z.
function box(w, h, d, at, turn = 0) {
  return new T.BoxGeometry(w, h, d).rotateZ(turn).translate(...at);
}
/** A round pole from the snow up, which can lean from a place beside the middle. */
function pole(radius, tall, lean = 0, from = 0) {
  return new T.CylinderGeometry(radius * 0.85, radius, tall, 6)
    .translate(0, tall / 2, 0)
    .rotateZ(-lean)
    .translate(from, 0, 0);
}
function disc(radius, deep, y, z = 0) {
  return new T.CylinderGeometry(radius, radius, deep, 20)
    .rotateX(Math.PI / 2)
    .translate(0, y, z);
}
function rock(size, at) {
  return new T.DodecahedronGeometry(size / 1.6).translate(...at);
}
function outline(points, deep, z = 0) {
  return new T.ExtrudeGeometry(
    new T.Shape(points.map((p) => new T.Vector2(...p))),
    { depth: deep, bevelEnabled: false },
  ).translate(0, 0, z - deep / 2);
}
/** A flat square that carries the icon. */
function sign(x, size, y, z) {
  return new T.PlaneGeometry(size, size).translate(x, y, z);
}

const NOTHING = 0,
  ICON = 1,
  NAME = 2;
/** All parts of one kind as plain arrays, and the plank for its name. */
function model(kind) {
  const { build, board } = kinds[kind],
    arrays = { position: [], normal: [], tint: [], ink: [], face: [] },
    color = new T.Color();
  function add(geometry, hex, { ink, what = ink ? ICON : NOTHING } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.computeVertexNormals();
    const { position, normal, uv } = g.attributes;
    arrays.position.push(...position.array);
    arrays.normal.push(...normal.array);
    const paint = color.set(hex).toArray(),
      letters = color.set(ink ?? hex).toArray();
    for (let i = 0; i < position.count; i++) {
      arrays.tint.push(...paint);
      arrays.ink.push(...letters);
      arrays.face.push(uv.getX(i), uv.getY(i), what);
    }
    if (g !== geometry) g.dispose();
    geometry.dispose();
  }
  build(add);
  // Snow that the wind left around its foot.
  add(new T.ConeGeometry(0.17, 0.1, 9).translate(0, 0.02, 0), SNOW);
  // The plank is 1 wide and high here. Each stake has its own size for it.
  add(new T.PlaneGeometry(1, 1).translate(0, 0, 0.075), board[0], {
    ink: board[1],
    what: NAME,
  });
  return Object.fromEntries(
    Object.entries(arrays).map(([name, values]) => [
      name,
      new T.BufferAttribute(new Float32Array(values), 3),
    ]),
  );
}

const kindOf = (f) =>
  f.type === "village"
    ? f.category
    : f.type !== "pin"
      ? f.kind === "exit" || f.kind === "hazard"
        ? f.kind
        : "backcountry"
      : f.feature
        ? f.freshness === "Reshaped"
          ? "reshaped"
          : "park"
        : f.personal
          ? "note"
          : "community";

const vertexShader = `
attribute vec3 tint,ink,face;
// The foot of a stake and its height, then the size of its plank, how far that is
// open and whether the stake is chosen, and last its row of the lettering.
attribute vec4 foot,plank;
attribute float row;
uniform vec4 window;
// How many columns and rows of lettering there are.
uniform vec2 sheet;
varying vec3 vTint,vInk,vNormal_,vPlace;
varying vec2 vUv_;
flat varying float vFace,vLit,vRow;
void main(){
 vec3 p=position;
 vUv_=vec2(0.);
 if(face.z>1.5){
  p=vec3(p.x*plank.x*plank.z,.4+p.y*plank.y,p.z);
  // The letters stay as they are while the plank folds over them.
  float part=.5+(face.x-.5)*plank.z;
  vUv_=vec2((${ROW}.+part*plank.x*${(ROW / PLANK).toFixed(3)})/${WIDE}.,.5-(face.y-.5)*plank.y/${PLANK});
 }else if(face.z>.5)vUv_=vec2(face.x*${ROW}./${WIDE}.,1.-face.y);
 vUv_=(vUv_+vec2(floor(row/${COLUMN}.),mod(row,${COLUMN}.)))/sheet;
 // It faces the eye, turned a little so that its depth shows.
 vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(0.,1.,0.);
 vec3 screenUp=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
 // From high above an upright stake is only a dot, so there it leans back.
 float above=clamp(viewMatrix[1][2],0.,1.);
 vec3 axis=normalize(mix(up,screenUp,smoothstep(.5,.95,above)*.92));
 vec3 ahead=normalize(cross(right,axis));
 const float a=.16;
 vec3 side=right*cos(a)-ahead*sin(a),front=ahead*cos(a)+right*sin(a);
 float size=foot.w*(1.+.1*plank.w);
 vec3 flat_=side*p.x+front*p.z;
 vec4 v=viewMatrix*vec4(foot.xyz+size*(flat_+axis*p.y),1.);
 gl_Position=projectionMatrix*v;
 // It is as near as if it stood upright, and a bit nearer, or a slope would
 // swallow the ends of a plank that is many meters wide in an overview. The plank
 // is nearer still, because the depth of a post's narrow sides is not exact.
 vec4 upright=viewMatrix*vec4(foot.xyz+size*(front*p.z+up*p.y),1.);
 float away=max(-upright.z-(face.z>1.5?.5:.3)*size,4.1);
 gl_Position.z=(projectionMatrix[3][2]-projectionMatrix[2][2]*away)/away*gl_Position.w;
 vNormal_=side*normal.x+axis*normal.y+front*normal.z;
 vPlace=-v.xyz;
 vTint=tint;
 vInk=ink;
 vFace=face.z;
 vLit=plank.w;
 vRow=row;
 #ifdef WINDOW
 gl_Position.xy=(gl_Position.xy-window.xy*gl_Position.w)*window.zw;
 #endif
}`;
const fragmentShader = `
uniform sampler2D letters;
uniform vec3 sun,glare,daylight,haze;
uniform float density,lamp;
varying vec3 vTint,vInk,vNormal_,vPlace;
varying vec2 vUv_;
flat varying float vFace,vLit,vRow;
void main(){
 vec3 color=mix(vTint,vInk,vFace>.5?smoothstep(.05,.9,texture2D(letters,vUv_,-.35).r):0.);
 float facing=.5+.5*dot(normalize(vNormal_),sun);
 color*=(daylight+glare*facing*facing)*.3183+lamp+.16*vLit;
 float far=length(vPlace)*density;
 color=mix(haze,color,exp(-far*far));
 gl_FragColor=vec4(color,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
// The number of the stake under each pixel of a small window, where nothing of
// the ground, the forest or a building is in front of it.
const windowShader = `
uniform highp sampler2D ground;
uniform vec3 pointer;
uniform vec4 portion;
flat varying float vRow;
void main(){
 ivec2 at=ivec2((pointer.xy+gl_FragCoord.xy)*pointer.z*portion.xy);
 if(gl_FragCoord.z>texelFetch(ground,at,0).r)discard;
 gl_FragColor=vec4(mod(vRow+1.,256.)/255.,floor((vRow+1.)/256.)/255.,0.,1.);
}`;

const sheetFor = (count) => [
  Math.ceil(count / COLUMN),
  Math.min(count, COLUMN),
];
/** Icons and names, white on nothing, with one row for each stake. */
function lettering(stakes) {
  const canvas = document.createElement("canvas"),
    [columns, rows] = sheetFor(stakes.length);
  canvas.width = WIDE * columns;
  canvas.height = ROW * rows;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.fillStyle = pen.strokeStyle = "#fff";
  pen.lineCap = pen.lineJoin = "round";
  pen.textBaseline = "middle";
  pen.letterSpacing = "1px";
  const room = WIDE - ROW - 28;
  const write = (text, size, y) => {
    pen.font = `700 ${size}px "Barlow Condensed", sans-serif`;
    // Packs do not limit how long a name is.
    const letters = [...text].slice(0, 90);
    let shown = letters.join("");
    if (shown !== text) letters.push("");
    while (letters.length && pen.measureText(shown).width > room) {
      letters.pop();
      shown = letters.join("").trimEnd() + "…";
    }
    pen.fillText(shown, ROW + 14, y);
    return pen.measureText(shown).width;
  };
  stakes.forEach((stake, i) => {
    const { icon, words } = stake;
    pen.save();
    pen.translate(Math.floor(i / COLUMN) * WIDE, (i % COLUMN) * ROW);
    pen.beginPath();
    pen.rect(0, 0, WIDE, ROW);
    pen.clip();
    pen.save();
    pen.translate(6, 6);
    pen.scale((ROW - 12) / 24, (ROW - 12) / 24);
    pen.lineWidth = 2.6;
    pen.stroke(new Path2D(icons[icon]));
    pen.restore();
    const [name, below] = words,
      wide = below
        ? Math.max(write(name, 33, 23), write(below.toUpperCase(), 19, 49))
        : write(name, 34, 33);
    pen.restore();
    stake.plank = [((wide + 28) / ROW) * PLANK, below ? PLANK : SINGLE];
  });
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height),
    texture = new T.DataTexture(
      new Uint8Array(data.length / 4).map((_, i) => data[i * 4]),
      canvas.width,
      canvas.height,
      T.RedFormat,
    );
  canvas.width = canvas.height = 0;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The stakes of a map. `surface` gives the height of the ground, `hides` whether
 * terrain hides a place from the eye, and `ground` has the `depth` of its picture.
 * Nothing is built before there is a stake to plant.
 */
export function createStakes({ surface, hides, ground }) {
  const group = new T.Group(),
    /** The same stakes, for the small window under a pointer. */
    twin = new T.Scene(),
    models = new Map(),
    uniforms = {
      window: { value: new T.Vector4() },
      sheet: { value: new T.Vector2(1, 1) },
      letters: { value: null },
      ground: { value: ground.depth },
      portion: ground.portion,
      pointer: { value: new T.Vector3() },
      sun: { value: new T.Vector3(0, 1, 0) },
      glare: { value: new T.Color() },
      daylight: { value: new T.Color() },
      haze: { value: new T.Color() },
      density: { value: 0 },
      lamp: { value: 0 },
    };
  group.name = "Stakes";
  group.visible = false;
  const paint = new T.ShaderMaterial({ vertexShader, fragmentShader }),
    finder = new T.ShaderMaterial({
      vertexShader,
      fragmentShader: windowShader,
      defines: { WINDOW: 1 },
      toneMapped: false,
    });
  // Shared, where the constructor would make copies.
  paint.uniforms = finder.uniforms = uniforms;
  let stakes = [],
    meshes = [],
    target,
    view = null;

  function clear() {
    for (const { geometry } of meshes) geometry.dispose();
    meshes = [];
    group.clear();
    twin.clear();
    uniforms.letters.value?.dispose();
    uniforms.letters.value = null;
  }
  const heightOf = (s) =>
      (s.size * view.focal) / view.cam.position.distanceTo(s),
    widthOf = (s, tall) =>
      tall * Math.max(0.62, s.plank[0] * (s.chosen ? 1 : s.near));
  const spot = new T.Vector3();
  /** Hide what the eye cannot see, and of the stakes that yield those without room. */
  function sort() {
    const boxes = new Map();
    for (const s of stakes) {
      const was = s.hidden;
      s.hidden = s.away;
      if (s.away) continue;
      const { x, y, z } = spot.copy(s).project(view.cam);
      if (z > 1) continue;
      const tall = heightOf(s);
      boxes.set(s, {
        x: (0.5 + x / 2) * view.width,
        y: (0.5 - y / 2) * view.height,
        tall,
        wide: widthOf(s, tall),
        shown: !was,
      });
    }
    const all = [...boxes.keys()],
      firm = (s) => !s.yields || s.chosen,
      loose = all.filter((s) => !firm(s));
    if (!loose.length) return;
    const room = giveWay(
      loose.map((s) => boxes.get(s)),
      all.filter(firm).map((s) => boxes.get(s)),
    );
    loose.forEach((s, i) => (s.hidden = !room[i]));
  }
  /** Put the numbers of every stake where the GPU reads them. */
  function write() {
    group.visible = stakes.some((s) => s.grown > 0 || !s.hidden);
    for (const { foot, plank, own } of meshes) {
      own.forEach((s, i) => {
        foot.setXYZW(i, s.x, s.y, s.z, s.size * s.grown);
        plank.setXYZW(i, ...s.plank, s.open, s.lit);
      });
      foot.needsUpdate = plank.needsUpdate = true;
    }
  }
  /** Move toward what the view asks for. Returns whether anything changed. */
  function tick(ms) {
    // Until their shaders are ready, they wait in the snow.
    if (!group.parent) return false;
    let moved = false;
    const step = ms / RISE;
    for (const s of stakes)
      for (const [is, wanted] of [
        ["grown", s.hidden ? 0 : 1],
        ["open", s.chosen ? 1 : s.near],
        ["lit", s.chosen ? 1 : 0],
      ]) {
        if (s[is] === wanted) continue;
        s[is] += clamp(wanted - s[is], -step, step);
        moved = true;
      }
    if (moved) write();
    return moved;
  }
  return {
    group,
    /** Nothing, in the two paints of a stake, to compile them ahead. */
    shells: [paint, finder].map((p) => new T.Mesh(new T.BufferGeometry(), p)),
    get visible() {
      return group.visible;
    },
    get planted() {
      return stakes;
    },
    get texture() {
      return uniforms.letters.value;
    },
    /**
     * Plant a stake for each { f, icon, words, shows, yields }: a feature, its icon
     * if it has one of its own, its name with a line below that, whether its layer
     * is on, and whether it makes room for the stakes before it. Whatever stood
     * there before does not rise again.
     */
    plant(features) {
      const before = new Map(stakes.map((s) => [s.f.type + s.f.id, s]));
      clear();
      stakes = features
        .slice(0, COLUMN * COLUMNS)
        .map(({ f, icon, words, shows, yields }, row) => {
          const kind = kindOf(f),
            old = before.get(f.type + f.id),
            [x, z] = f.path
              ? f.path[Math.floor(f.path.length / 2)]
              : [f.x, f.z];
          return {
            f,
            kind,
            row,
            words,
            shows,
            yields,
            icon: icon ?? kinds[kind].icon,
            x,
            z,
            y: surface(x, z),
            size: TALL,
            grown: old?.grown ?? 0,
            open: old?.open ?? 0,
            lit: old?.lit ?? 0,
            near: 0,
            away: old?.away ?? true,
            hidden: old?.hidden ?? true,
            chosen: old?.chosen ?? false,
          };
        });
      if (!stakes.length) return;
      uniforms.letters.value = lettering(stakes);
      uniforms.sheet.value.set(...sheetFor(stakes.length));
      for (const kind of new Set(stakes.map((s) => s.kind))) {
        if (!models.has(kind)) models.set(kind, model(kind));
        const own = stakes.filter((s) => s.kind === kind),
          geometry = new T.InstancedBufferGeometry(),
          many = (size) =>
            new T.InstancedBufferAttribute(
              new Float32Array(own.length * size),
              size,
            );
        for (const [name, attribute] of Object.entries(models.get(kind)))
          geometry.setAttribute(name, attribute);
        const foot = many(4),
          plank = many(4),
          row = many(1);
        own.forEach((s, i) => row.setX(i, s.row));
        geometry.setAttribute("foot", foot);
        geometry.setAttribute("plank", plank);
        geometry.setAttribute("row", row);
        geometry.instanceCount = own.length;
        meshes.push({ geometry, foot, plank, own });
        for (const [parent, material] of [
          [group, paint],
          [twin, finder],
        ]) {
          const mesh = new T.Mesh(geometry, material);
          mesh.frustumCulled = false;
          parent.add(mesh);
        }
      }
    },
    /** Single out the stake of `f`. Returns whether that is news to one of them. */
    choose(f) {
      let news = false;
      for (const s of stakes) {
        const chosen = !!f && s.f.type === f.type && s.f.id === f.id;
        news ||= s.chosen !== chosen;
        s.chosen = chosen;
        // One that waited for room comes up at once. The others make room with
        // the next view, so that a passing pointer does not stir them.
        if (chosen && !s.away) s.hidden = false;
      }
      return news;
    },
    /** Take the light and the air of the scene with the lifts. */
    light(key, ambient, fog, night) {
      uniforms.sun.value.copy(key.position).normalize();
      uniforms.glare.value.copy(key.color).multiplyScalar(key.intensity);
      uniforms.daylight.value
        .copy(ambient.color)
        .multiplyScalar(ambient.intensity);
      uniforms.haze.value.copy(fog.color);
      uniforms.density.value = fog.density;
      uniforms.lamp.value = night ? 0.35 : 0.12;
    },
    /**
     * Fit every stake to a view. `size` is that of the map in CSS pixels, and
     * `focal` how many of them a map unit takes, one unit from the eye.
     */
    look(cam, { width, height }, focal, ratio) {
      view = { cam, width, height, focal, ratio };
      const eye = cam.position;
      for (const s of stakes) {
        s.y = surface(s.x, s.z);
        const away = Math.hypot(eye.x - s.x, eye.y - s.y, eye.z - s.z),
          far = clamp(
            Math.log(away / RANGE[0]) / Math.log(RANGE[1] / RANGE[0]),
          ),
          pixels = SEEN[0] + (SEEN[1] - SEEN[0]) * far;
        s.size = Math.max(TALL, (pixels * away) / focal);
        s.near = clamp((FOLD[1] - away) / (FOLD[1] - FOLD[0]));
        s.away = !s.shows() || hides(eye, { x: s.x, y: s.y + SHOWN, z: s.z });
      }
      sort();
      write();
    },
    tick,
    /** Where stakes stand on the screen, as [x, y, width]. */
    boxes(project) {
      return stakes
        .filter((s) => !s.hidden)
        .map((s) => {
          const [x, y, behind] = project({ x: s.x, y: s.y, z: s.z, offset: 0 });
          const tall = heightOf(s);
          return { s, x, y, behind, tall, wide: widthOf(s, tall) };
        })
        .filter(({ behind }) => !behind);
    },
    /** The feature of the stake that shows within `reach` CSS pixels, if any. */
    at(x, y, reach, project, renderer) {
      if (
        !this.boxes(project).some(
          (b) =>
            Math.abs(x - b.x) < b.wide / 2 + reach + 8 &&
            y < b.y + reach + 8 &&
            y > b.y - b.tall * 1.2 - reach,
        )
      )
        return null;
      const { cam, width, height, ratio } = view,
        across = 2 * reach + 1;
      target ??= new T.WebGLRenderTarget(1, 1);
      target.setSize(across, across);
      uniforms.window.value.set(
        (2 * x) / width - 1,
        1 - (2 * y) / height,
        width / across,
        height / across,
      );
      uniforms.pointer.value.set(
        x - across / 2,
        height - y - across / 2,
        ratio,
      );
      renderer.setRenderTarget(target);
      renderer.render(twin, cam);
      const pixels = new Uint8Array(across * across * 4);
      renderer.readRenderTargetPixels(target, 0, 0, across, across, pixels);
      renderer.setRenderTarget(null);
      let best = Infinity,
        found = null;
      for (let i = 0; i < across * across; i++) {
        const row = pixels[i * 4] + 256 * pixels[i * 4 + 1] - 1;
        if (row < 0) continue;
        const off = Math.hypot(
          (i % across) - reach,
          Math.floor(i / across) - reach,
        );
        if (off < best) {
          best = off;
          found = stakes[row].f;
        }
      }
      return found;
    },
    dispose() {
      clear();
      paint.dispose();
      finder.dispose();
      target?.dispose();
    },
  };
}
