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
  cutback: { label: "Cut-back line", color: "#ff4a5e", width: 3.2 },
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
  stroke(ctx, 1.5, ink, shut ? 0.51 : 1);
}
function piste(ctx, f, shut, selected, casing = "#fffdfa") {
  const grade = gradeOf(f);
  const width = (grade.double ? 4.3 : 2.7) + (selected ? 1.8 : 0);
  if (selected) stroke(ctx, width + 5, "#ffd977", shut ? 0.42 : 0.95);
  stroke(ctx, width + 1.8, casing, shut ? 0.16 : 0.85);
  stroke(ctx, width, shut ? grade.faded : grade.ink, shut ? 0.51 : 1);
  if (grade.double) stroke(ctx, 1.05, "#fffcf1", shut ? 0.34 : 0.93);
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
    } else if (
      state.layers.trails &&
      ops.visible(f, state.previous, state.layers.closed)
    ) {
      const shut = ops.closed(f, state.previous);
      (f === current ? picked : shut ? faded : open).push([f, line, shut]);
    }
  }
  const shines = (f, shut) => !!glow && state.style === 3 && f.lit && !shut;
  for (const [f, line, shut] of [...open, ...picked])
    if (shines(f, shut)) lamps(ctx, line, view, glow);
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
        const casing = shines(f, shut) ? "#ffd27a" : undefined;
        piste(ctx, f, shut, current === f, casing);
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
