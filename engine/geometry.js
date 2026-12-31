/** Whether a point is inside a polygon. */
export function contains([x, z], polygon) {
  let odd = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i],
      [c, d] = polygon[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
}

/** A height or length in meters, as visitors read it. */
export const feet = (m) =>
  Math.round(m * 3.28084).toLocaleString("en-US") + " ft";
