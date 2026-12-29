import * as T from "three";
import { contains } from "./geometry.js";

// Signed metres across the piste. A moving window keeps the cost independent
// of resort size. Its grid is locked to the ground, including after a pan.
const side = 512,
  step = 2,
  half = (side * step) / 2;
export function groomingField(
  runs,
  exclusions,
  cx,
  cz,
  data = new Uint8Array(side * side * 2),
) {
  data.fill(0);
  const left = cx - half,
    top = cz - half;
  function raster(path, width, erase, area) {
    const index = (x, z) => 2 * (z * side + x);
    for (let k = 1; k < path.length; k++) {
      const [a, b] = path[k - 1],
        [u, v] = path[k],
        dx = u - a,
        dz = v - b,
        len = Math.hypot(dx, dz);
      if (!len) continue;
      const x0 = Math.max(0, Math.ceil((Math.min(a, u) - width - left) / step)),
        x1 = Math.min(side - 1, (Math.max(a, u) + width - left) / step),
        z0 = Math.max(0, Math.ceil((Math.min(b, v) - width - top) / step)),
        z1 = Math.min(side - 1, (Math.max(b, v) + width - top) / step);
      for (let j = z0; j <= z1; j++)
        for (let i = x0; i <= x1; i++) {
          const x = left + i * step - a,
            z = top + j * step - b,
            along = (x * dx + z * dz) / len,
            d = (x * dz - z * dx) / len;
          const beyond = Math.max(0, -along, along - len);
          if ((!erase && beyond > 0) || d * d + beyond * beyond > width * width)
            continue;
          const at = index(i, j);
          if (erase) data[at + 1] = 0;
          else if (
            !data[at + 1] ||
            Math.abs(d) * 15 < Math.abs(data[at] - 128)
          ) {
            data[at] = 128 + Math.round(d * 15);
            data[at + 1] = 255;
          }
        }
    }
    if (area) {
      const xs = path.map((p) => p[0]),
        zs = path.map((p) => p[1]);
      const maxX = Math.max(...xs),
        maxZ = Math.max(...zs);
      for (
        let j = Math.max(0, Math.ceil((Math.min(...zs) - top) / step));
        j < side && top + j * step <= maxZ;
        j++
      )
        for (
          let i = Math.max(0, Math.ceil((Math.min(...xs) - left) / step));
          i < side && left + i * step <= maxX;
          i++
        )
          if (contains([left + i * step, top + j * step], path))
            data[index(i, j) + 1] = 0;
    }
  }
  for (const { path } of runs) raster(path, 8, false, false);
  for (const { path, area, glade, width_m } of exclusions)
    raster(path, glade && !area ? (width_m ?? 68) / 2 : 8, true, area);
  return (x, z) => {
    const i = Math.round((x - left) / step),
      j = Math.round((z - top) / step),
      k = 2 * (j * side + i);
    return i >= 0 && i < side && j >= 0 && j < side && data[k + 1]
      ? (data[k] - 128) / 15
      : null;
  };
}

export function corduroy(pack) {
  const ribs = { value: null },
    center = new T.Vector2();
  let day,
    report,
    runs = [],
    excluded = [],
    ready = false;
  const enabled = { value: false };
  return {
    uniforms: {
      ribs,
      ribCenter: { value: center },
      ribbed: enabled,
    },
    update(previous) {
      const list = pack.ops.groomingList(previous);
      if (day === previous && report === list) return runs;
      day = previous;
      report = list;
      runs = [];
      excluded = [...pack.offmap];
      for (const t of pack.trails) {
        const path = pack.ops.groomedPath(t, previous);
        if (path) runs.push({ path });
        else excluded.push(t);
      }
      ready = false;
      return runs;
    },
    focus({ x, y, z }) {
      enabled.value = runs.length > 0 && y < pack.height(x, z) + 1100;
      if (
        !enabled.value ||
        (ready &&
          Math.max(Math.abs(center.x - x), Math.abs(center.y - z)) < 160)
      )
        return;
      center.set(Math.round(x / step) * step, Math.round(z / step) * step);
      // Overview maps never sample corduroy. Allocate both the field and its
      // GPU texture on the first close view of a groomed mountain.
      if (!ribs.value) {
        const bytes = new Uint8Array(side * side * 2);
        ribs.value = new T.DataTexture(bytes, side, side, T.RGFormat);
        ribs.value.magFilter = ribs.value.minFilter = T.LinearFilter;
      }
      const texture = ribs.value;
      groomingField(runs, excluded, center.x, center.y, texture.image.data);
      texture.needsUpdate = ready = true;
    },
    dispose() {
      ribs.value?.dispose();
    },
  };
}
export const ribsGLSL = `
 if(ribbed && dist<340.){
   vec2 field=texture2D(ribs,(loc.xz-ribCenter+1.)/${side * step}.+.5).rg;
   float across=(field.x*255.-128.)/15.;
   float footprint=fwidth(across);
   float edge=smoothstep(.995,1.,field.y)*(1.-smoothstep(4.7,7.3,abs(across)));
   // Roll off before the pixel footprint reaches half a period.
   float fineRib=cos(across*17.45)*(1.-smoothstep(.06,.165,footprint));
   float broadRib=cos(across*6.98)*(1.-smoothstep(.16,.42,footprint));
   tone+=edge*(1.-smoothstep(230.,335.,dist))*(.050*fineRib+.029*broadRib)*(night?.52:1.);
 }
`;
