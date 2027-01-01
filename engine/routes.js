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
/** Teeth of a cut-back line: how far apart they are, and their size. */
export const teethStyle = { every: 22, size: 9 };
export const routeGroup = (f) =>
  f.type === "corridor"
    ? "corridor"
    : f.kind === "track"
      ? "tracks"
      : "backcountry";
/** The features off the lifts that the map shows now. */
export const shown = ({ trails, offmap, navigation }, state) => [
  ...(state.layers.trails ? trails.filter((t) => drawn(t, state)) : []),
  ...(state.offered
    ? offmap.filter((f) =>
        state.shows(f.kind === "track" ? "tracks" : "routes"),
      )
    : []),
  ...(navigation && state.shows("corridors") ? navigation.corridors : []),
  ...(navigation && state.shows("zones") ? navigation.cutback : []),
];

const CASING = "#fffdfa",
  GOLD = "#ffd977",
  /** Under everything off the runs. */
  DARK = "#322539";
/** Ribs across a groomed run. They fill its casing, so no line looks like rails. */
export const ribStyle = { dash: [1.3, 2.4], width: 6.4, alpha: 0.62 };
/** A glade has a broken line. Round ends would close its gaps. */
const broken = (f) => f.glade && { dash: gladeStyle.dash, butt: true };

/** An outline without a descent, which is shaded so that it never reads as a run. */
function outline(pen, f, line, shut, selected) {
  const grade = gradeOf(f),
    ink = shut ? grade.faded : grade.ink;
  pen.fill(line, ink, (shut ? 0.08 : 0.15) + (selected ? 0.1 : 0));
  pen.stroke(line, [
    selected && { width: 6, ink: GOLD, alpha: shut ? 0.42 : 0.95 },
    { width: 2.8, ink: CASING, alpha: shut ? 0.16 : 0.7 },
    { width: 1.5, ink, alpha: shut ? 0.51 : 1, ...broken(f) },
  ]);
  if (f.glade) pen.trees(line, shut);
}
function piste(pen, f, line, shut, selected, casing) {
  const grade = gradeOf(f),
    width = (grade.double ? 4.3 : 2.7) + (selected ? 1.8 : 0);
  pen.stroke(line, [
    selected && { width: width + 5, ink: GOLD, alpha: shut ? 0.42 : 0.95 },
    { width: width + 1.8, ink: casing, alpha: shut ? 0.16 : 0.85 },
    {
      width,
      ink: shut ? grade.faded : grade.ink,
      alpha: shut ? 0.51 : 1,
      ...broken(f),
    },
    grade.double && {
      width: 1.05,
      ink: "#fffcf1",
      alpha: shut ? 0.34 : 0.93,
      ...broken(f),
    },
  ]);
  if (f.glade) pen.trees(line, shut);
}
/** The line along `path`, which is all or a part of a run. */
function along(pen, f, line, path) {
  if (path === f.path) return line;
  const from = f.path.indexOf(path[0]);
  return pen.part(line, from, from + path.length - 1);
}
/** Corduroy for a map from far away, beneath the line in the color of its grade. */
function ribs(pen, f, line, shut, casing) {
  const grade = gradeOf(f),
    { dash, width, alpha } = ribStyle,
    wide = width + (grade.double ? 4.3 : 2.7);
  pen.stroke(line, [
    { width: wide + 1.2, ink: casing, alpha: shut ? 0.16 : 0.85 },
    {
      width: wide,
      ink: shut ? grade.faded : grade.ink,
      alpha: shut ? 0.3 : alpha,
      dash,
      butt: true,
    },
  ]);
}
/** A run in the background while the spotlight is on others. */
function dim(pen, f, line, shut) {
  const grade = gradeOf(f);
  pen.stroke(line, [
    { width: 3, ink: CASING, alpha: shut ? 0.08 : 0.2, ...broken(f) },
    {
      width: 1.8,
      ink: shut ? grade.faded : grade.ink,
      alpha: shut ? 0.18 : 0.34,
      ...broken(f),
    },
  ]);
}
/**
 * Lamps along a lit run, beneath its line. The line keeps its width on the
 * screen, so from far away it would cover the glow on the ground.
 */
const LAMPS = [
  { width: 34, ink: "#ffab4a", alpha: 0.13 },
  { width: 22, ink: "#ffc06a", alpha: 0.24 },
  { width: 11, ink: "#ffe0a0", alpha: 0.85 },
];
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
 * Draw the trails and routes in `lines`, from the bottom up. This alone decides
 * how each of them looks. `glow` says whether lit runs shine, as they do from far. A `pen` knows where the lines are and how to paint:
 *
 * - `stroke(line, looks)` paints one line in several looks, one over the other.
 *   A look has a `width` in CSS pixels, an `ink` and an `alpha`, and may have a
 *   `dash`, whose ends are round unless it is `butt`. Skip looks that are false.
 * - `lamps(line, looks)` does the same beneath everything else.
 * - `fill(line, ink, alpha)` shades the inside of an area.
 * - `trees(line, shut)` and `teeth(line, ink)` put signs along a line.
 * - `part(line, from, to)` is the line between two points of its path.
 */
export function paintRoutes(pen, lines, current, state, glow = 0) {
  const { ops } = state;
  // Draw closures first so a junction never washes out an open line.
  const faded = [],
    open = [],
    picked = [],
    tracks = [],
    backcountry = [],
    corridors = [],
    activeRoute = [];
  for (const [f, line] of lines) {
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
        dim(pen, f, line, shut);
      else (f === current ? picked : shut ? faded : open).push([f, line, shut]);
    }
  }
  const shines = (f) =>
    !!glow && state.style === 3 && f.lit && ops.running(f, state.previous);
  const casingOf = (f) => (shines(f) ? "#ffd27a" : CASING);
  for (const [f, line] of [...open, ...picked])
    if (shines(f)) pen.lamps(line, LAMPS);
  for (const [f, line, shut] of [...faded, ...open, ...picked]) {
    const path = ops.groomedLine(f, state.previous);
    if (path) ribs(pen, f, along(pen, f, line, path), shut, casingOf(f));
  }
  // The climb to a computed line, lighter than any way down.
  for (const [f, { approach }] of [...corridors, ...activeRoute]) {
    if (!approach) continue;
    const { color, dash, width } = routeStyles.approach;
    pen.stroke(approach, [
      { width: width + 2, ink: DARK, alpha: 0.8, dash },
      { width, ink: current === f ? "#fff8ce" : color, dash },
    ]);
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
      const selected = current === f;
      if (f.type === "trail") {
        if (f.area) outline(pen, f, line, shut, selected);
        else piste(pen, f, line, shut, selected, casingOf(f));
        continue;
      }
      const { color, dash, width } = routeStyles[routeGroup(f)];
      pen.stroke(line, [
        { width: width + (selected ? 4 : 2.4), ink: DARK, alpha: 0.93, dash },
        {
          width: width + (selected ? 1.5 : 0),
          ink: selected ? "#fff8ce" : color,
          dash,
        },
      ]);
    }
  const { color, width } = routeStyles.cutback;
  for (const [f, line] of lines) {
    if (f.type !== "cutback") continue;
    pen.stroke(line, [
      { width: width + 2.6, ink: "#2b1526", alpha: 0.9 },
      { width, ink: color },
    ]);
    pen.teeth(line, color);
  }
}

/** A line with teeth on its right, where the ground has no way back. */
function teeth(ctx, { count, screen, hidden }) {
  const { every, size } = teethStyle;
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
  ctx.globalAlpha = shut ? 0.2 : 0.9;
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = gladeStyle.edge;
  ctx.stroke();
  ctx.globalAlpha = shut ? 0.5 : 1;
  ctx.fillStyle = shut ? gladeStyle.faded : gladeStyle.tree;
  ctx.fill();
}
/** A pen for a flat canvas, where every line has been projected. */
function canvasPen(ctx, view) {
  const stroke = (line, looks) => {
    if (!traceLine(ctx, line, view)) return;
    for (const look of looks) {
      if (!look) continue;
      const { width, ink, alpha = 1, dash = [], butt } = look;
      ctx.setLineDash(dash);
      ctx.lineCap = butt ? "butt" : "round";
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineCap = "round";
  };
  return {
    stroke,
    // The flat map paints the lamps into its ground.
    lamps() {},
    /** Shade an area whose outline is fully in view. */
    fill({ count, screen, hidden }, ink, alpha) {
      if (hidden.includes(1)) return;
      ctx.beginPath();
      for (let i = 0; i < count; i++)
        ctx[i ? "lineTo" : "moveTo"](screen[i * 2], screen[i * 2 + 1]);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ink;
      ctx.fill();
    },
    trees: (line, shut) => trees(ctx, line, view, shut),
    teeth(line, ink) {
      teeth(ctx, line);
      ctx.globalAlpha = 1;
      ctx.fillStyle = ink;
      ctx.fill();
    },
    part({ screen, hidden, stops }, ...ends) {
      const [a, b] = ends.map((i) => stops?.[i] ?? i);
      return {
        count: b - a + 1,
        screen: screen.subarray(2 * a, 2 * b + 2),
        hidden: hidden.subarray(a, b + 1),
      };
    },
  };
}
/**
 * Draw them on a canvas. `view` is the size of the picture, as in `traceLine`.
 * The 2D relief uses this. The 3D map paints them on the snow in snowlines.js.
 */
export function drawRoutes(
  ctx,
  projections,
  current,
  state,
  view = ctx.canvas,
) {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  paintRoutes(canvasPen(ctx, view), projections, current, state);
  ctx.restore();
}
