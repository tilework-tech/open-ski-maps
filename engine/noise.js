// Noise and broken stone for the ground, worked out once. A shader that makes its
// own needs hundreds of steps for every pixel, and phones run out of registers.
import { random } from "./random.js";

/** Texels on each side. The noise repeats after as many steps. */
export const NOISE = 512;
/** Scattered points on each side of the broken stone, and texels between them. */
const POINTS = 32,
  APART = NOISE / POINTS;

/**
 * Pixels that repeat without a seam. Red and green are two random numbers for the
 * nearest of some scattered points, and blue is how far the border to the next one
 * is, in steps between points. Alpha is a random number for each texel.
 */
export function noisePixels() {
  const r = random(64),
    out = new Uint8Array(NOISE * NOISE * 4),
    points = Array.from({ length: POINTS * POINTS }, () => ({
      x: 0.1 + 0.8 * r(),
      y: 0.1 + 0.8 * r(),
      red: Math.floor(256 * r()),
      green: Math.floor(256 * r()),
    }));
  const wrap = (i) => (i + POINTS) % POINTS,
    xs = new Float64Array(9),
    ys = new Float64Array(9),
    around = Array(9);
  for (let j = 0; j < POINTS; j++)
    for (let i = 0; i < POINTS; i++) {
      for (let k = 0; k < 9; k++) {
        const a = (k % 3) - 1,
          b = Math.floor(k / 3) - 1,
          point = points[wrap(j + b) * POINTS + wrap(i + a)];
        around[k] = point;
        xs[k] = a + point.x;
        ys[k] = b + point.y;
      }
      for (let v = 0; v < APART; v++)
        for (let u = 0; u < APART; u++) {
          const x = (u + 0.5) / APART,
            y = (v + 0.5) / APART;
          let first = 8,
            second = 8,
            nearest = 0;
          for (let k = 0; k < 9; k++) {
            const d = (xs[k] - x) ** 2 + (ys[k] - y) ** 2;
            if (d < first) {
              second = first;
              first = d;
              nearest = k;
            } else if (d < second) second = d;
          }
          const at = ((j * APART + v) * NOISE + i * APART + u) * 4,
            { red, green } = around[nearest];
          out[at] = red;
          out[at + 1] = green;
          out[at + 2] = 255 * Math.min(1, Math.sqrt(second) - Math.sqrt(first));
          out[at + 3] = Math.floor(256 * r());
        }
    }
  return out;
}

export const noiseGLSL = `
 uniform sampler2D noiseMap;
 float hash(vec2 q){vec3 p=fract(vec3(q.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 // Smooth noise from -.5 to .5 with a step of 1. The GPU blends its four corners.
 float bumps(vec2 q){
  vec2 i=floor(q),f=q-i;
  f*=f*(3.-2.*f);
  return textureLod(noiseMap,(i+f+.5)/${NOISE}.,0.).a-.5;
 }
 // Broken stone: two random numbers for the nearest of some scattered points,
 // and how far the border to the next one is. \`pixel\` is the size of a pixel,
 // where the points are 1 apart.
 vec3 facet(vec2 q,float pixel){return textureLod(noiseMap,q/${POINTS}.,log2(pixel*${APART}.)).rgb;}
`;
