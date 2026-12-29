// The words and colors for computed backcountry navigation. The shader in
// terrain.js mixes the same colors into the ground and the trees.
import { TREES, ZONES } from "./pack.js";
import { routeStyles } from "./routes.js";

/** Layer, name in the Layers panel, and name in the bar. */
export const navigationParts = [
  ["zones", "Hike zones & cut-back line", "Hike zones"],
  ["corridors", "Computed ski lines", "Ski lines"],
  ["density", "Tree density", "Tree density"],
];
export const wayOut = {
  clear: "Glide",
  "hike-in": "Hike in first",
  "hike-out": "Hike out",
  "no-way-out": "Hike out",
};
/** Color from 0 to 1, and how strongly it covers the ground. */
export const zoneTints = {
  "hike-in": [1, 0.67, 0.22, 0.58],
  "hike-out": [0.96, 0.27, 0.3, 0.56],
  // The far side of what a glide reaches is only a backdrop.
  "no-way-out": [0.96, 0.27, 0.3, 0.42],
};
export const treeTints = {
  gladed: [0.62, 0.84, 0.54, 0.6],
  dense: [0.07, 0.27, 0.26, 0.5],
};
const css = ([r, g, b]) =>
  `rgb(${[r, g, b].map((v) => Math.round(v * 255)).join()})`;
const patch = (color) => `<i class="patch" style="--ink:${color}"></i>`;
const stroke = (style) =>
  `<i class="stroke" style="--ink:${routeStyles[style].color}"></i>`;

/**
 * The bar of the Backcountry view. A phone shows only its first row, and the
 * meaning of the colors once somebody asks for it.
 */
export const navigationBar = `
  <div class="strip">
    <div class="chips"></div>
    <button id="explain" aria-expanded="false" aria-controls="meaning">Key</button>
  </div>
  <div id="meaning">
  <p>
    <span data-for="zones">${patch(css(zoneTints["hike-in"]))}Hike in, glide out</span>
    <span data-for="zones">${patch(css(zoneTints["hike-out"]))}Hike out</span>
    <span data-for="zones">${stroke("cutback")}Cut-back line</span>
    <span data-for="zones">No tint inside the map: glide in and out</span>
    <span data-for="corridors">${stroke("corridor")}Computed terrain corridors (canopy + slope)</span>
    <span data-for="routes" class="mapped">${stroke("backcountry")}Mapped routes</span>
    <span data-for="density">${patch("#fffaf0")}Open</span>
    <span data-for="density">${patch(css(treeTints.gladed))}Gladed</span>
    <span data-for="density">${patch(css(treeTints.dense))}Dense</span>
  </p>
  <small>Estimated from terrain. Not patrolled, checked or marked. <i class="rated">These layers leave out avalanche danger.</i><i class="unrated">No avalanche forecast shown.</i></small>
  </div>`;

/** The tints of one cell, for the 2D relief: [r, g, b, strength]. */
export const tintsAt = ({ zones, trees }, k, state) => ({
  wood: state.shows("density") && treeTints[TREES[trees[k]]],
  zone: state.shows("zones") && zoneTints[ZONES[zones[k]] ?? "no-way-out"],
});
/** Zones and trees as 5-bit colors: hike in, hike out, tree class. */
export function navigationPixels({ zones, trees }) {
  const out = new Uint16Array(zones.length);
  for (let k = 0; k < out.length; k++)
    out[k] =
      ((zones[k] === 1 ? 31 : 0) << 11) |
      ((zones[k] === 2 ? 31 : zones[k] > 2 ? 15 : 0) << 6) |
      ((trees[k] * 15) << 1) |
      1;
  return out;
}
const vec = ([r, g, b]) => `vec3(${[r, g, b].map((v) => v.toFixed(2))})`,
  share = ([, , , a]) => a.toFixed(2);
/** Tree density, as part of the ground. Haze and fog come over it. */
export const densityGLSL = `
 if(densityOn>0.){
  vec3 way=texture2D(wayMap,uv0).rgb;
  float light=mix(.4,1.,sun)*(night?.42:1.);
  // Halfway between open and dense is gladed.
  float wood=way.b*31./30.,gladed=smoothstep(.2,.45,wood)*(1.-smoothstep(.6,.85,wood)),dense=smoothstep(.6,.85,wood);
  tone=mix(tone,${vec(treeTints.gladed)}*light,gladed*${share(treeTints.gladed)}*densityOn);
  tone=mix(tone,${vec(treeTints.dense)}*light,dense*${share(treeTints.dense)}*densityOn);
 }
`;
// Zones keep the light and shade beneath them, so the terrain still reads.
const shine = "(.2+dot(tone,vec3(.3,.55,.15))*1.05)";
/** Zones, on top of haze and fog, because ground without a way out must show. */
export const zonesGLSL = `
 if(zonesOn>0.){
  vec2 trap=texture2D(wayMap,uv0).rg;
  tone=mix(tone,${vec(zoneTints["hike-in"])}*${shine},smoothstep(.3,.7,trap.r)*${share(zoneTints["hike-in"])}*zonesOn);
  tone=mix(tone,${vec(zoneTints["hike-out"])}*${shine},min(trap.g,.5)*2.*mix(${share(zoneTints["no-way-out"])},${share(zoneTints["hike-out"])},smoothstep(.5,1.,trap.g))*zonesOn);
 }
`;
/** Nothing is known beyond the map, so it turns gray and does not look clear. */
export const beyondGLSL = `
 tone=mix(tone,vec3(.95,.92,1.)*dot(tone,vec3(.3,.55,.15)),.75*zonesOn);
`;
