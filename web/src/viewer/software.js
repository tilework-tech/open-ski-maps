import { endpoints } from "./navigation";
import { height } from "./data";
import { h, flags, cover, osm, clamp } from "./data";
export function software(canvas, state, place) {
  const ctx = canvas.getContext("2d"),
    base = document.createElement("canvas");
  base.width = base.height = 1201;
  const b = base.getContext("2d", { willReadFrequently: true });
  let cx = 0,
    cz = 0,
    scale = 1,
    drag;
  document.querySelector("#hint").textContent = "2D relief";
  document.querySelector("#hint").style.display = "block";
  document.querySelector("#north").disabled = true;
  document.querySelector("#instructions").textContent =
    "WebGL is unavailable. This north-up relief map shows the same elevation data. Drag to pan, use + and − to zoom, and tap to inspect a point.";
  function draw() {
    const w = canvas.width,
      hh = canvas.height;
    ctx.fillStyle = "#232239";
    ctx.fillRect(0, 0, w, hh);
    ctx.save();
    ctx.translate(w / 2 - cx * scale, hh / 2 - cz * scale);
    ctx.scale(scale, scale);
    ctx.drawImage(base, -6000, -6000, 12000, 12000);
    function lines(paths, c, weight) {
      ctx.lineWidth = weight / scale;
      ctx.strokeStyle = c;
      for (const { p } of paths) {
        ctx.beginPath();
        p.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
        ctx.stroke();
      }
    }
    if (state.layers[5]) lines(osm.water, "#42bff5", 1.5);
    if (state.layers[4]) lines(osm.buildings, "#ffe599", 2);
    if (state.style === 3) lines(osm.roads, "#ffb462", 2);
    ctx.restore();
    place(
      (l) => [w / 2 + (l.x - cx) * scale, hh / 2 + (l.z - cz) * scale, false],
      0,
    );
  }
  function update() {
    b.drawImage(cover, 0, 0, 1201, 1201);
    const image = b.getImageData(0, 0, 1201, 1201),
      d = image.data;
    for (let i = 0; i < h.length; i++) {
      const light =
        clamp(
          0.57 +
            ((h[i + 1] - h[i - 1]) * 0.65 +
              (h[i + 1201] - h[i - 1201]) * 0.45) /
              100,
        ) || 0.4;
      const v = d[4 * i] > 120 && state.layers[2] ? 0.58 : 1;
      const low = [
          [62, 39, 83],
          [12, 62, 121],
          [43, 25, 80],
          [11, 17, 44],
          [40, 53, 80],
          [64, 87, 119],
          [26, 45, 66],
          [121, 153, 169],
        ][state.style],
        high = [
          [255, 198, 130],
          [255, 254, 243],
          [255, 105, 136],
          [117, 150, 214],
          [201, 220, 250],
          [224, 233, 255],
          [149, 177, 196],
          [233, 248, 255],
        ][state.style];
      const warn = state.layers[3] && flags[i];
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
                (a + (high[j] - a) * light * v * (1 - state.sky.wet * 0.22)) *
                (state.sky.time === "Morning" ? [1.09, 0.92, 0.87][j] : 1);
              const over =
                state.sky.cloudiness * 0.3 +
                state.sky.veil * 0.54 * clamp((h[i] / 4 - 470) / 620);
              return (
                base * (1 - over) +
                over * (state.style === 3 ? [57, 73, 108] : [182, 200, 215])[j]
              );
            }),
        i * 4,
      );
    }
    b.putImageData(image, 0, 0);
    draw();
  }
  function camera(i) {
    let width;
    [cx, cz, width] = state.scene.relief?.[i] ?? [0, 0, 5500];
    scale = Math.min(canvas.width, canvas.height) / width;
    draw();
  }
  function resize() {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    camera(state.view);
  }
  function pick(x, z) {
    const p = [
      cx + (x - canvas.width / 2) / scale,
      cz + (z - canvas.height / 2) / scale,
    ];
    if (p.every((v) => Math.abs(v) < 6000)) return p;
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
      cx = clamp(cx + (drag.clientX - e.clientX) / scale, -5500, 5500);
      cz = clamp(cz + (drag.clientY - e.clientY) / scale, -5500, 5500);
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
  return {
    lodge(f) {
      cx = f.x;
      cz = f.z;
      scale = Math.min(innerWidth, innerHeight) / 480;
      draw();
    },
    jump(f, action) {
      const xs = f.p.map((p) => p[0]),
        zs = f.p.map((p) => p[1]);
      if (action === "Full") {
        cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        cz = (Math.min(...zs) + Math.max(...zs)) / 2;
        scale =
          Math.min(
            canvas.width / (Math.max(...xs) - Math.min(...xs) + 120),
            canvas.height / (Math.max(...zs) - Math.min(...zs) + 120),
          ) * 0.6;
      } else {
        [cx, cz] = endpoints(f, height)[action === "Top" ? 0 : 1];
        scale = Math.min(canvas.width, canvas.height) / 380;
      }
      draw();
    },
    focus(x, z) {
      cx = x;
      cz = z;
      scale = 0.45;
      draw();
    },
    updateLifts() {},
    update,
    camera,
    resize,
    pick,
    zoom,
    north() {},
  };
}
