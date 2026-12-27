// Texture block decoders written from the BC7 and ETC2 specifications, so the
// encoder in the engine is checked against something other than itself.

const MIX = {
  2: [0, 21, 43, 64],
  3: [0, 9, 18, 27, 37, 46, 55, 64],
  4: [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64],
};
/** Modes 4 and 6 of BC7, the two that the engine writes. */
function bc7(b, at, put) {
  let all = 0n;
  for (let i = 15; i >= 0; i--) all = (all << 8n) | BigInt(b[at + i]);
  const take = (width) => {
    const v = Number(all & ((1n << BigInt(width)) - 1n));
    all >>= BigInt(width);
    return v;
  };
  const widen = (v, bits) => (v << (8 - bits)) | (v >> (2 * bits - 8)),
    indices = (bits) =>
      Array.from({ length: 16 }, (_, i) => take(i ? bits : bits - 1)),
    mix = ([a, c], w) => ((64 - w) * a + w * c + 32) >> 6;
  let mode = 0;
  while (!take(1)) mode++;
  if (mode === 6) {
    const ends = [0, 1, 2, 3].map(() => [take(7), take(7)]),
      low = [take(1), take(1)],
      steps = indices(4);
    steps.forEach((s, i) =>
      put(
        i % 4,
        i >> 2,
        ends.map((e) =>
          mix(
            e.map((v, k) => (v << 1) | low[k]),
            MIX[4][s],
          ),
        ),
      ),
    );
    return;
  }
  if (mode !== 4) throw new Error("Unexpected mode " + mode);
  if (take(2)) throw new Error("Unexpected rotation");
  const swapped = take(1),
    colors = [0, 1, 2].map(() => [widen(take(5), 5), widen(take(5), 5)]),
    alpha = [widen(take(6), 6), widen(take(6), 6)],
    two = indices(2),
    three = indices(3);
  for (let i = 0; i < 16; i++) {
    const [c, a] = swapped
      ? [MIX[3][three[i]], MIX[2][two[i]]]
      : [MIX[2][two[i]], MIX[3][three[i]]];
    put(i % 4, i >> 2, [...colors.map((e) => mix(e, c)), mix(alpha, a)]);
  }
}

const EAC = [
  [-3, -6, -9, -15, 2, 5, 8, 14],
  [-3, -7, -10, -13, 2, 6, 9, 12],
  [-2, -5, -8, -13, 1, 4, 7, 12],
  [-2, -4, -6, -13, 1, 3, 5, 12],
  [-3, -6, -8, -12, 2, 5, 7, 11],
  [-3, -7, -9, -11, 2, 6, 8, 10],
  [-4, -7, -8, -11, 3, 6, 7, 10],
  [-3, -5, -8, -11, 2, 4, 7, 10],
  [-2, -6, -8, -10, 1, 5, 7, 9],
  [-2, -5, -8, -10, 1, 4, 7, 9],
  [-2, -4, -8, -10, 1, 3, 7, 9],
  [-2, -5, -7, -10, 1, 4, 6, 9],
  [-3, -4, -7, -10, 2, 3, 6, 9],
  [-1, -2, -3, -10, 0, 1, 2, 9],
  [-4, -6, -8, -9, 3, 5, 7, 8],
  [-3, -5, -7, -9, 2, 4, 6, 8],
];
const ETC = [
  [2, 8],
  [5, 17],
  [9, 29],
  [13, 42],
  [18, 60],
  [24, 80],
  [33, 106],
  [47, 183],
];
const clip = (v) => Math.max(0, Math.min(255, v));
function etc2(b, at, put) {
  const base = b[at],
    scale = b[at + 1] >> 4,
    table = EAC[b[at + 1] & 15];
  if (!scale) throw new Error("An alpha multiplier of 0 is not allowed");
  let bits = 0n;
  for (let i = 2; i < 8; i++) bits = (bits << 8n) | BigInt(b[at + i]);
  const mode = b[at + 11];
  if (mode & 2) throw new Error("This decoder reads the individual mode only");
  const high = (b[at + 12] << 8) | b[at + 13],
    low = (b[at + 14] << 8) | b[at + 15];
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 4; y++) {
      const i = x * 4 + y,
        second = (mode & 1 ? y : x) > 1,
        modifiers = ETC[(mode >> (second ? 2 : 5)) & 7],
        size = modifiers[(low >> i) & 1] * ((high >> i) & 1 ? -1 : 1);
      put(x, y, [
        ...[8, 9, 10].map((k) =>
          clip(17 * (second ? b[at + k] & 15 : b[at + k] >> 4) + size),
        ),
        clip(base + scale * table[Number((bits >> BigInt(45 - 3 * i)) & 7n)]),
      ]);
    }
}

/** One compressed level as RGBA values. */
export function decodeBlocks(kind, { data, width, height }) {
  const out = new Float64Array(width * height * 4),
    across = Math.ceil(width / 4);
  if (data.length !== across * Math.ceil(height / 4) * 16)
    throw new Error("Wrong size for a level");
  for (let at = 0, n = 0; at < data.length; at += 16, n++) {
    const left = (n % across) * 4,
      top = Math.floor(n / across) * 4;
    ({ bc7, etc2 })[kind](data, at, (x, y, color) => {
      if (left + x < width && top + y < height)
        out.set(color, ((top + y) * width + left + x) * 4);
    });
  }
  return out;
}
