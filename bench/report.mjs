export function percentile(values, p) {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return 0;
  const at = ((s.length - 1) * p) / 100,
    low = Math.floor(at);
  return s[low] + (s[Math.min(low + 1, s.length - 1)] - s[low]) * (at - low);
}
const spread = (list) => ({
  mean: list.reduce((a, b) => a + b, 0) / Math.max(1, list.length),
  p50: percentile(list, 50),
  p95: percentile(list, 95),
  p99: percentile(list, 99),
});
export function summarize(frames) {
  const mean = (key) =>
    frames.reduce((s, f) => s + f[key], 0) / Math.max(1, frames.length);
  return {
    frames: frames.length,
    interval: spread(frames.map((f) => f.interval).filter((v) => v > 0)),
    js: spread(frames.map((f) => f.js)),
    draws: mean("draws"),
    triangles: mean("triangles"),
    uploaded: mean("uploaded"),
  };
}

const mb = (v) => (v / 1e6).toFixed(2) + " MB",
  ms = (v) => v.toFixed(1) + " ms",
  whole = (v) => Math.round(v).toLocaleString("en-US"),
  kb = (v) => (v / 1e3).toFixed(1) + " KB",
  share = (v) => Math.round(v * 100) + "%";
const names = {
  idle: "Idle, lifts moving",
  orbit: "360° orbit drag",
  glide: "Slow orbit, 1.5° per frame",
  lifts: "First lift close-ups",
  flight: "Fly-to (T, B, F, lodge)",
  toggle: "Lifts off and on",
  heavy: "Snow, all routes, orbit",
  heavyIdle: "Snow, all routes, idle",
  rain: "Rain, all routes, orbit",
};
export function rows(r) {
  const list = [["All", "Engine code, gzip", r.code, kb]];
  for (const [id, d] of Object.entries(r.devices)) {
    const add = (metric, value, format) =>
      list.push([id, metric, value, format]);
    if (d.load) {
      add("Load to interactive", d.load.interactive, ms);
      add("Startup after download", d.load.startup, ms);
      add("Script time during load", d.load.script, ms);
      add("Page blocked during load", d.load.blocked ?? 0, ms);
      add("Longest block during load", d.load.longest ?? 0, ms);
      add("Transfer", d.load.bytes, mb);
      add("JS heap and arrays", d.heap.total, mb);
      add("2D canvas memory", d.gpu.canvasBytes, mb);
      add("GPU textures", d.gpu.textureBytes, mb);
      // Runs from before the edges were smooth have none.
      add("GPU samples", d.gpu.sampleBytes ?? 0, mb);
      add("GPU buffers", d.gpu.bufferBytes, mb);
      add("Textures", d.gpu.textures, whole);
      add("Buffers", d.gpu.buffers, whole);
      add("Programs", d.gpu.programs, whole);
    }
    for (const [key, s] of Object.entries(d.scenarios ?? {})) {
      if (key === "recompiled") {
        add("Shaders compiled by a weather change", s, whole);
        continue;
      }
      const n = names[key] + " · ";
      add(n + "frame p50", s.interval.p50, ms);
      add(n + "frame p95", s.interval.p95, ms);
      add(n + "script mean", s.js.mean, ms);
      add(n + "script p95", s.js.p95, ms);
      add(n + "script worst", s.worst, ms);
      add(n + "layouts per frame", s.layouts, (v) => v.toFixed(1));
      add(n + "main thread busy", s.busy, share);
      add(n + "draw calls", s.draws, whole);
      add(n + "triangles", s.triangles, whole);
      add(n + "GPU upload per frame", s.uploaded, kb);
    }
    if (d.switch) {
      add("Empty page heap", d.switch.empty.heap.total, mb);
      d.switch.visits.forEach(({ slug, took, open, closed }, i) => {
        const n = `Visit ${i + 1}, ${slug} · `;
        add(n + "time to open", took, ms);
        add(n + "heap while open", open.heap.total, mb);
        add(n + "heap after close", closed.heap.total, mb);
        add(n + "canvases after close", closed.gpu.canvasBytes, mb);
        add(n + "listeners after close", closed.heap.listeners, whole);
        add(n + "DOM nodes after close", closed.heap.nodes, whole);
        add(n + "textures never deleted", closed.gpu.textures, whole);
        add(n + "buffers never deleted", closed.gpu.buffers, whole);
      });
    }
  }
  return list;
}
export function compare(before, after) {
  const a = rows(before);
  const lines = [`Renderer: ${before.renderer}`, ""];
  if (!after) {
    lines.push("| Device | Metric | Value |", "| --- | --- | ---: |");
    for (const [d, m, v, f] of a) lines.push(`| ${d} | ${m} | ${f(v)} |`);
    return lines.join("\n");
  }
  if (before.renderer !== after.renderer)
    lines.push("Warning: the runs used different renderers.", "");
  const b = new Map(rows(after).map((r) => [r[0] + r[1], r[2]]));
  lines.push(
    `| Device | Metric | ${before.label} | ${after.label} | Change |`,
    "| --- | --- | ---: | ---: | ---: |",
  );
  for (const [d, m, v, f] of a) {
    const w = b.get(d + m);
    if (w === undefined) continue;
    const change = v ? Math.round((w / v - 1) * 100) : 0;
    lines.push(
      `| ${d} | ${m} | ${f(v)} | ${f(w)} | ${change > 0 ? "+" : ""}${change}% |`,
    );
  }
  return lines.join("\n");
}
