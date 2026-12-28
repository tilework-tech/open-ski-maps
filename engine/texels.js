// The 4 by 4 texels that a block encoder works on, shared by both formats.
// Forest comes first, then lit roads, then water. The mask holds 32 levels, so
// `five` has each value from 0 to 31 and `texels` the same from 0 to 255.
export const five = new Uint8Array(48);
export const texels = new Uint8Array(48);
export const WIDE = Uint8Array.from({ length: 32 }, (_, v) =>
  Math.round((v * 255) / 31),
);
/** How much an error in each value shows. */
export const matters = new Float32Array(48);

// The shader turns forest on between 42% and 75%. Water tints snow little at
// first and most as it takes over.
export const forestMatters = Float32Array.from(WIDE, (v) =>
  v > 95 && v < 205 ? 12 : 1,
);
const overSnow = Float32Array.from(
  WIDE,
  (v) => (0.9 + 2.6 * (v / 255) ** 2) ** 2,
);
export function weigh() {
  for (let i = 0; i < 16; i++) {
    const water = five[32 + i];
    matters[i] = forestMatters[five[i]] * (1 - (0.7 * water) / 31);
    matters[16 + i] = 0.4;
    matters[32 + i] = texels[i] < 150 ? overSnow[water] : 3.6;
  }
}
/** Errors below this sum are not worth a better fit. */
export const GOOD = 150;
export const clip = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
