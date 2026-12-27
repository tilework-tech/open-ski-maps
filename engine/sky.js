import { random } from "./random.js";
const palettes = [
  [
    "#884254",
    "#ef7250",
    "#ffb34f",
    "#ffe2a0",
    "#ffcd7e",
    "#bf5052",
    "#b6534c",
    "#853c4d",
    "#49273f",
    "#2b2039",
  ],
  [
    "#13529f",
    "#288bd2",
    "#74c8ed",
    "#fffde8",
    "#ffffff",
    "#c1eeff",
    "#e6fbff",
    "#517eab",
    "#354d7c",
    "#182c50",
  ],
  [
    "#221842",
    "#673a84",
    "#ef6174",
    "#ffad78",
    "#ff9392",
    "#592c69",
    "#fb7182",
    "#713969",
    "#422f62",
    "#201e42",
  ],
  [
    "#070d29",
    "#18285a",
    "#516daa",
    "#b9d0f9",
    "#7a96ce",
    "#1e3262",
    "#526ba1",
    "#364d80",
    "#1c2a57",
    "#090e2e",
  ],
  [
    "#374968",
    "#7a92b0",
    "#b3c9de",
    "#f6faff",
    "#cddce7",
    "#6b809f",
    "#849ab8",
    "#465d7f",
    "#263f65",
    "#192843",
  ],
  [
    "#486480",
    "#809abd",
    "#d1e3ea",
    "#eff5fa",
    "#cddce7",
    "#6b809f",
    "#849ab8",
    "#465d7f",
    "#263f65",
    "#192843",
  ],
  [
    "#101f32",
    "#273a50",
    "#576e83",
    "#9caeb6",
    "#596e85",
    "#233347",
    "#627283",
    "#394e64",
    "#243349",
    "#142137",
  ],
  [
    "#95a9b8",
    "#ccdce3",
    "#dce6ea",
    "#ebf0f4",
    "#dee7eb",
    "#e4edef",
    "#bdcfd6",
    "#9aafbe",
    "#7994a8",
    "#52697f",
  ],
];
export function paint(c, i, mini = false, atmosphere) {
  const ctx = c.getContext("2d"),
    r = random(218),
    p =
      atmosphere?.time === "Morning"
        ? [
            "#4867a0",
            "#98bcd7",
            "#ffd2a3",
            "#fff2d5",
            "#ffdfc3",
            "#8c96bf",
            "#ffc39b",
            "#9b92ad",
            "#535b89",
            "#243654",
          ]
        : palettes[i],
    w = c.width,
    h = c.height;
  const cloudiness = atmosphere?.cloudiness ?? 0;
  const grad = ctx.createLinearGradient(0, 0, 0, h * (mini ? 0.66 : 1));
  p.slice(0, 4).forEach((v, j) => grad.addColorStop([0, 0.38, 0.78, 1][j], v));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const x = w * (mini ? 0.72 : 0.663),
    y =
      h *
      (atmosphere?.time === "Morning"
        ? mini
          ? 0.39
          : 0.61
        : mini
          ? 0.32
          : 0.45),
    radius = h * (mini ? 0.121 : 0.139);
  if (i === 3 || i === 4)
    for (let j = 0; j < (mini ? 92 : i === 3 ? 3400 : 6000); j++) {
      const sx = r() * w,
        sy = r() * h,
        rad = r() ** 6 * (mini ? 1.6 : 2.4) + 0.46;
      ctx.fillStyle = "rgba(228,245,255," + (0.2 + r() * 0.8) + ")";
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, 7);
      ctx.fill();
      if (rad > 2.65) {
        ctx.fillRect(sx - 0.65, sy - 6, 1.3, 12);
        ctx.fillRect(sx - 5, sy - 0.65, 10, 1.3);
      }
    }
  if (i < 4) {
    const halo = ctx.createRadialGradient(x, y, 0, x, y, h * 0.74);
    halo.addColorStop(
      0,
      i === 3 ? "#c0eaffdd" : i === 1 ? "#fffffff4" : "#fffbb6",
    );
    halo.addColorStop(
      0.37,
      i === 3 ? "#8fcfff48" : i === 1 ? "#ffffff40" : "#ffc85e88",
    );
    halo.addColorStop(1, i === 3 ? "#99bbff00" : "#ffe98500");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = i === 3 ? "#e8fbff" : i === 1 ? "#fffffc" : "#fffbd0";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 7);
    ctx.fill();
    if (i === 3) {
      for (let j = 0; j < 33; j++) {
        const a = 6.28 * r(),
          d = r() * 0.8 * radius;
        ctx.fillStyle = "#76a9ce20";
        ctx.beginPath();
        ctx.arc(
          x + d * Math.cos(a),
          y + d * Math.sin(a),
          radius * 0.17 * r(),
          0,
          7,
        );
        ctx.fill();
      }
    }
  }
  if (atmosphere?.weather === "Clear") return;
  if (cloudiness) {
    ctx.fillStyle =
      i === 3
        ? "#152443"
        : atmosphere.wet
          ? "#33455d"
          : atmosphere.veil
            ? "#d1dfeb"
            : "#8396b2";
    ctx.globalAlpha = Math.min(0.94, cloudiness * (i === 1 ? 1.2 : 0.83));
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  function cloud(x, y, size, high, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    let v = 0;
    for (let k = 0; k <= 56; k++) {
      v = v * 0.79 + (r() - 0.47) * 0.33;
      const t = k / 56;
      ctx.lineTo(
        x + size * t,
        y -
          high *
            (0.8 + v + 0.17 * Math.sin(t * 20)) *
            Math.pow(Math.sin(t * Math.PI), 0.57),
      );
    }
    for (let k = 24; k >= 0; k--)
      ctx.lineTo(x + (size * k) / 24, y + high * r() * 0.081);
    ctx.fill();
  }
  for (let j = 0; j < (mini ? 12 : 29); j++) {
    const cx = (r() * 1.3 - 0.3) * w,
      cy = r() * h,
      s = w * (0.02 + 0.25 * r()),
      a = (0.018 + r() * 0.078) * h * Math.min(1, 1.35 - cy / h);
    if (
      Math.abs(cx + s / 2 - x) < s * 0.45 + radius &&
      Math.abs(cy - y) < radius * 1.4
    )
      continue;
    cloud(cx, cy, s, a, p[5] + (i === 1 ? "99" : "50"));
    cloud(cx, cy + 1, s * 0.94, a * 0.34, p[4] + "99");
    cloud(cx + s * 0.23, cy + a * 0.27, s * 0.94, a * 0.09, p[4] + "b0");
  }
  if (i === 6 || atmosphere?.wet) {
    for (let j = 0; j < 18; j++)
      cloud((r() - 0.4) * w, r() * h * 0.72, w * 0.66, h * 0.18, "#16294155");
  }
  if (!mini) return;
  for (let j = 0; j < 4; j++) {
    const color = p[6 + j],
      base = 0.38 + 0.115 * j;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    let v = 0;
    for (let u = 0; u <= w; u += 2) {
      const t = u / w;
      v = v * 0.88 + (r() - 0.5) * 0.032;
      const a =
        h *
        (base +
          v -
          0.18 * Math.max(0, 1 - 4 * Math.abs(t - 0.25 - 0.15 * j)) +
          0.065 * Math.cos(13 * t + j * 3));
      ctx.lineTo(u, a);
      if (j > 1 && r() > 0.5) {
        ctx.lineTo(u + 1, a - h * (0.04 + r() * 0.11));
        ctx.lineTo(u + 3, a);
      }
    }
    ctx.lineTo(w, h);
    ctx.fill();
  }
  if (i === 6 || atmosphere?.wet) {
    ctx.strokeStyle = "#d5f6ff99";
    ctx.lineWidth = 2;
    for (let j = 0; j < 120; j++) {
      const x = r() * w,
        y = r() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 21);
      ctx.stroke();
    }
  }
  if (i === 7) {
    for (let j = 0; j < 5; j++)
      cloud(-w * 0.2, h * (0.4 + j * 0.13), w * 1.6, h * 0.08, "#ebffff77");
  }
}
