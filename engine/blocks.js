// Block compression for the ground mask, at one byte per texel. Computers read
// BC7 and phones read EAC. Both store 4 by 4 texels in 16 bytes.
import { bc7 } from "./bc7.js";
import { eac } from "./eac.js";
import { WIDE, five, texels } from "./texels.js";

const encoders = { bc7, eac };

/**
 * Compress pixels into `out`. Each is an integer with forest in its lowest
 * byte, then lit roads, then water, from 0 to 31. Both sides hold whole blocks.
 */
export function compressor(kind) {
  const encode = encoders[kind],
    known = new Map();
  return (pixels, width, height, out, at = 0) => {
    // Blocks go in as whole words, which takes a quarter of the steps.
    const words = new Uint32Array(out.buffer, out.byteOffset, out.length >> 2);
    let last = -1,
      seen;
    for (let top = 0; top < height; top += 4)
      for (let left = 0; left < width; left += 4, at += 16) {
        // Natural forest has only three densities, so most of its uneven edges
        // come back many times. Two bits per texel name such a block.
        let key = 0,
          common = true;
        for (let y = 0, i = 0; common && y < 4; y++) {
          const row = (top + y) * width + left;
          for (let x = 0; x < 4; x++, i += 2) {
            const v = pixels[row + x];
            if (v === 31) key |= 1 << i;
            else if (v === 21) key |= 2 << i;
            else if (v) common = false;
          }
        }
        if (common) {
          if (key !== last) seen = known.get((last = key));
          if (seen) {
            const to = at >> 2;
            words[to] = seen[0];
            words[to + 1] = seen[1];
            words[to + 2] = seen[2];
            words[to + 3] = seen[3];
            continue;
          }
        }
        let wet = false;
        for (let i = 0; i < 16; i++) {
          const v = pixels[(top + (i >> 2)) * width + left + (i & 3)];
          five[i] = v & 31;
          five[i + 16] = (v >> 8) & 31;
          five[i + 32] = v >> 16;
          if (five[i + 32]) wet = true;
        }
        // Two kinds of line do not fit one block. Where a road meets water, the
        // shader takes the road from the half size.
        if (wet) five.fill(0, 16, 32);
        for (let i = 0; i < 48; i++) texels[i] = WIDE[five[i]];
        encode(out, at);
        if (common)
          known.set(key, (seen = words.slice(at >> 2, (at >> 2) + 4)));
      }
  };
}
