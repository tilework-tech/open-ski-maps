import { GROOMED, bridging, told } from "./streams.js";
import { woods } from "./woods.js";

// Ground cover drawn from the pack layers. Red holds forest density, green the
// glow of lit roads and blue the water. Editing a layer changes the forest.
// Shades of open, gladed and dense woods.
const DENSITY = [0, 172, 255];

function pen(ctx, radius) {
  const scale = ctx.canvas.width / (2 * radius);
  ctx.setTransform(
    scale,
    0,
    0,
    scale,
    ctx.canvas.width / 2,
    ctx.canvas.height / 2,
  );
  ctx.lineCap = ctx.lineJoin = "round";
  return (path, color, width, fill) => {
    ctx.beginPath();
    path.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    if (fill) ctx.fill();
  };
}
export function paintCover(pack, canvas) {
  const n = pack.mountain.terrain.canopy.size;
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const image = ctx.createImageData(n, n),
    pixels = new Uint32Array(image.data.buffer),
    shades = Uint32Array.from(DENSITY, (v) => 0xff000000 | v),
    trees = woods(pack);
  for (let i = 0; i < pixels.length; i++) pixels[i] = shades[trees[i]];
  ctx.putImageData(image, 0, 0);
  const draw = pen(ctx, pack.radius);
  // Glades thin the forest that is there. They never add trees.
  // Where glades overlap, they thin it once.
  ctx.globalCompositeOperation = "darken";
  for (const { path, glade, area, width_m = 68 } of pack.trails)
    if (glade) draw(path, "#560000", area ? 1 : width_m, area);
  ctx.globalCompositeOperation = "source-over";
  for (const { path } of pack.roads) draw(path, "#000", 18);
  for (const { path } of pack.lifts) {
    draw(path, "#000", 32);
    for (const [x, z] of [path[0], path.at(-1)]) {
      ctx.beginPath();
      ctx.arc(x, z, 43, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // An area is only the outline of a bowl, not cleared ground.
  // Its trees stay as they were measured.
  for (const { path, glade, area } of pack.trails)
    if (!glade && !area) draw(path, "#000", 16);
  for (const { path } of pack.buildings) draw(path, "#000", 10, true);
  const water = pack.water.filter((w) => !w.underground),
    large = (w) => w.lake || w.kind === "river",
    known = told(water);
  // No tree stands in large water. Small streams run under the branches.
  if (known)
    for (const { path, lake } of water.filter(large))
      draw(path, "#000", 7, lake);
  const wet = (list) => {
    ctx.globalCompositeOperation = "lighter";
    for (const { path, lake } of list) draw(path, "#00f", 10, lake);
  };
  wet(known ? water.filter((w) => !large(w)) : water);
  if (known) {
    // Snow bridges the smaller streams under a run, and corduroy goes on there.
    ctx.globalCompositeOperation = "multiply";
    for (const { path } of bridging(pack)) draw(path, "#ff0", 2 * GROOMED);
    wet(water.filter(large));
  }
  for (const { path } of pack.roads) draw(path, "#0f0", 13);
  ctx.globalCompositeOperation = "source-over";
}
/**
 * Runs lit for night skiing and open that day, in white. A canvas of any size
 * holds the whole map. In a small one, which stands for a distant view, the
 * runs stay two pixels wide. Averaging a large one would dim them until the
 * glow is gone.
 */
export function paintLit(pack, canvas, previous = false, size = 2048) {
  const lit = pack.trails.filter((t) => t.lit && pack.ops.running(t, previous)),
    width = Math.max(26, (2 * 2 * pack.radius) / size);
  canvas.width = canvas.height = size;
  // In memory, because all of it is read back. The GPU has shaders to compile by
  // then, and would answer late.
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const draw = pen(ctx, pack.radius);
  for (const { path, area } of lit) draw(path, "#fff", width, area);
}
