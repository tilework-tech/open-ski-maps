// The hours of a typical ski day, for what nobody reports: how worn corduroy
// looks, and when lifts on a map without a report stand still.

/** When the lifts open and when the last skiers are down, in local hours. */
export const OPENS = 8.5,
  SHUTS = 16,
  CLOSES = 17,
  /** The same where runs are lit at night. */
  LATE = 21;

/** Whether people ski somewhere at night, by its mountain.json and its trails. */
export const isLit = ({ nightSkiing }, trails) =>
  nightSkiing?.available === true || trails.some((t) => t.lit);
