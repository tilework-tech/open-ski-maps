import { endpoints } from "./navigation.js";
import { paintCover } from "./cover.js";
import { clamp } from "./pack.js";
import { plainGround, tintsAt } from "./sidecountry.js";

/** The darkest and the lightest ground in soft light, without the weather. */
const SOFT = [
  [84, 122, 152],
  [250, 252, 248],
];
/** North-up relief on a 2D canvas, for browsers without WebGL 2. */
export function software(canvas, state, place, pack, ui) {
  const { radius, size: n, dem: h, demScale, flags, height } = pack,
    { cameras } = pack.mountain,
    { $ } = ui,
    wet = pack.water.filter((w) => !w.underground),
    lit = pack.trails.filter((t) => t.lit);
  const ctx = canvas.getContext("2d"),
    cover = document.createElement("canvas"),
    base = document.createElement("canvas");
  paintCover(pack, cover);
  base.width = base.height = n;
  const b = base.getContext("2d", { willReadFrequently: true });
  // The size in CSS pixels, which everything below counts in.
  let w = 0,
    hh = 0,
    cx = 0,
    cz = 0,
    scale = 1,
    drag,
    drawn = false;
  // Fingers cannot zoom this map, so a phone keeps the buttons for it.
  ui.root.classList.add("relief");
  $("#hint").textContent = "2D relief";
  $("#hint").style.display = "block";
  $("#north").disabled = true;
  $("#instructions").textContent =
    "WebGL is unavailable. This north-up relief map shows the same elevation data. Drag to pan, use + and − to zoom, and tap to inspect a point.";
  function draw() {
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / hh, 0, 0);
    ctx.fillStyle = "#232239";
    ctx.fillRect(0, 0, w, hh);
    ctx.save();
    ctx.translate(w / 2 - cx * scale, hh / 2 - cz * scale);
    ctx.scale(scale, scale);
    ctx.drawImage(base, -radius, -radius, 2 * radius, 2 * radius);
    function lines(paths, c, weight) {
      ctx.lineWidth = weight / scale;
      ctx.strokeStyle = c;
      for (const { path: p } of paths) {
        ctx.beginPath();
        p.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
        ctx.stroke();
      }
    }
    if (state.layers.water) lines(wet, "#42bff5", 1.5);
    if (state.layers.places) lines(pack.buildings, "#ffe599", 2);
    if (state.sky.light === 3) lines(pack.roads, "#ffb462", 2);
    // The trail colors are drawn over this glow.
    if (state.style === 3 && state.layers.trails)
      lines(
        lit.filter((t) => pack.ops.running(t, state.previous)),
        "#ffdd8d",
        7,
      );
    ctx.restore();
    const across = (x) => w / 2 + (x - cx) * scale,
      down = (z) => hh / 2 + (z - cz) * scale;
    place(
      {
        project: ({ x, z }) => [across(x), down(z), false],
        projectLine({ count, place, screen }) {
          for (let i = 0; i < count; i++) {
            screen[i * 2] = across(place[i * 3]);
            screen[i * 2 + 1] = down(place[i * 3 + 2]);
          }
        },
      },
      0,
    );
  }
  function update() {
    const { light: kind, diffuse } = state.sky;
    b.drawImage(cover, 0, 0, n, n);
    const image = b.getImageData(0, 0, n, n),
      d = image.data;
    let low = [
        [62, 39, 83],
        [12, 62, 121],
        [43, 25, 80],
        [11, 17, 44],
        [40, 53, 80],
        [64, 87, 119],
        [26, 45, 66],
        [121, 153, 169],
      ][kind],
      high = [
        [255, 198, 130],
        [255, 254, 243],
        [255, 105, 136],
        [117, 150, 214],
        [201, 220, 250],
        [224, 233, 255],
        [149, 177, 196],
        [233, 248, 255],
      ][kind];
    if (diffuse) [low, high] = SOFT;
    else if (state.sky.time === "Morning")
      [low, high] = [low, high].map((color) =>
        color.map((v, j) => v * [1.09, 0.92, 0.87][j]),
      );
    if (pack.navigation && state.shows("zones") && !diffuse)
      [low, high] = [low, high].map((color) => plainGround(color, state));
    const contour = state.layers.treeline ? state.treeline : null,
      /** How many cells away the treeline is. */
      apart = (i) =>
        Math.abs(h[i] * demScale - contour) /
        (Math.hypot(h[i + 1] - h[i - 1], h[i + n] - h[i - n]) *
          (demScale / 2) || 1);
    for (let i = 0; i < h.length; i++) {
      const light =
        clamp(
          0.57 +
            ((h[i + 1] - h[i - 1]) * 0.65 + (h[i + n] - h[i - n]) * 0.45) *
              (demScale / 25),
        ) || 0.4;
      const wood = d[4 * i] / 255,
        v = state.layers.trees ? 1 - 0.42 * wood : 1;
      const warn = state.layers.steepness && flags[i],
        { trees, zone } = pack.navigation
          ? tintsAt(pack.navigation, i, wood, state)
          : {},
        tint = (tone, color, j) =>
          color
            ? tone * (1 - color[3]) +
              color[j] * 255 * color[3] * (0.5 + 0.5 * light)
            : tone;
      const line = contour === null ? Infinity : apart(i);
      if (line < 1.6 && !warn) {
        d.set(line < 0.6 ? [246, 255, 214] : [18, 58, 50], i * 4);
        continue;
      }
      d.set(
        warn
          ? warn & 8
            ? [255, 43, 169]
            : warn & 4
              ? [255, 222, 83]
              : warn & 2
                ? [255, 48, 74]
                : [255, 133, 27]
          : low.map((a, j) => {
              const base =
                a + (high[j] - a) * light * v * (1 - state.sky.wet * 0.22);
              const over =
                state.sky.overhead * 0.25 +
                state.sky.veil *
                  0.54 *
                  clamp((h[i] * demScale - pack.base) / pack.vertical - 0.12);
              // Clouds and fog lie over the trees, but never over a warning.
              const sky = (kind === 3 ? [57, 73, 108] : [182, 200, 215])[j];
              return tint(
                tint(base, trees, j) * (1 - over) + over * sky,
                zone,
                j,
              );
            }),
        i * 4,
      );
    }
    b.putImageData(image, 0, 0);
    draw();
  }
  function camera(i) {
    const { target, eye, width_m } = cameras[i];
    [cx, cz] = target;
    const width = width_m ?? Math.hypot(...eye) * 0.9;
    scale = Math.min(w, hh) / width;
    draw();
  }
  function resize() {
    if (!ui.width() || !ui.height()) return;
    const first = !drawn;
    w = ui.width();
    hh = ui.height();
    canvas.width = Math.round(w * ui.ratio());
    canvas.height = Math.round(hh * ui.ratio());
    if (first) camera(state.view);
    else draw();
    drawn = true;
  }
  function pick(x, z) {
    const p = [cx + (x - w / 2) / scale, cz + (z - hh / 2) / scale];
    if (p.every((v) => Math.abs(v) < radius)) return p;
  }
  function zoom(f) {
    scale = clamp(scale / f, 0.05, 2);
    draw();
  }
  canvas.onpointerdown = (e) => {
    drag = e;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      cx = clamp(
        cx + (drag.clientX - e.clientX) / scale,
        500 - radius,
        radius - 500,
      );
      cz = clamp(
        cz + (drag.clientY - e.clientY) / scale,
        500 - radius,
        radius - 500,
      );
      drag = e;
      draw();
    }
  };
  canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom(e.deltaY > 0 ? 1.2 : 0.82);
  };
  resize();
  update();
  return {
    lodge(f) {
      cx = f.x;
      cz = f.z;
      scale = Math.min(w, hh) / 480;
      draw();
    },
    jump(f, action) {
      const xs = f.path.map((p) => p[0]),
        zs = f.path.map((p) => p[1]);
      if (action === "Full") {
        cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        cz = (Math.min(...zs) + Math.max(...zs)) / 2;
        scale =
          Math.min(
            w / (Math.max(...xs) - Math.min(...xs) + 120),
            hh / (Math.max(...zs) - Math.min(...zs) + 120),
          ) * 0.6;
      } else {
        [cx, cz] = endpoints(f, height)[action === "Top" ? 0 : 1];
        scale = Math.min(w, hh) / 380;
      }
      draw();
    },
    focus(x, z) {
      cx = x;
      cz = z;
      scale = 0.45;
      draw();
    },
    highlight() {},
    redraw: draw,
    copy(target) {
      target.width = canvas.width;
      target.height = canvas.height;
      target.getContext("2d").drawImage(canvas, 0, 0);
    },
    update,
    camera,
    resize,
    pick,
    zoom,
    north() {},
    dispose() {},
  };
}
