import * as T from "three";
import { groundColors } from "./palette.js";
import { random } from "./random.js";

const palettes = [
  [
    "#693255",
    "#ec6045",
    "#ffb24e",
    "#ffe2a0",
    "#ffcd7e",
    "#bf5052",
    "#b6534c",
    "#853c4d",
    "#49273f",
    "#2b2039",
  ],
  [
    "#103879",
    "#197acb",
    "#80d3f3",
    "#fffde8",
    "#ffffff",
    "#719bc6",
    "#e6fbff",
    "#517eab",
    "#354d7c",
    "#182c50",
  ],
  [
    "#19163c",
    "#732d78",
    "#ff5667",
    "#ffad78",
    "#ff9392",
    "#592c69",
    "#fb7182",
    "#713969",
    "#422f62",
    "#201e42",
  ],
  [
    "#050823",
    "#101e4a",
    "#435fa6",
    "#b9d0f9",
    "#7a96ce",
    "#1e3262",
    "#526ba1",
    "#364d80",
    "#1c2a57",
    "#090e2e",
  ],
];
const dawn = [
  "#384e90",
  "#94aacd",
  "#ffbc92",
  "#fff2d5",
  "#ffdfc3",
  "#8c96bf",
  "#ffc39b",
  "#9b92ad",
  "#535b89",
  "#243654",
];
// Skies are laid out in this many units, whatever size they are painted at.
const WIDTH = 4350,
  HEIGHT = 750;
/** The smallest angle that a camera may look down at, in radians. */
export const FLATTEST = Math.PI * 0.015;
/** The slope at which most maps open. At other angles the sky only moves. */
const USUAL = Math.tan((17.2 * Math.PI) / 180);
/** How far the sky moves aside when the map turns by a quarter. */
const TURN = 0.2;
/** The most texels of a painting. */
const TEXELS = 3e6;

/** The share of the screen above the lower edge of the sky in an opening view. */
const openSky = (view) => 0.7 - USUAL / view;
/**
 * The share of the screen that one height of the plain painting covers. A wide
 * screen opens with the horizon near its top. A sky small enough to fit there
 * would leave most of a flat view dark.
 */
const scaleOf = (view) => Math.max(0.35, openSky(view));
/** The height of the screen, one unit in front of the eye. */
const viewOf = (fov) => 2 * Math.tan((fov * Math.PI) / 360);
/**
 * The part of the painting on the screen: its lower left corner and its size. In
 * both directions 1 is the size of the plain painting, and 0 is its lower left.
 * The size depends on the screen alone. The place follows the horizon, which
 * moves with `slope`, the tangent of the angle that the camera looks down at.
 * `aside` and `up` say how far a card pushes the view to the right and up, as
 * shares of the screen. `view` is how high the screen of the camera is, one unit
 * in front of the eye. Skiing down widens it beyond the `fov` of the map.
 */
export function skyWindow({ fov, aspect, narrow, slope, turn, ...camera }) {
  const rest = viewOf(fov),
    { view = rest, aside = 0, up = 0 } = camera,
    scale = scaleOf(rest),
    // Far below the horizon there is only haze, so it can stop there.
    fallen = Math.min(slope, 3) / view - USUAL / rest + up,
    foot = Math.max(0.28, openSky(rest)) - fallen,
    w = (aspect * HEIGHT) / (scale * WIDTH);
  return {
    x: orbX / WIDTH - ((narrow ? 0.628 : 0.725) + aside) * w - turn * TURN,
    y: (foot - 1) / scale,
    w,
    h: 1 / scale,
  };
}
/** The most that a card pushes the view aside, as a share of its width. */
const ASIDE = 0.12;
/**
 * What a screen can show of the sky at any turn and tilt, in sizes of the plain
 * painting: from `left` to `right`, and `up` to the top at the flattest angle.
 */
function extent({ fov, aspect, narrow }) {
  const { x, y, w, h } = skyWindow({
      ...{ fov, aspect, narrow, turn: 0 },
      slope: Math.tan(FLATTEST),
    }),
    left = Math.floor(10 * (x - TURN - ASIDE * w)) / 10,
    right = Math.ceil(10 * (x + w + TURN)) / 10;
  return { left, right, up: y + h + 0.02 };
}
// Where the colors of the gradient lie, from the zenith down to the haze.
const stops = [-0.35, 0.38, 0.78, 1];
const colorsOf = (i, atmosphere) =>
  atmosphere?.time === "Morning" ? dawn : palettes[i];

/** The sun or moon, and the glow around it from the center out. */
const orbs = {
  day: {
    glow: ["#fffffff4", "#ffffff40", "#ffe98500"],
    disc: "#fffffc",
  },
  night: {
    glow: ["#c0eaffdd", "#8fcfff48", "#99bbff00"],
    disc: "#e8fbff",
  },
  low: { glow: ["#fffbb6", "#ffc85e88", "#ffe98500"], disc: "#fffbd0" },
};
const orbOf = (i) => orbs[i === 3 ? "night" : i === 1 ? "day" : "low"];

/**
 * Clouds between the sun and the eye. They leave the sun itself clear. The plain
 * painting keeps its clouds, whatever is added above it and beside it.
 */
function clouds(ctx, first, look, { left, right, up }) {
  const { w, h, x, y, radius, count, vivid, wet, colors } = look,
    { body, rim, rain } = colors;
  /** One bank with its foot at `cy`. The far ones, with little depth, are small. */
  function bank(r, depth, cy, place) {
    const size = w * (0.04 + r() * 0.11) * (0.67 + depth),
      cx = place(r(), size),
      high = h * (0.034 + 0.116 * depth) * (0.52 + r()),
      peaks = 4 + Math.floor(r() * 5);
    if (
      !wet &&
      Math.abs(cx + size * 0.5 - x) < size * 0.46 + radius &&
      Math.abs(cy - y) < radius * 1.08
    )
      return;
    const lobes = Array.from({ length: peaks }, (_, k) => [
      (k + 0.25 + r() * 0.5) / peaks,
      0.46 + r() * 0.74,
      0.56 + r() * 0.63,
    ]);
    const outline = new Path2D();
    outline.moveTo(cx, cy);
    for (let i = 0; i <= 110; i++) {
      const t = i / 110;
      let crest = 0;
      for (const [center, top, spread] of lobes) {
        const d = ((t - center) * peaks) / spread;
        crest = Math.max(crest, top * Math.sqrt(Math.max(0, 1 - d * d)));
      }
      outline.lineTo(
        cx + size * t,
        cy -
          high *
            (0.27 + 0.77 * crest + 0.044 * r()) *
            Math.sin(t * Math.PI) ** 0.63,
      );
    }
    outline.quadraticCurveTo(cx + size * 0.47, cy + high * 0.13, cx, cy);
    // No turn of the map brings this one into view.
    if (cx + size * 1.2 < left * w || cx - size * 0.2 > right * w) return;
    const paint = (ink, alpha, dx, dy, scale) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ink;
      ctx.translate(dx, cy * (1 - scale) + dy);
      ctx.scale(1, scale);
      ctx.fill(outline);
      ctx.restore();
    };
    paint(rim, 0.4, -high * 0.06, -high * 0.064, 1);
    paint(body, vivid ? 0.88 : 0.71, 0, 0, 1);
    paint(wet ? rain : body, 0.54, high * 0.17, 1, 0.59);
    paint(rim, 0.22, size * 0.095, high * 0.08, 0.13);
    paint(body, 0.32, -size * 0.12, high * 0.21, 0.052);
  }
  // Paint banks from the horizon forward. A long, flat base carries a
  // cluster of uneven domes. Reuse the silhouette for the sunlit edge.
  const foot = (r, depth) => h * (0.86 - 0.8 * depth + (r() - 0.5) * 0.19);
  for (let j = 0; j < count; j++)
    bank(
      first,
      j / count,
      foot(first, j / count),
      (t, size) => t * (w + size) - size,
    );
  const r = random(733),
    between = (from, to) => (t, size) =>
      w * (from + t * (to - from)) - size / 2;
  for (const [from, to] of [
    [left, 0],
    [1, right],
  ]) {
    const beside = Math.round(count * (to - from));
    for (let j = 0; j < beside; j++)
      bank(r, j / beside, foot(r, j / beside), between(from, to));
  }
  // Fewer and fewer hang overhead. None reaches the upper edge.
  const above = Math.round(count * (right - left) * (up - 1) * 0.6),
    room = Math.max(0, up - 1.3);
  for (let j = 0; j < above; j++)
    bank(r, 1, -h * room * ((j + r()) / above) ** 1.4, between(left, right));
}

/** The color of the sky above the mountains, for a small picture of a day. */
export const timeColors = (atmosphere) =>
  colorsOf(atmosphere.style, atmosphere)[1];
function scatter(ctx, r, w, h, count, largest, ink) {
  for (let j = 0; j < count; j++) {
    const sx = r() * w,
      sy = r() * h,
      rad = r() ** 6 * largest + 0.46;
    ctx.fillStyle = `rgba(${ink},${0.2 + r() * 0.8})`;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, 7);
    ctx.fill();
    if (rad > 2.65) {
      ctx.fillRect(sx - 0.65, sy - 6, 1.3, 12);
      ctx.fillRect(sx - 5, sy - 0.65, 10, 1.3);
    }
  }
}
function craters(ctx, r, x, y, radius, ink) {
  ctx.fillStyle = ink;
  for (let j = 0; j < 33; j++) {
    const a = 6.28 * r(),
      d = r() * 0.8 * radius;
    ctx.beginPath();
    ctx.arc(
      x + d * Math.cos(a),
      y + d * Math.sin(a),
      radius * 0.17 * r(),
      0,
      7,
    );
    ctx.fill();
  }
}

// The sky behind the map. A shader draws what is smooth: the gradient, the glow
// and the sun, so it needs no pixels and shows no bands. Only clouds and stars
// are painted, as amounts. Clouds hold how much of each cloud color covers a
// texel in place of the color itself, so one painting serves many lights.
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const channels = (hex) =>
  [1, 3, 5, 7].map((i) =>
    hex.length > i ? parseInt(hex.slice(i, i + 2), 16) / 255 : 1,
  );
const STARS = 3400,
  STAR = [228, 245, 255],
  orbX = 0.663 * WIDTH,
  orbRadius = 0.111 * HEIGHT,
  orbY = (atmosphere) =>
    (({ Morning: 0.57, "Golden Hour": 0.52, Alpenglow: 0.6 })[
      atmosphere.time
    ] ?? 0.45) * HEIGHT;

/** Size a canvas for a painting, and let its units start where the plain one does. */
function stretch(canvas, { rows, left, right, up }, options) {
  canvas.width = Math.round((rows * (right - left) * WIDTH) / HEIGHT);
  canvas.height = Math.round(rows * up);
  const ctx = canvas.getContext("2d", { alpha: false, ...options });
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(
    canvas.width / ((right - left) * WIDTH),
    canvas.height / (up * HEIGHT),
  );
  ctx.translate(-left * WIDTH, (up - 1) * HEIGHT);
  return ctx;
}
/** Let a painting end in nothing, because its last row goes on below it. */
function fadeOut(ctx, { left, right }) {
  const fade = ctx.createLinearGradient(0, 0.93 * HEIGHT, 0, 0.995 * HEIGHT);
  fade.addColorStop(0, "#00000000");
  fade.addColorStop(1, "#000");
  ctx.fillStyle = fade;
  ctx.fillRect(
    left * WIDTH,
    0.93 * HEIGHT,
    (right - left) * WIDTH,
    0.07 * HEIGHT,
  );
}
function paintClouds(canvas, sheet, { night, vivid, wet, y }) {
  const ctx = stretch(canvas, sheet),
    r = random(218);
  // Stars and craters come first in the same random series.
  if (night) for (let i = STARS * 4 + 33 * 3; i--;) r();
  const look = {
    ...{ w: WIDTH, h: HEIGHT, x: orbX, y, radius: orbRadius },
    ...{ count: wet ? 68 : 51, vivid, wet },
    // Red, green and blue count the three colors. The rest is open sky.
    colors: { body: "#ff0000", rim: "#00ff00", rain: "#0000ff" },
  };
  clouds(ctx, r, look, sheet);
  fadeOut(ctx, sheet);
}
/** Stars, and the craters inside the moon, as one byte per texel. */
function paintStars(sheet) {
  const canvas = document.createElement("canvas"),
    ctx = stretch(canvas, sheet, { willReadFrequently: true }),
    { width, height } = canvas,
    { left, right, up } = sheet,
    r = random(218),
    more = random(419),
    y = 0.45 * HEIGHT,
    white = [255, 255, 255];
  scatter(ctx, r, WIDTH, HEIGHT, STARS, 2.4, white);
  // As many again for every further part of the sky, beside it and above it.
  for (const [x, top, w, h] of [
    [left, 0, -left, 1],
    [1, 0, right - 1, 1],
    [left, 1 - up, right - left, up - 1],
  ]) {
    ctx.save();
    ctx.translate(x * WIDTH, top * HEIGHT);
    scatter(ctx, more, w * WIDTH, h * HEIGHT, STARS * w * h, 2.4, white);
    ctx.restore();
  }
  fadeOut(ctx, sheet);
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(orbX, y, orbRadius, 0, 7);
  ctx.fill();
  craters(ctx, r, orbX, y, orbRadius, "#ffffff20");
  const { data } = ctx.getImageData(0, 0, width, height),
    out = new Uint8Array(width * height),
    sky = palettes[3].slice(0, 4).map((c) => channels(c)[1]),
    bright = STAR[1] / 255;
  canvas.width = canvas.height = 0;
  // A small star is an average over texels, and light averages in linear
  // steps. Store its share of light between the sky of its row and the star.
  for (let v = 0, at = 0; v < height; v++) {
    const down = ((v + 0.5) / height) * up - (up - 1),
      t = Math.max(stops[0], down),
      k = t < stops[1] ? 0 : t < stops[2] ? 1 : 2,
      part = (t - stops[k]) / (stops[k + 1] - stops[k]),
      dark = sky[k] + (sky[k + 1] - sky[k]) * part,
      base = linear(dark),
      span = linear(bright) - base;
    for (let u = 0; u < width; u++, at++) {
      const a = data[at * 4] / 255;
      if (!a) continue;
      const inMoon =
        ((left + ((u + 0.5) / width) * (right - left)) * WIDTH - orbX) ** 2 +
          (down * HEIGHT - y) ** 2 <
        orbRadius ** 2;
      out[at] = Math.round(
        255 * (inMoon ? a : (linear(dark + (bright - dark) * a) - base) / span),
      );
    }
  }
  return new T.DataTexture(out, width, height, T.RedFormat);
}

const vertex = `
 varying vec2 spot,leaf;
 uniform vec4 window;
 uniform vec3 sheet;
 void main(){
  spot=window.xy+window.zw*(position.xy*.5+.5);
  // The same place on the clouds and stars, which begin further left.
  leaf=vec2(spot.x-sheet.x,spot.y)/sheet.yz;
  gl_Position=vec4(position.xy,1.,1.);
 }`;
const ramp = (i) =>
  `mix(tones[${i}],tones[${i + 1}],(deep-(${stops[i]}))/${(stops[i + 1] - stops[i]).toFixed(2)})`;
const fragment = `
 varying vec2 spot,leaf;
 uniform sampler2D clouds,stars;
 uniform vec3 horizon,tones[4],disc,moonShade,starColor,body,rim,rain;
 uniform vec4 glow[3],cover;
 uniform float orbY,starry,intensity;
 vec3 toLinear(vec3 c){return mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,vec3(lessThanEqual(c,vec3(.04045))));}
 vec3 toScreen(vec3 c){return mix(1.055*pow(c,vec3(1./2.4))-.055,c*12.92,vec3(lessThanEqual(c,vec3(.0031308))));}
 float wisps(vec2 uv){
  uv.x+=floor(uv.y)*.357;
  vec2 id=floor(uv);
  vec2 seed=fract(sin(vec2(dot(id,vec2(41.7,117.)),dot(id,vec2(97.3,13.5))))*984.3);
  vec2 q=fract(uv)-.5;
  float y=q.y+(seed.x-.5)*.48+.25*q.x*q.x+.039*sin(q.x*12.+seed.y*8.);
  float taper=1.-smoothstep(.04,.31+seed.x*.18,abs(q.x));
  float arc=.14*taper*(seed.y+.23);
  return taper*smoothstep(.25,.7,seed.x)*((1.-smoothstep(.0,.028,abs(y)-arc))*.83+
    (1.-smoothstep(.0,.019,abs(y-.076-arc)-.013*taper))*.48);
 }
 void main(){
  vec2 uv=spot;
  float down=1.-uv.y;
  // Fine high ice, drawn in tapering strokes at different elevations.
  // These stay thin in clear weather without requiring a cloud texture.
  // Work them out first, while a phone has most registers free.
  vec2 air=vec2(uv.x*5.8,down);
  float silk=wisps(air*vec2(1.05,6.))+wisps(air*vec2(1.73,13.)+4.7)*.56;
  silk*=.27*smoothstep(0.,.07,uv.y)*(1.-.65*starry);
  // Above the painting the color of the zenith goes on, and below it the haze.
  float deep=clamp(down,${stops[0]},1.);
  vec3 c=deep<${stops[1]}?${ramp(0)}:deep<${stops[2]}?${ramp(1)}:${ramp(2)};
  vec2 away=vec2(uv.x*${WIDTH}.-${orbX.toFixed(2)},down*${HEIGHT}.-orbY);
  float far=length(away),edge=max(1.,fwidth(spot.y)*${HEIGHT}.);
  float inside=clamp((${orbRadius.toFixed(3)}-far)/edge+.5,0.,1.);
  float speck=min(starry,leaf.y)>0.?texture2D(stars,leaf).r:0.;
  if(speck>0.)c=toScreen(mix(toLinear(c),toLinear(starColor),speck*(1.-inside)));
  c=mix(c,rim,silk);
  float ring=min(1.,far/${(HEIGHT * 0.74).toFixed(2)});
  vec4 light=ring<.37?mix(glow[0],glow[1],ring/.37):mix(glow[1],glow[2],(ring-.37)/.63);
  float halo=exp(-max(0.,far-${orbRadius.toFixed(3)})*.014);
  c=mix(c,light.rgb,light.a*.64);
  c+=glow[0].rgb*(halo*.13+.043*exp(-ring*ring*3.));
  c+=glow[1].rgb*.052*exp(-abs(away.y)*.009-abs(away.x)*.0014);
  c=mix(c,mix(disc,moonShade,speck)+.12*(1.-starry),inside);
  c=mix(c,cover.rgb,cover.a);
  vec3 part=texture2D(clouds,leaf).rgb;
  c=c*max(0.,1.-part.r-part.g-part.b)+part.r*body+part.g*rim+part.b*rain;
  // The last band of sky picks up the same light as the far slopes.
  float bank=smoothstep(.57,1.,down+.016*sin(uv.x*43.)+.012*sin(uv.x*88.));
  c=mix(c,horizon,bank*(.38+.34*cover.a));
  // Sub-texel dither stays fixed while the eye moves.
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;
  c+=grain/216.;
  gl_FragColor=vec4(toLinear(max(c,vec3(0.)))*intensity,1.);
 }`;

/** The sky of the scene. It fills what the terrain leaves open. */
export function createSky(scene, largestTexture) {
  const nothing = new T.DataTexture(new Uint8Array(4), 1, 1),
    canvas = document.createElement("canvas"),
    held = { clouds: null, stars: null };
  nothing.needsUpdate = true;
  canvas.width = canvas.height = 0;
  const colors = (n) => Array.from({ length: n }, () => new T.Vector4()),
    uniforms = {
      horizon: { value: new T.Vector3() },
      window: { value: new T.Vector4() },
      sheet: { value: new T.Vector3() },
      clouds: { value: nothing },
      stars: { value: nothing },
      tones: { value: Array.from({ length: 4 }, () => new T.Vector3()) },
      glow: { value: colors(3) },
      cover: { value: new T.Vector4() },
      orbY: { value: 0 },
      starry: { value: 0 },
      intensity: { value: 1.29 },
    };
  for (const name of ["disc", "moonShade", "starColor", "body", "rim", "rain"])
    uniforms[name] = { value: new T.Vector3() };
  uniforms.starColor.value.fromArray(STAR).divideScalar(255);
  const rgb = (target, hex) => target.fromArray(channels(hex));
  rgb(uniforms.moonShade.value, "#76a9ce");
  rgb(uniforms.rain.value, "#162941");
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  // Last, so the depth test skips every pixel that terrain covers.
  mesh.renderOrder = 1;
  scene.add(mesh);
  function drop(name) {
    if (name === "clouds") canvas.width = canvas.height = 0;
    held[name]?.dispose();
    held[name] = null;
    uniforms[name].value = nothing;
  }
  function hold(name, texture) {
    drop(name);
    Object.assign(texture, {
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      needsUpdate: true,
    });
    held[name] = uniforms[name].value = texture;
  }
  let screen, // What `fit` was told.
    wanted, // The sheet that suits this screen.
    sheet, // The one that clouds and stars are painted on.
    shape = "", // What decides where the clouds are.
    stale = true,
    last;
  function repaint() {
    const [style, a] = last,
      night = style === 3,
      look = { night, vivid: style === 1, wet: !!a.wet, y: orbY(a) },
      key = JSON.stringify(look);
    // Keep a sharper or wider painting when the map shrinks.
    if (
      !(held.clouds || held.stars) ||
      sheet.left > wanted.left ||
      ["rows", "right", "up"].some((k) => sheet[k] < wanted[k])
    ) {
      drop("clouds");
      drop("stars");
      sheet = wanted;
      const { left, right, up } = sheet;
      uniforms.sheet.value.set(left, right - left, up);
    }
    if (a.weather === "Clear") drop("clouds");
    else if (!held.clouds || key !== shape) {
      shape = key;
      const texture = new T.CanvasTexture(canvas);
      texture.format = T.RGBFormat;
      texture.internalFormat = "RGB565";
      // The GPU has its own copy, so drop the pixels.
      texture.onUpdate = () => (canvas.width = canvas.height = 0);
      hold("clouds", texture);
      paintClouds(canvas, sheet, look);
    }
    if (!night) drop("stars");
    else if (!held.stars) {
      const texture = paintStars(sheet);
      texture.flipY = true;
      // A skier can look higher than the map does. The stars go on there.
      texture.wrapT = T.MirroredRepeatWrapping;
      texture.onUpdate = () => (texture.image = { width: 0, height: 0 });
      hold("stars", texture);
    }
  }
  return {
    update(style, a) {
      const p = colorsOf(style, a),
        { glow, disc } = orbOf(style);
      uniforms.horizon.value.fromArray(groundColors(style, a).haze);
      uniforms.tones.value.forEach((v, i) => rgb(v, p[i]));
      uniforms.glow.value.forEach((v, i) => rgb(v, glow[i]));
      rgb(uniforms.disc.value, disc);
      rgb(
        uniforms.body.value,
        style === 3
          ? p[5]
          : a.wet
            ? "#385170"
            : a.weather === "Snow"
              ? "#99adca"
              : p[5],
      );
      rgb(uniforms.rim.value, a.wet && style !== 3 ? "#8ba1b8" : p[4]);
      uniforms.orbY.value = orbY(a);
      uniforms.starry.value = +(style === 3);
      const { overhead, weather, wet, veil } = a;
      rgb(
        uniforms.cover.value,
        style === 3
          ? "#152443"
          : wet
            ? "#405677"
            : veil || weather === "Snow"
              ? "#ccdfec"
              : "#8396b2",
      ).w =
        weather === "Clear"
          ? 0
          : Math.min(0.94, overhead * (style === 1 ? 1.2 : 0.83));
      last = [style, a];
      stale = true;
    },
    /**
     * Match the painting to a screen: its vertical field of view, its aspect, its
     * height in device pixels and whether it is `narrow`.
     */
    fit(next) {
      screen = next;
      const size = extent(screen),
        { left, right, up } = size,
        // How wide it is for its `rows`, which are those of the plain painting.
        wide = ((right - left) * WIDTH) / HEIGHT,
        rows = Math.min(
          // One texel for every pixel.
          Math.ceil((scaleOf(viewOf(screen.fov)) * screen.height) / 16) * 16,
          Math.sqrt(TEXELS / (wide * up)),
          largestTexture / wide,
          largestTexture / up,
        );
      wanted = { ...size, rows: Math.floor(rows) };
      stale = true;
    },
    /** Get ready to draw the sky of a camera. See `skyWindow`. */
    aim(view) {
      // A page that hides the map has not told its size yet.
      if (!screen) return;
      const { x, y, w, h } = skyWindow({ ...screen, ...view });
      uniforms.window.value.set(x, y, w, h);
      if (stale) repaint();
      stale = false;
    },
    /** Paint and send again what a lost GPU context forgot. */
    restore() {
      // The old textures went with the context.
      held.clouds = held.stars = null;
      uniforms.clouds.value = uniforms.stars.value = nothing;
      stale = nothing.needsUpdate = true;
    },
    dispose() {
      drop("clouds");
      drop("stars");
      nothing.dispose();
      canvas.width = canvas.height = 0;
    },
  };
}
