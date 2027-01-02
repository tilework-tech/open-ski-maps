/** Lift lines come in between these distances from the eye, in meters. */
export const FADE = [550, 3750];
/** 0 close up, where the models show, and 1 where only lines can. */
export function remoteness(distance) {
  const t = Math.max(
    0,
    Math.min(1, (distance - FADE[0]) / (FADE[1] - FADE[0])),
  );
  return t * t * (3 - 2 * t);
}
/**
 * How the status of a lift looks, in CSS pixels. Sizes are [close up, and how much
 * more far away]. The 2D relief paints it here, and the 3D map in liftlines.js.
 */
export const statusStyle = {
  open: "#52ffce",
  shut: "#bac0ce",
  chosen: "#ffd277",
  edge: "#112235",
  casing: [2.3, 2, 0.86], // With how dense it is.
  core: [1, 1.5],
  dash: [6, 6],
  // A mark on each end. One of a closed lift has a bar, as far to each side.
  end: [3.2, 1.7, 2.4],
  border: 1.7,
  glow: 7,
  openRim: "#0d2933",
  shutFill: "#404557",
  shutRim: "#ffc2ad",
};
/** The color of a lift, and whether it gets dashes and the marks of a closed one. */
export const liftLook = ({ shut, chosen }) => ({
  color: statusStyle[chosen ? "chosen" : shut ? "shut" : "open"],
  shut: !!shut,
});
/** `ratio` is the scale of `ctx`, which a shadow does not follow by itself. */
export function ribbons(ctx, projections, state, distance, ratio = 1) {
  const strength = remoteness(distance);
  if (!strength) return;
  const { edge, casing, core, dash, end, border, glow } = statusStyle,
    { openRim, shutRim, shutFill } = statusStyle;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  const solid = Math.min(1, strength * 2);
  ctx.globalAlpha = solid;
  for (const [lift, { count, screen, hidden }] of projections) {
    if (lift.type !== "lift") continue;
    const { color: ink, shut } = liftLook({
      shut: state.ops.closed(lift, state.previous),
      chosen: state.highlight === lift,
    });
    ctx.beginPath();
    let start = true;
    for (let i = 0; i < count; i++) {
      if (hidden[i]) {
        start = true;
        continue;
      }
      if (start) ctx.moveTo(screen[i * 2], screen[i * 2 + 1]);
      else ctx.lineTo(screen[i * 2], screen[i * 2 + 1]);
      start = false;
    }
    ctx.setLineDash(shut ? dash : []);
    ctx.globalAlpha = solid * casing[2];
    ctx.strokeStyle = edge;
    ctx.lineWidth = casing[0] + casing[1] * strength;
    ctx.stroke();
    ctx.globalAlpha = solid;
    ctx.strokeStyle = ink;
    ctx.lineWidth = core[0] + core[1] * strength;
    ctx.stroke();
    ctx.setLineDash([]);
    for (const i of [0, count - 1]) {
      if (hidden[i]) continue;
      const x = screen[i * 2],
        y = screen[i * 2 + 1];
      ctx.beginPath();
      ctx.arc(x, y, end[0] + strength * end[1], 0, Math.PI * 2);
      ctx.shadowBlur = shut ? 0 : glow * ratio;
      ctx.shadowColor = ink;
      ctx.fillStyle = shut ? shutFill : ink;
      ctx.fill();
      ctx.strokeStyle = shut ? shutRim : openRim;
      ctx.lineWidth = border;
      ctx.stroke();
      ctx.shadowBlur = 0;
      if (shut) {
        ctx.beginPath();
        ctx.moveTo(x - end[2], y);
        ctx.lineTo(x + end[2], y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
