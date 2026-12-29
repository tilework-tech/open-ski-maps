/** The whole Web Mercator world is this wide and high. At a scale of 2 ** z one unit is a pixel of zoom z. */
export const WORLD = 256
export const project = ([lon, lat]: number[]) => ({
  x: ((lon + 180) / 360) * WORLD,
  y: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * WORLD,
})
/** Meters across one unit of the world at this height on the map. The ground shrinks toward the poles. */
export const meters = (y: number) => 40075017 / WORLD / Math.cosh(Math.PI * (1 - (2 * y) / WORLD))
