import { DOTS } from "./lines.js";

/** 0 close up, where the models show, and 1 where only lines can. */
export function remoteness(distance) {
  const t = Math.max(0, Math.min(1, (distance - 550) / 3200));
  return t * t * (3 - 2 * t);
}
/** `ratio` is the scale of `ctx`, which a shadow does not follow by itself. */
export function ribbons(ctx, projections, state, distance, ratio = 1) {
  const strength = remoteness(distance);
  if (!strength) return;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.globalAlpha = Math.min(1, strength * 2);
  for (const [lift, { count, screen, hidden }] of projections) {
    if (lift.type !== "lift") continue;
    const unsure = state.ops.unrecorded(lift, state.previous),
      shut = state.ops.closed(lift, state.previous),
      dull = shut || unsure,
      selected = state.highlight === lift;
    const ink = selected
      ? "#ffd277"
      : unsure
        ? "#dfe5f3"
        : shut
          ? "#bac0ce"
          : "#52ffce";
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
    ctx.setLineDash(unsure ? DOTS : shut ? [6, 6] : []);
    ctx.strokeStyle = "#112235dc";
    ctx.lineWidth = 2.3 + 2 * strength;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1 + 1.5 * strength;
    ctx.stroke();
    ctx.setLineDash([]);
    for (const i of [0, count - 1]) {
      if (hidden[i]) continue;
      const x = screen[i * 2],
        y = screen[i * 2 + 1];
      ctx.beginPath();
      ctx.arc(x, y, 3.2 + strength * 1.7, 0, Math.PI * 2);
      ctx.shadowBlur = dull ? 0 : 7 * ratio;
      ctx.shadowColor = ink;
      ctx.fillStyle = dull ? "#404557" : ink;
      ctx.fill();
      ctx.strokeStyle = shut ? "#ffc2ad" : unsure ? ink : "#0d2933";
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.shadowBlur = 0;
      if (shut) {
        ctx.beginPath();
        ctx.moveTo(x - 2.4, y);
        ctx.lineTo(x + 2.4, y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}
