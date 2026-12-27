import { decodeGrid } from "./grid";
import { unzlibSync } from "fflate";
// One active terrain at a time. Live bindings let all render passes share the same grids.
export let h,
  far,
  flags,
  slope,
  osm,
  labels,
  aid,
  mountain,
  scene,
  curated,
  cover,
  lighting;
export function activate(pack) {
  ({ mountain, osm, scene = {}, notes: curated = [] } = pack);
  osm = {
    ...osm,
    lifts: osm.lifts.map((l) => ({ ...l, ...scene.liftStyles?.[l.name] })),
  };
  const raw = pack.field;
  const bytes = (s) => Uint8Array.fromBase64
    ? Uint8Array.fromBase64(s)
    : Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const elevationGrid = (s, size) => raw.predicted
    ? decodeGrid(bytes(s), {size, type: "uint16"})
    : new Uint16Array(unzlibSync(bytes(s)).buffer);
  h = elevationGrid(raw.h, 1201);
  far = elevationGrid(raw.far, 321);
  flags = unzlibSync(bytes(raw.flags));
  slope = unzlibSync(bytes(raw.slope));
  if (
    h.length !== 1201 ** 2 ||
    far.length !== 321 ** 2 ||
    flags.length !== h.length ||
    slope.length !== h.length
  )
    throw Error("Invalid terrain dimensions");
  cover = new Image();
  lighting = new Image();
  cover.src = pack.cover;
  lighting.src = pack.lighting;
  labels = (scene.labels ?? []).map((l) => ({ ...l, y: height(l.x, l.z) }));
  aid = scene.aid && { ...scene.aid, y: height(scene.aid.x, scene.aid.z) };
}
export function release() {
  h =
    far =
    flags =
    slope =
    osm =
    labels =
    aid =
    mountain =
    scene =
    curated =
    cover =
    lighting =
      undefined;
}
export const clamp = (a, l = 0, r = 1) => Math.max(l, Math.min(r, a));
export const cell = (x, z) =>
  Math.round(clamp(z / 10 + 600, 0, 1200)) * 1201 +
  Math.round(clamp(x / 10 + 600, 0, 1200));
export function elevation(x, z) {
  const i = clamp(x * 0.1 + 600, 0, 1199.999),
    j = clamp(z * 0.1 + 600, 0, 1199.999),
    k = Math.floor(j) * 1201 + Math.floor(i),
    a = i % 1,
    b = j % 1;
  return (
    ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) +
      (h[k + 1201] * (1 - a) + h[k + 1202] * a) * b) /
    4
  );
}
export const height = (x, z) => (elevation(x, z) - 650) * 1.55;
export function random(seed = 2345) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
