import * as T from "three";

// The plain shape of a tree: rings of flat sides that meet at a tip. A tree is
// 1 unit high. Farther away it loses its last tier first and then a fifth of its
// sides, so each tier also has the shape it takes before that part goes: the
// last tier shrinks into the one below, and five sides turn into four that are
// as wide on the screen.
export const SIDES = 5;
export const TIERS = [
  { base: 0.61, radius: 0.174, tip: 1, far: { radius: 0.12, sides: 5 } },
  { base: 0, radius: 0.31, tip: 0.72, far: { radius: 0.335, sides: 4 } },
  { base: 0.32, radius: 0.245, tip: 1, far: { radius: 0.265, sides: 4 } },
];

/** The two lower corners of one side, its tip and its normal. */
function side({ base, tip }, radius, sides, i) {
  const rim = (k) => {
    const angle = ((k % sides) * 2 * Math.PI) / sides;
    return new T.Vector3(
      radius * Math.cos(angle),
      base,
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
export const nearSide = (tier, i) => side(tier, tier.radius, SIDES, i);
/** The same side once it has lost its detail. A spare one closes up. */
export function farSide(tier, i) {
  const { radius, sides } = tier.far;
  return side(tier, radius, sides, i);
}

/** How far the sides of a tree are from its trunk at some height. */
export function depth(y, birch) {
  const shape = birch
    ? // The crown of a birch starts higher and is narrower.
      [
        [0, 0.0496, 0.72],
        [0.43, 0.186, 1],
      ]
    : TIERS.map(({ base, radius, tip }) => [base, radius, tip]);
  return (
    Math.cos(Math.PI / SIDES) *
    Math.max(
      0,
      ...shape.map(([base, radius, tip]) =>
        y < base ? 0 : radius * (1 - (y - base) / (tip - base)),
      ),
    )
  );
}
