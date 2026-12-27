// Ground cover drawn from the pack layers. Red holds forest density, green the
// glow of lit roads and blue the water. Editing a layer changes the forest.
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
    shades = DENSITY.map((v) => (0xff000000 | v) >>> 0);
  for (let i = 0; i < pixels.length; i++) pixels[i] = shades[pack.canopy[i]];
  ctx.putImageData(image, 0, 0);
  const draw = pen(ctx, pack.radius);
  // Glades thin the forest that is there. They never add trees.
  ctx.globalCompositeOperation = "multiply";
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
  for (const { path, glade, area } of pack.trails)
    if (!glade) draw(path, "#000", area ? 1 : 16, area);
  for (const { path } of pack.buildings) draw(path, "#000", 10, true);
  ctx.globalCompositeOperation = "lighter";
  for (const { path, lake } of pack.water) draw(path, "#00f", 10, lake);
  for (const { path } of pack.roads) draw(path, "#0f0", 13);
  ctx.globalCompositeOperation = "source-over";
}
/** Runs lit for night skiing and open that day, in white. */
export function paintLit(pack, canvas, previous = false) {
  const lit = pack.trails.filter((t) => t.lit && !pack.ops.closed(t, previous));
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const draw = pen(ctx, pack.radius);
  for (const { path, area } of lit) draw(path, "#fff", 26, area);
}
