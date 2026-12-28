import * as T from "three";
import { random } from "./random.js";

const palettes = [
  [
    "#884254",
    "#ef7250",
    "#ffb34f",
    "#ffe2a0",
    "#ffcd7e",
    "#bf5052",
    "#b6534c",
    "#853c4d",
    "#49273f",
    "#2b2039",
  ],
  [
    "#13529f",
    "#288bd2",
    "#74c8ed",
    "#fffde8",
    "#ffffff",
    "#c1eeff",
    "#e6fbff",
    "#517eab",
    "#354d7c",
    "#182c50",
  ],
  [
    "#221842",
    "#673a84",
    "#ef6174",
    "#ffad78",
    "#ff9392",
    "#592c69",
    "#fb7182",
    "#713969",
    "#422f62",
    "#201e42",
  ],
  [
    "#070d29",
    "#18285a",
    "#516daa",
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
  "#4867a0",
  "#98bcd7",
  "#ffd2a3",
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
const stops = [0, 0.38, 0.78, 1];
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

/** Clouds between the sun and the eye. They leave the sun itself clear. */
function clouds(ctx, r, { w, h, x, y, radius, count, vivid, wet, colors }) {
  const { body, rim, rain } = colors;
  function cloud(x, y, size, high, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    let v = 0;
    for (let k = 0; k <= 56; k++) {
      v = v * 0.79 + (r() - 0.47) * 0.33;
      const t = k / 56;
      ctx.lineTo(
        x + size * t,
        y -
          high *
            (0.8 + v + 0.17 * Math.sin(t * 20)) *
            Math.pow(Math.sin(t * Math.PI), 0.57),
      );
    }
    for (let k = 24; k >= 0; k--)
      ctx.lineTo(x + (size * k) / 24, y + high * r() * 0.081);
    ctx.fill();
  }
  for (let j = 0; j < count; j++) {
    const cx = (r() * 1.3 - 0.3) * w,
      cy = r() * h,
      s = w * (0.02 + 0.25 * r()),
      a = (0.018 + r() * 0.078) * h * Math.min(1, 1.35 - cy / h);
    if (
      Math.abs(cx + s / 2 - x) < s * 0.45 + radius &&
      Math.abs(cy - y) < radius * 1.4
    )
      continue;
    cloud(cx, cy, s, a, body + (vivid ? "99" : "50"));
    cloud(cx, cy + 1, s * 0.94, a * 0.34, rim + "99");
    cloud(cx + s * 0.23, cy + a * 0.27, s * 0.94, a * 0.09, rim + "b0");
  }
  if (wet)
    for (let j = 0; j < 18; j++)
      cloud((r() - 0.4) * w, r() * h * 0.72, w * 0.66, h * 0.18, rain + "55");
}

/** A small picture of one time of day, for its button. */
export function paint(c, i, atmosphere) {
  const ctx = c.getContext("2d"),
    r = random(218),
    p = colorsOf(i, atmosphere),
    w = c.width,
    h = c.height;
  const grad = ctx.createLinearGradient(0, 0, 0, h * 0.66);
  p.slice(0, 4).forEach((v, j) => grad.addColorStop(stops[j], v));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const x = w * 0.72,
    y = h * (atmosphere?.time === "Morning" ? 0.39 : 0.32),
    radius = h * 0.121;
  if (i === 3) scatter(ctx, r, w, h, 92, 1.6, [228, 245, 255]);
  const { glow, disc } = orbOf(i),
    halo = ctx.createRadialGradient(x, y, 0, x, y, h * 0.74);
  glow.forEach((v, j) => halo.addColorStop([0, 0.37, 1][j], v));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 7);
  ctx.fill();
  if (i === 3) craters(ctx, r, x, y, radius, "#76a9ce20");
  clouds(ctx, r, {
    ...{ w, h, x, y, radius, count: 12, vivid: i === 1 },
    colors: { body: p[5], rim: p[4] },
  });
  for (let j = 0; j < 4; j++) {
    const color = p[6 + j],
      base = 0.38 + 0.115 * j;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    let v = 0;
    for (let u = 0; u <= w; u += 2) {
      const t = u / w;
      v = v * 0.88 + (r() - 0.5) * 0.032;
      const a =
        h *
        (base +
          v -
          0.18 * Math.max(0, 1 - 4 * Math.abs(t - 0.25 - 0.15 * j)) +
          0.065 * Math.cos(13 * t + j * 3));
      ctx.lineTo(u, a);
      if (j > 1 && r() > 0.5) {
        ctx.lineTo(u + 1, a - h * (0.04 + r() * 0.11));
        ctx.lineTo(u + 3, a);
      }
    }
    ctx.lineTo(w, h);
    ctx.fill();
  }
}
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
  orbRadius = 0.139 * HEIGHT,
  orbY = (atmosphere) => (atmosphere.time === "Morning" ? 0.61 : 0.45) * HEIGHT;

function paintClouds(canvas, rows, { night, vivid, wet, y }) {
  canvas.height = rows;
  canvas.width = Math.round((rows * WIDTH) / HEIGHT);
  const ctx = canvas.getContext("2d", { alpha: false }),
    r = random(218);
  // Stars and craters come first in the same random series.
  if (night) for (let i = STARS * 4 + 33 * 3; i--;) r();
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, rows);
  ctx.scale(canvas.width / WIDTH, rows / HEIGHT);
  clouds(ctx, r, {
    ...{ w: WIDTH, h: HEIGHT, x: orbX, y, radius: orbRadius },
    ...{ count: 29, vivid, wet },
    // Red, green and blue count the three colors. The rest is open sky.
    colors: { body: "#ff0000", rim: "#00ff00", rain: "#0000ff" },
  });
}
/** Stars, and the craters inside the moon, as one byte per texel. */
function paintStars(rows) {
  const canvas = document.createElement("canvas"),
    r = random(218),
    y = 0.45 * HEIGHT,
    scale = rows / HEIGHT,
    width = Math.round(WIDTH * scale);
  canvas.width = width;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  });
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, rows);
  ctx.scale(scale, scale);
  scatter(ctx, r, WIDTH, HEIGHT, STARS, 2.4, [255, 255, 255]);
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(orbX, y, orbRadius, 0, 7);
  ctx.fill();
  craters(ctx, r, orbX, y, orbRadius, "#ffffff20");
  const { data } = ctx.getImageData(0, 0, width, rows),
    out = new Uint8Array(width * rows),
    sky = palettes[3].slice(0, 4).map((c) => channels(c)[1]),
    bright = STAR[1] / 255;
  canvas.width = canvas.height = 0;
  // A small star is an average over texels, and light averages in linear
  // steps. Store its share of light between the sky of its row and the star.
  for (let v = 0, at = 0; v < rows; v++) {
    const t = (v + 0.5) / rows,
      k = t < stops[1] ? 0 : t < stops[2] ? 1 : 2,
      part = (t - stops[k]) / (stops[k + 1] - stops[k]),
      dark = sky[k] + (sky[k + 1] - sky[k]) * part,
      base = linear(dark),
      span = linear(bright) - base;
    for (let u = 0; u < width; u++, at++) {
      const a = data[at * 4] / 255;
      if (!a) continue;
      const inMoon =
        ((u + 0.5) / scale - orbX) ** 2 + ((v + 0.5) / scale - y) ** 2 <
        orbRadius ** 2;
      out[at] = Math.round(
        255 * (inMoon ? a : (linear(dark + (bright - dark) * a) - base) / span),
      );
    }
  }
  return new T.DataTexture(out, width, rows, T.RedFormat);
}

const vertex = `
 varying vec2 spot;
 uniform vec4 window;
 void main(){
  spot=window.xy+window.zw*(position.xy*.5+.5);
  gl_Position=vec4(position.xy,1.,1.);
 }`;
const fragment = `
 varying vec2 spot;
 uniform sampler2D clouds,stars;
 uniform vec3 tones[4],disc,moonShade,starColor,body,rim,rain;
 uniform vec4 glow[3],cover;
 uniform float orbY,starry,intensity;
 vec3 toLinear(vec3 c){return mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,vec3(lessThanEqual(c,vec3(.04045))));}
 vec3 toScreen(vec3 c){return mix(1.055*pow(c,vec3(1./2.4))-.055,c*12.92,vec3(lessThanEqual(c,vec3(.0031308))));}
 void main(){
  vec2 uv=clamp(spot,vec2(0.),vec2(1.));
  float down=1.-uv.y;
  vec3 c=down<${stops[1]}?mix(tones[0],tones[1],down/${stops[1]}):
   down<${stops[2]}?mix(tones[1],tones[2],(down-${stops[1]})/${(stops[2] - stops[1]).toFixed(2)}):
   mix(tones[2],tones[3],(down-${stops[2]})/${(1 - stops[2]).toFixed(2)});
  vec2 away=vec2(uv.x*${WIDTH}.-${orbX.toFixed(2)},down*${HEIGHT}.-orbY);
  float far=length(away),edge=max(1.,fwidth(spot.y)*${HEIGHT}.);
  float inside=clamp((${orbRadius.toFixed(3)}-far)/edge+.5,0.,1.);
  float speck=starry>0.?texture2D(stars,uv).r:0.;
  if(speck>0.)c=toScreen(mix(toLinear(c),toLinear(starColor),speck*(1.-inside)));
  float ring=min(1.,far/${(HEIGHT * 0.74).toFixed(2)});
  vec4 light=ring<.37?mix(glow[0],glow[1],ring/.37):mix(glow[1],glow[2],(ring-.37)/.63);
  c=mix(c,light.rgb,light.a);
  c=mix(c,mix(disc,moonShade,speck),inside);
  c=mix(c,cover.rgb,cover.a);
  vec3 part=texture2D(clouds,uv).rgb;
  c=c*max(0.,1.-part.r-part.g-part.b)+part.r*body+part.g*rim+part.b*rain;
  gl_FragColor=vec4(toLinear(c)*intensity,1.);
 }`;

/** The sky of the scene. It fills what the terrain leaves open. */
export function createSky(scene, largestTexture) {
  const most = Math.min(HEIGHT, Math.floor((largestTexture * HEIGHT) / WIDTH));
  const nothing = new T.DataTexture(new Uint8Array(4), 1, 1),
    canvas = document.createElement("canvas"),
    held = { clouds: null, stars: null };
  nothing.needsUpdate = true;
  canvas.width = canvas.height = 0;
  const colors = (n) => Array.from({ length: n }, () => new T.Vector4()),
    uniforms = {
      window: { value: new T.Vector4() },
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
  let shape = "",
    rows = 0,
    wanted = most,
    stale = true,
    last;
  function repaint() {
    const [style, a] = last,
      night = style === 3,
      cloudy = a.weather !== "Clear",
      look = { night, vivid: style === 1, wet: !!a.wet, y: orbY(a) },
      key = cloudy ? JSON.stringify(look) : "";
    // Keep a sharper painting when the map shrinks.
    if (key !== shape || (cloudy && rows < wanted)) {
      shape = key;
      if (cloudy) {
        rows = wanted;
        const texture = new T.CanvasTexture(canvas);
        texture.format = T.RGBFormat;
        texture.internalFormat = "RGB565";
        // The GPU has its own copy, so drop the pixels.
        texture.onUpdate = () => (canvas.width = canvas.height = 0);
        hold("clouds", texture);
        paintClouds(canvas, rows, look);
      } else drop("clouds");
    }
    if (night && !held.stars) {
      const texture = paintStars(most);
      texture.flipY = true;
      texture.onUpdate = () => (texture.image = { width: 0, height: 0 });
      hold("stars", texture);
    } else if (!night) drop("stars");
  }
  return {
    update(style, a) {
      const p = colorsOf(style, a),
        { glow, disc } = orbOf(style);
      uniforms.tones.value.forEach((v, i) => rgb(v, p[i]));
      uniforms.glow.value.forEach((v, i) => rgb(v, glow[i]));
      rgb(uniforms.disc.value, disc);
      rgb(uniforms.body.value, p[5]);
      rgb(uniforms.rim.value, p[4]);
      uniforms.orbY.value = orbY(a);
      uniforms.starry.value = +(style === 3);
      const { cloudiness, weather, wet, veil } = a;
      rgb(
        uniforms.cover.value,
        style === 3
          ? "#152443"
          : wet
            ? "#33455d"
            : veil
              ? "#d1dfeb"
              : "#8396b2",
      ).w =
        weather === "Clear"
          ? 0
          : Math.min(0.94, cloudiness * (style === 1 ? 1.2 : 0.83));
      last = [style, a];
      stale = true;
    },
    /** Match the painting to a view this many device pixels high. */
    fit(height) {
      // The lowest camera angle leaves this share of the view to the sky.
      wanted = Math.min(most, Math.ceil((0.655 * height) / 16) * 16);
      stale = true;
    },
    /** Get ready to draw this part of the painting. */
    aim(x, y, w, h) {
      uniforms.window.value.set(x, y, w, h);
      if (stale) repaint();
      stale = false;
    },
    /** Paint and send again what a lost GPU context forgot. */
    restore() {
      // The old textures went with the context.
      held.clouds = held.stars = null;
      uniforms.clouds.value = uniforms.stars.value = nothing;
      shape = "";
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
