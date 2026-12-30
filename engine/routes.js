import { traceLine } from "./lines.js";

export const grades = {
  easy: { symbol: "●", label: "Easy", ink: "#00a255", faded: "#438567" },
  intermediate: {
    symbol: "■",
    label: "Intermediate",
    ink: "#0065e6",
    faded: "#426fae",
  },
  advanced: {
    symbol: "◆",
    label: "Advanced",
    ink: "#222835",
    faded: "#55595e",
  },
  expert: {
    symbol: "◆◆",
    label: "Expert",
    ink: "#080c16",
    faded: "#35383c",
    double: true,
  },
};
export const gradeOf = (f) =>
  grades[f.difficulty === "novice" ? "easy" : f.difficulty] ?? {
    symbol: "○",
    label: "Unrated",
    ink: "#665679",
    faded: "#797182",
  };
export const routeStyles = {
  backcountry: {
    name: "Backcountry routes",
    label: "Backcountry",
    color: "#ffad61",
    dash: [9, 7],
    width: 3.4,
  },
  tracks: {
    name: "Logging roads & tracks",
    label: "Forest road",
    color: "#e5c68e",
    dash: [0.6, 4.7],
    width: 2,
  },
  corridor: {
    label: "Computed line",
    color: "#dcaeff",
    dash: [11, 5],
    width: 2.6,
  },
  approach: {
    label: "Way up on foot",
    color: "#dcaeff",
    dash: [0.1, 7.5],
    width: 2.2,
  },
  cutback: { label: "Cut-back line", color: "#ff4a5e", width: 3.2 },
};
/** Trees beside a glade, so that it never reads as a cut run. */
export const gladeStyle = {
  label: "Glade",
  dash: [7, 5],
  tree: "#17734c",
  faded: "#5c8672",
  edge: "#f6fff4",
};
export const routeGroup = (f) =>
  f.type === "corridor"
    ? "corridor"
    : f.kind === "track"
      ? "tracks"
      : "backcountry";
/** A line with teeth on its right, where the ground has no way back. */
function teeth(ctx, { count, screen, hidden }, every = 22, size = 9) {
  ctx.beginPath();
  let left = every / 2;
  for (let i = 1; i < count; i++) {
    if (hidden[i - 1] || hidden[i]) continue;
    const x = screen[i * 2 - 2],
      y = screen[i * 2 - 1],
      dx = screen[i * 2] - x,
      dy = screen[i * 2 + 1] - y,
      length = Math.hypot(dx, dy);
    if (!length) continue;
    const u = dx / length,
      v = dy / length;
    for (; left < length; left += every) {
      const a = x + u * left,
        b = y + v * left;
      ctx.moveTo(a - (u * size) / 2, b - (v * size) / 2);
      ctx.lineTo(a - v * size, b + u * size);
      ctx.lineTo(a + (u * size) / 2, b + (v * size) / 2);
    }
    left -= length;
  }
}
function turnBack(ctx, line, view) {
  const { color, width } = routeStyles.cutback;
  if (!traceLine(ctx, line, view)) return;
  stroke(ctx, width + 2.6, "#2b1526", 0.9);
  stroke(ctx, width, color);
  teeth(ctx, line);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.fill();
}
function stroke(ctx, width, ink, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.strokeStyle = ink;
  ctx.stroke();
}
/** Shade an area whose outline is fully in view, so it never reads as a run. */
function region(ctx, line, ink, alpha) {
  const { count, screen, hidden } = line;
  if (hidden.includes(1)) return;
  ctx.beginPath();
  for (let i = 0; i < count; i++)
    ctx[i ? "lineTo" : "moveTo"](screen[i * 2], screen[i * 2 + 1]);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = ink;
  ctx.fill();
}
function outline(ctx, f, line, view, shut, selected) {
  const grade = gradeOf(f),
    ink = shut ? grade.faded : grade.ink;
  region(ctx, line, ink, (shut ? 0.08 : 0.15) + (selected ? 0.1 : 0));
  if (!traceLine(ctx, line, view)) return;
  if (selected) stroke(ctx, 6, "#ffd977", shut ? 0.42 : 0.95);
  stroke(ctx, 2.8, "#fffdfa", shut ? 0.16 : 0.7);
  if (f.glade) dashes(ctx);
  stroke(ctx, 1.5, ink, shut ? 0.51 : 1);
  ctx.setLineDash([]);
  ctx.lineCap = "round";
  if (f.glade) trees(ctx, line, view, shut);
}
/** A glade has a broken line. Round ends would close its gaps. */
function dashes(ctx) {
  ctx.setLineDash(gladeStyle.dash);
  ctx.lineCap = "butt";
}
function piste(ctx, f, line, view, shut, selected, casing = CASING) {
  const grade = gradeOf(f);
  const width = (grade.double ? 4.3 : 2.7) + (selected ? 1.8 : 0);
  if (selected) stroke(ctx, width + 5, "#ffd977", shut ? 0.42 : 0.95);
  stroke(ctx, width + 1.8, casing, shut ? 0.16 : 0.85);
  if (f.glade) dashes(ctx);
  stroke(ctx, width, shut ? grade.faded : grade.ink, shut ? 0.51 : 1);
  if (grade.double) stroke(ctx, 1.05, "#fffcf1", shut ? 0.34 : 0.93);
  ctx.setLineDash([]);
  ctx.lineCap = "round";
  if (f.glade) trees(ctx, line, view, shut);
}
const CASING = "#fffdfa";
/** Ribs across a groomed run. They fill its casing, so no line looks like rails. */
export const ribStyle = { dash: [1.3, 2.4], width: 6.4, alpha: 0.62 };
/** The samples of a line along `path`, which is all or a part of a run. */
function along(f, line, path) {
  if (path === f.path) return line;
  const from = f.path.indexOf(path[0]),
    [a, b] = [from, from + path.length - 1].map((i) => line.stops?.[i] ?? i);
  return {
    count: b - a + 1,
    screen: line.screen.subarray(2 * a, 2 * b + 2),
    hidden: line.hidden.subarray(a, b + 1),
  };
}
/** Corduroy for a map from far away, beneath the line in the color of its grade. */
function ribs(ctx, f, line, view, shut, casing = CASING) {
  if (!traceLine(ctx, line, view)) return;
  const grade = gradeOf(f),
    { dash, width, alpha } = ribStyle,
    wide = width + (grade.double ? 4.3 : 2.7);
  stroke(ctx, wide + 1.2, casing, shut ? 0.16 : 0.85);
  ctx.setLineDash(dash);
  ctx.lineCap = "butt";
  stroke(ctx, wide, shut ? grade.faded : grade.ink, shut ? 0.3 : alpha);
  ctx.setLineDash([]);
  ctx.lineCap = "round";
}
/** A run in the background while the spotlight is on others. */
function dim(ctx, f, line, view, shut) {
  if (!traceLine(ctx, line, view)) return;
  const grade = gradeOf(f);
  if (f.glade) dashes(ctx);
  stroke(ctx, 3, "#fffdfa", shut ? 0.08 : 0.2);
  stroke(ctx, 1.8, shut ? grade.faded : grade.ink, shut ? 0.18 : 0.34);
  ctx.setLineDash([]);
  ctx.lineCap = "round";
}
/** The outline of a small conifer that stands on a point of the screen. */
function conifer(ctx, x, y) {
  ctx.moveTo(x, y - 11);
  for (const [a, b] of [
    [3.4, -5.6],
    [1.9, -5.6],
    [4.6, 0],
    [-4.6, 0],
    [-1.9, -5.6],
    [-3.4, -5.6],
  ])
    ctx.lineTo(x + a, y + b);
  ctx.closePath();
}
/** Trees on both sides of a line in turn, and at least one on a short line. */
function trees(ctx, line, view, shut, every = 34, aside = 9) {
  const { count, screen, hidden } = line,
    w = view.width + 20,
    h = view.height + 20,
    edges = [];
  let total = 0;
  for (let i = 1; i < count; i++) {
    if (hidden[i - 1] || hidden[i]) continue;
    const x = screen[i * 2 - 2],
      y = screen[i * 2 - 1],
      dx = screen[i * 2] - x,
      dy = screen[i * 2 + 1] - y,
      length = Math.hypot(dx, dy);
    // Close to the camera, an edge can reach far beyond the picture.
    if (!length || length > 4000) continue;
    edges.push([x, y, dx / length, dy / length, length]);
    total += length;
  }
  ctx.beginPath();
  let left = Math.min(every, total) / 2,
    side = 1;
  for (const [x, y, u, v, length] of edges) {
    for (; left < length; left += every, side = -side) {
      const a = x + u * left - v * aside * side,
        b = y + v * left + u * aside * side + 5;
      if (a > -20 && a < w && b > -20 && b < h) conifer(ctx, a, b);
    }
    left -= length;
  }
  stroke(ctx, 2.6, gladeStyle.edge, shut ? 0.2 : 0.9);
  ctx.globalAlpha = shut ? 0.5 : 1;
  ctx.fillStyle = shut ? gladeStyle.faded : gladeStyle.tree;
  ctx.fill();
}
/**
 * Lamps along a lit run, beneath its line. The line keeps its width on the
 * screen, so from far away it would cover the glow on the ground.
 */
function lamps(ctx, line, view, strength) {
  if (!traceLine(ctx, line, view)) return;
  for (const [width, ink, alpha] of [
    [34, "#ffab4a", 0.13],
    [22, "#ffc06a", 0.24],
    [11, "#ffe0a0", 0.85],
  ])
    stroke(ctx, width, ink, alpha * strength);
}
/** Whether the map marks a run as groomed that day. */
export const marked = (f, { ops, previous }) =>
  ["reported", "typical"].includes(ops.grooming(f, previous));
/**
 * Whether a run is on the map. The spotlight also finds runs that a report calls
 * groomed but not open. Many wait for the lifts, or their source never says what
 * is open.
 */
export const drawn = (f, { ops, previous, layers, spotlight }) =>
  ops.visible(f, previous, layers.closed) ||
  (!!spotlight && ops.grooming(f, previous) === "reported");
/**
 * `glow` from 0 to 1 is how much of the lamps' light the lines must draw. `view`
 * is the size of the picture, as in `traceLine`.
 */
export function drawRoutes(
  ctx,
  projections,
  current,
  state,
  glow = 0,
  view = ctx.canvas,
) {
  const { ops } = state;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  // Draw closures first so a junction never washes out an open line.
  const faded = [],
    open = [],
    picked = [],
    tracks = [],
    backcountry = [],
    corridors = [],
    activeRoute = [];
  for (const [f, line] of projections) {
    if (f.type === "lift" || f.type === "cutback") continue;
    if (f.type === "corridor")
      (f === current ? activeRoute : corridors).push([f, line]);
    else if (f.type === "offmap") {
      (f === current
        ? activeRoute
        : f.kind === "track"
          ? tracks
          : backcountry
      ).push([f, line]);
    } else if (state.layers.trails && drawn(f, state)) {
      const shut = ops.closed(f, state.previous);
      if (state.spotlight && f !== current && !marked(f, state))
        dim(ctx, f, line, view, shut);
      else (f === current ? picked : shut ? faded : open).push([f, line, shut]);
    }
  }
  const shines = (f) =>
    !!glow && state.style === 3 && f.lit && ops.running(f, state.previous);
  const casingOf = (f) => (shines(f) ? "#ffd27a" : undefined);
  for (const [f, line] of [...open, ...picked])
    if (shines(f)) lamps(ctx, line, view, glow);
  for (const [f, line, shut] of [...faded, ...open, ...picked]) {
    const path = ops.groomedLine(f, state.previous);
    if (path) ribs(ctx, f, along(f, line, path), view, shut, casingOf(f));
  }
  // The climb to a computed line, lighter than any way down.
  for (const [f, { approach }] of [...corridors, ...activeRoute]) {
    if (!approach || !traceLine(ctx, approach, view)) continue;
    const { color, dash, width } = routeStyles.approach;
    ctx.setLineDash(dash);
    stroke(ctx, width + 2, "#322539", 0.8);
    stroke(ctx, width, current === f ? "#fff8ce" : color);
    ctx.setLineDash([]);
  }
  for (const pass of [
    faded,
    open,
    picked,
    tracks,
    corridors,
    backcountry,
    activeRoute,
  ])
    for (const [f, line, shut] of pass) {
      if (f.area && f.type === "trail") {
        outline(ctx, f, line, view, shut, current === f);
        continue;
      }
      if (!traceLine(ctx, line, view)) continue;
      if (f.type === "trail") {
        piste(ctx, f, line, view, shut, current === f, casingOf(f));
        continue;
      }
      const { color, dash, width } = routeStyles[routeGroup(f)];
      ctx.setLineDash(dash);
      stroke(ctx, width + (current === f ? 4 : 2.4), "#322539", 0.93);
      stroke(
        ctx,
        width + (current === f ? 1.5 : 0),
        current === f ? "#fff8ce" : color,
      );
    }
  ctx.setLineDash([]);
  for (const [f, line] of projections)
    if (f.type === "cutback") turnBack(ctx, line, view);
  ctx.restore();
}
