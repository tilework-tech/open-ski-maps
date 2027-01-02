// The ground mask as texture data: forest, lit roads, water and night runs.
import { compressor } from "./blocks.js";
import { paintCover, paintLit } from "./cover.js";

// The mask holds flat levels, so five bits per channel lose nothing visible.
// Pixels keep their channels in separate bytes, as 0 to 31.
const five = Uint8Array.from({ length: 256 }, (_, v) =>
  Math.round((v * 31) / 255),
);
/** The mean of one channel, with halves rounded to even like a GPU does. */
function mean(a, b, c, d, shift) {
  const sum =
      ((a >>> shift) & 31) +
      ((b >>> shift) & 31) +
      ((c >>> shift) & 31) +
      ((d >>> shift) & 31),
    down = sum >> 2;
  return (down + ((sum & 3) + (down & 1) > 2 ? 1 : 0)) << shift;
}
/** Average each group of four pixels. Both sides are even. */
function halve(pixels, width, height) {
  const w = width / 2,
    h = height / 2,
    out = new Uint32Array(w * h);
  for (let y = 0, at = 0; y < h; y++)
    for (let x = 0; x < w; x++, at++) {
      const i = y * 2 * width + x * 2,
        a = pixels[i],
        b = pixels[i + 1],
        c = pixels[i + width],
        d = pixels[i + width + 1];
      out[at] =
        a === b && a === c && a === d
          ? a
          : mean(a, b, c, d, 0) | mean(a, b, c, d, 8) | mean(a, b, c, d, 16);
    }
  return out;
}
const pack5551 = (pixels, out, from = 0) => {
  for (let i = 0; i < pixels.length; i++) {
    const v = pixels[i];
    out[from + i] =
      ((v & 31) << 11) | ((v & 0x1f00) >> 2) | ((v >>> 16) << 1) | 1;
  }
};
/**
 * Paint the cover of a pack. `kind` names the block format for the texture, or
 * "plain" for five bits per channel.
 *
 * Only the full size is compressed, because three quarters of the memory is
 * there and its flat levels fit blocks well. Averages in the smaller sizes do
 * not, so `half` keeps those as they are.
 *
 * Also returns the forest density that the cover was made of.
 */
export function coverTexture(pack, kind, createCanvas, sendDensity) {
  const canvas = createCanvas();
  paintCover(pack, canvas);
  const size = canvas.width,
    pen = canvas.getContext("2d"),
    density = new Uint8Array(size * size);
  // Block formats need whole blocks.
  if (size % 4) kind = "plain";
  const compress = kind === "plain" ? null : compressor(kind),
    data = new (compress ? Uint8Array : Uint16Array)(size * size),
    half = compress ? new Uint16Array((size / 2) ** 2) : null;
  // One full readback would hold 38 MB, so read strips.
  const strip = 256;
  // With two workers, let planting overlap block compression. A second
  // striped read costs less than keeping a full RGBA copy of the canvas.
  if (sendDensity) {
    for (let top = 0; top < size; top += strip) {
      const rows = Math.min(strip, size - top),
        { data } = pen.getImageData(0, top, size, rows),
        pixels = new Uint32Array(data.buffer, data.byteOffset, size * rows),
        from = top * size;
      // Red is in the lowest byte.
      for (let i = 0; i < pixels.length; i++) density[from + i] = pixels[i];
    }
    sendDensity(density);
  }
  for (let top = 0; top < size; top += strip) {
    const rows = Math.min(strip, size - top),
      image = pen.getImageData(0, top, size, rows).data,
      pixels = new Uint32Array(image.buffer, image.byteOffset, size * rows),
      from = top * size;
    if (!sendDensity)
      for (let i = 0; i < pixels.length; i++) density[from + i] = pixels[i];
    // Most texels look like the one before them.
    for (let i = 0, last = 0, levels = 0; i < pixels.length; i++) {
      const v = pixels[i];
      if (v !== last) {
        last = v;
        levels =
          five[v & 255] |
          (five[(v >>> 8) & 255] << 8) |
          (five[(v >>> 16) & 255] << 16);
      }
      pixels[i] = levels;
    }
    if (compress) {
      compress(pixels, size, rows, data, from);
      pack5551(halve(pixels, size, rows), half, from / 4);
    } else pack5551(pixels, data, from);
  }
  canvas.width = canvas.height = 0;
  return { density, cover: { kind, size, data, half } };
}
/**
 * Runs lit for night skiing and open that day, one byte per texel, for every
 * size that the GPU may read. Null when no run has lights.
 */
export function litTexture(pack, createCanvas, previous) {
  const lit = pack.trails.filter((t) => t.lit);
  if (!lit.length) return null;
  // Painting and reading it back takes a phone a while, and after hours all is dark.
  if (!lit.some((t) => pack.ops.running(t, previous)))
    return [{ data: new Uint8Array(1), width: 1, height: 1 }];
  const canvas = createCanvas(),
    levels = [];
  for (let size = 2048; size; size >>= 1) {
    paintLit(pack, canvas, previous, size);
    const pen = canvas.getContext("2d"),
      pixels = new Uint8Array(size * size);
    for (let top = 0; top < size; top += 256) {
      const rows = Math.min(256, size - top),
        { data } = pen.getImageData(0, top, size, rows);
      for (let i = 0; i < size * rows; i++)
        pixels[top * size + i] = data[i * 4];
    }
    levels.push({ data: pixels, width: size, height: size });
  }
  canvas.width = canvas.height = 0;
  return levels;
}
