import * as T from "three";

// The plain shape of a tree, 1 unit high: a tapered trunk and skirts of flat
// sides that meet at a tip. A tree that is farther away loses the last skirt
// first and then the upper one. Each skirt also has the shape that it takes
// before that, in `far`: the one that goes shrinks into the one that stays, and
// the lower one grows to the top of the tree.
export const TIERS = [
  { base: 0.625, radius: 0.156, tip: 1.02, sides: 5, far: { radius: 0.07 } },
  { base: 0, radius: 0.044, tip: 0.76, sides: 3, far: {} },
  {
    base: 0.21,
    radius: 0.298,
    tip: 0.76,
    sides: 4,
    far: { radius: 0.302, tip: 1.02 },
  },
  { base: 0.466, radius: 0.231, tip: 1.02, sides: 3, far: { radius: 0.13 } },
];
export const TRUNK = TIERS.find(({ base }) => !base);
/** The crown of a birch starts higher and is narrower. The shader does this. */
export const BIRCH = { raise: 0.19, vary: 0.116, width: 0.76 };

/** The lower corners of one side of a skirt, its tip and its normal. */
export function side({ base, radius, tip, sides }, i) {
  const rim = (k) => {
    k %= sides;
    const angle = (k * 2 * Math.PI) / sides + base * 7.4;
    return new T.Vector3(
      radius * Math.cos(angle),
      base ? base + 0.029 * Math.sin(k * 5) : 0,
      radius * Math.sin(angle),
    );
  };
  const [a, b, top] = [rim(i), rim(i + 1), new T.Vector3(0, tip, 0)];
  return {
    a,
    b,
    top,
    normal: top.clone().sub(a).cross(b.clone().sub(a)).normalize(),
  };
}

/** How far the sides of a tree are from its axis at some height, at least. */
export function depth(y, birch) {
  return Math.max(
    0,
    ...TIERS.map(({ base, radius, tip, sides }) => {
      if (base) {
        base += 0.029;
        if (birch) {
          base += BIRCH.raise + BIRCH.vary;
          radius *= BIRCH.width;
        }
      }
      return y < base || y > tip
        ? 0
        : radius * Math.cos(Math.PI / sides) * (1 - (y - base) / (tip - base));
    }),
  );
}
