// The colors of ground, forest and air for each kind of light, as linear
// amounts that may pass 1. They change only with the time and the weather, so
// the renderer computes them once and every pixel reads the result.
const looks = {
  // Golden hour, morning and midday, alpenglow, night.
  woodsDark: [
    [0.138, 0.177, 0.282],
    [0.045, 0.175, 0.249],
    [0.086, 0.073, 0.21],
    [0.06, 0.082, 0.204],
  ],
  woodsLight: [
    [0.463, 0.295, 0.338],
    [0.235, 0.459, 0.485],
    [0.58, 0.19, 0.42],
    [0.22, 0.36, 0.585],
  ],
  shade: [
    [0.55, 0.533, 0.745],
    [0.402, 0.611, 0.9],
    [0.36, 0.34, 0.67],
    [0.185, 0.247, 0.464],
  ],
  snow: [
    [1.29, 0.858, 0.52],
    [1.32, 1.2, 1.01],
    [1.28, 0.48, 0.53],
    [0.69, 0.85, 1.07],
  ],
  distant: [
    [0.48, 0.285, 0.4],
    [0.294, 0.49, 0.68],
    [0.334, 0.177, 0.407],
    [0.105, 0.15, 0.324],
  ],
  haze: [
    [1.13, 0.554, 0.373],
    [0.84, 0.94, 1.1],
    [1, 0.39, 0.45],
    [0.287, 0.405, 0.708],
  ],
  mid: [
    [0.625, 0.375, 0.492],
    [0.415, 0.614, 0.835],
    [0.53, 0.274, 0.56],
    [0.238, 0.295, 0.564],
  ],
};
// Daylight under a closed deck of clouds.
const gray = {
  woodsDark: [0.13, 0.205, 0.3],
  woodsLight: [0.35, 0.445, 0.56],
  shade: [0.5, 0.62, 0.77],
  snow: [0.96, 0.97, 1],
  distant: [0.349, 0.47, 0.612],
  haze: [0.83, 0.868, 0.94],
  mid: [0.6, 0.7, 0.81],
};
// Light from the whole sky, without the weather layer. Shade is pale and the
// forest light, so that every run shows, but slopes still turn from white to blue.
const soft = {
  woodsDark: [0.26, 0.4, 0.43],
  woodsLight: [0.4, 0.57, 0.56],
  shade: [0.69, 0.77, 0.9],
  snow: [1.02, 1, 0.98],
  distant: [0.45, 0.59, 0.72],
  haze: [0.84, 0.94, 1.1],
  mid: [0.56, 0.7, 0.84],
};
const rain = {
  distant: [0.22, 0.31, 0.427],
  haze: [0.37, 0.46, 0.56],
  mid: [0.26, 0.33, 0.41],
};
const morning = {
  haze: [1.26, 0.87, 0.71],
  mid: [1.34, 0.89, 0.91],
  distant: [1.2, 0.88, 0.97],
  shade: [1.02, 0.84, 0.95],
  snow: [1.03, 0.85, 0.75],
  woodsLight: [1.4, 0.98, 0.94],
};
export const COLORS = Object.keys(looks);

/** All colors by name. `style` counts through the four kinds of light. */
export function groundColors(style, { deck, wet, time, diffuse }) {
  if (diffuse) return soft;
  const night = style === 3,
    dull = style === 1 && deck > 0;
  return Object.fromEntries(
    COLORS.map((name) => {
      let color = dull ? gray[name] : looks[name][style];
      if (wet && !night) color = rain[name] ?? color;
      if (time === "Morning" && morning[name])
        color = color.map((v, i) => v * morning[name][i]);
      return [name, color];
    }),
  );
}
