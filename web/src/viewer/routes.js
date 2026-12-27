import { closed, trailVisible } from "./status.js";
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
  grades[f.grade === "novice" ? "easy" : f.grade] ?? {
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
  f.layer === "tracks" ? "tracks" : "backcountry";
export const routeIndex = (f) => (routeGroup(f) === "tracks" ? 9 : 8);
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
function piste(ctx, f, shut, selected) {
  const grade = gradeOf(f);
  const width = (grade.double ? 4.3 : 2.7) + (selected ? 1.8 : 0);
  if (selected) stroke(ctx, width + 5, "#ffd977", shut ? 0.42 : 0.95);
  stroke(ctx, width + 1.8, "#fffdfa", shut ? 0.16 : 0.85);
  stroke(ctx, width, shut ? grade.faded : grade.ink, shut ? 0.51 : 1);
  if (grade.double) stroke(ctx, 1.05, "#fffcf1", shut ? 0.34 : 0.93);
}
export function drawRoutes(ctx, projections, current, state) {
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
    if (f.seats) continue;
    if (f.layer) {
      (f === current
        ? activeRoute
        : f.layer === "tracks"
          ? tracks
          : backcountry
      ).push([f, points]);
    } else if (
      state.layers[0] &&
      trailVisible(f, state.previous, state.layers[7])
    ) {
      const shut = closed(f, state.previous);
      (f === current ? picked : shut ? faded : open).push([f, points, shut]);
    }
  }
  // Paint light below every grade so adjacent and crossing lines stay legible.
  // The terrain's 14 m strip alone can be narrower than the stroke at overview zoom.
  if (state.style === 3)
    for (const pass of [open, picked])
      for (const [f, points, shut] of pass) {
        if (!f.lit || shut || !path(ctx, points)) continue;
        stroke(ctx, 19, "#ff942b", 0.1);
        stroke(ctx, 14, "#ffa034", 0.24);
        stroke(ctx, 10, "#ffb440", 0.5);
        stroke(ctx, 7, "#ffdc82", 0.86);
      }
  for (const pass of [faded, open, picked, tracks, backcountry, activeRoute])
    for (const [f, points, shut] of pass) {
      if (!path(ctx, points)) continue;
      if (!f.layer) {
        piste(ctx, f, shut, current === f);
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
