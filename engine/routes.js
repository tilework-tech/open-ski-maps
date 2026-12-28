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
};
export const routeGroup = (f) =>
  f.kind === "track" ? "tracks" : "backcountry";
function path(ctx, points) {
  ctx.beginPath();
  let draw = false,
    visible = false;
  // Near the camera even short trails can project hundreds of screens away.
  // Skip offscreen edges before Canvas expands their dash patterns.
  const w = ctx.canvas.width + 12,
    h = ctx.canvas.height + 12;
  for (let j = 1; j < points.length; j++) {
    const [x, y, hidden] = points[j],
      [a, b, prevHidden] = points[j - 1];
    if (
      hidden ||
      prevHidden ||
      Math.max(x, a) < -12 ||
      Math.min(x, a) > w ||
      Math.max(y, b) < -12 ||
      Math.min(y, b) > h
    ) {
      draw = false;
      continue;
    }
    if (!draw) ctx.moveTo(a, b);
    ctx.lineTo(x, y);
    draw = visible = true;
  }

  return visible;
}
function stroke(ctx, width, ink, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.strokeStyle = ink;
  ctx.stroke();
}
/** Shade an area whose outline is fully in view, so it never reads as a run. */
function region(ctx, points, ink, alpha) {
  if (points.some(([, , hidden]) => hidden)) return;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.globalAlpha = alpha;
  ctx.fillStyle = ink;
  ctx.fill();
}
function outline(ctx, f, points, shut, selected) {
  const grade = gradeOf(f),
    ink = shut ? grade.faded : grade.ink;
  region(ctx, points, ink, (shut ? 0.08 : 0.15) + (selected ? 0.1 : 0));
  if (!path(ctx, points)) return;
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
function lamps(ctx, points, strength) {
  if (!path(ctx, points)) return;
  for (const [width, ink, alpha] of [
    [34, "#ffab4a", 0.13],
    [22, "#ffc06a", 0.24],
    [11, "#ffe0a0", 0.85],
  ])
    stroke(ctx, width, ink, alpha * strength);
}
/** `glow` from 0 to 1 is how much of the lamps' light the lines must draw. */
export function drawRoutes(ctx, projections, current, state, glow = 0) {
  const { ops } = state;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  // Draw closures first so a junction never washes out an open line.
  const faded = [],
    open = [],
    picked = [],
    tracks = [],
    backcountry = [],
    activeRoute = [];
  for (const [f, points] of projections) {
    if (f.type === "lift") continue;
    if (f.type === "offmap") {
      (f === current
        ? activeRoute
        : f.kind === "track"
          ? tracks
          : backcountry
      ).push([f, points]);
    } else if (
      state.layers.trails &&
      ops.visible(f, state.previous, state.layers.closed)
    ) {
      const shut = ops.closed(f, state.previous);
      (f === current ? picked : shut ? faded : open).push([f, points, shut]);
    }
  }
  const shines = (f, shut) => !!glow && state.style === 3 && f.lit && !shut;
  for (const [f, points, shut] of [...open, ...picked])
    if (shines(f, shut)) lamps(ctx, points, glow);
  for (const pass of [faded, open, picked, tracks, backcountry, activeRoute])
    for (const [f, points, shut] of pass) {
      if (f.area && f.type === "trail") {
        outline(ctx, f, points, shut, current === f);
        continue;
      }
      if (!path(ctx, points)) continue;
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
  ctx.restore();
}
