/** 0 close up, where the models show, and 1 where only lines can. */
export function remoteness(distance) {
  const t = Math.max(0, Math.min(1, (distance - 550) / 3200));
  return t * t * (3 - 2 * t);
}
export function ribbons(ctx, projections, state, distance) {
  const strength = remoteness(distance);
  if (!strength) return;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.globalAlpha = Math.min(1, strength * 2);
  for (const [lift, points] of projections) {
    if (lift.type !== "lift") continue;
    const shut = state.ops.closed(lift, state.previous),
      selected = state.highlight === lift;
    const ink = selected ? "#ffd277" : shut ? "#bac0ce" : "#52ffce";
    ctx.beginPath();
    let start = true;
    for (const [x, y, behind] of points) {
      if (behind) {
        start = true;
        continue;
      }
      if (start) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      start = false;
    }
    ctx.setLineDash(shut ? [6, 6] : []);
    ctx.strokeStyle = "#112235dc";
    ctx.lineWidth = 2.3 + 2 * strength;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1 + 1.5 * strength;
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y, behind] of [points[0], points.at(-1)]) {
      if (behind) continue;
      ctx.beginPath();
      ctx.arc(x, y, 3.2 + strength * 1.7, 0, Math.PI * 2);
      ctx.shadowBlur = shut ? 0 : 7;
      ctx.shadowColor = ink;
      ctx.fillStyle = shut ? "#404557" : ink;
      ctx.fill();
      ctx.strokeStyle = shut ? "#ffc2ad" : "#0d2933";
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
