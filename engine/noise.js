// Noise for the water, worked out once. A shader that makes its own needs many
// steps for every pixel, and phones run out of registers.
import { random } from "./random.js";

/** Texels on each side. The noise repeats after as many steps. */
export const NOISE = 512;

/** A random number for each texel. */
export function noisePixels() {
  const r = random(64);
  return new Uint8Array(NOISE * NOISE).map(() => 256 * r());
}

export const noiseGLSL = `
 uniform sampler2D noiseMap;
 float hash(vec2 q){vec3 p=fract(vec3(q.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 // Smooth noise from -.5 to .5 with a step of 1. The GPU blends its four corners.
 float bumps(vec2 q){
  vec2 i=floor(q),f=q-i;
  f*=f*(3.-2.*f);
  return textureLod(noiseMap,(i+f+.5)/${NOISE}.,0.).r-.5;
 } // The same for large shapes, where a straight blend between the corners will do.
 float soft(vec2 q){return textureLod(noiseMap,q/${NOISE}.,0.).r-.5;}

`;
