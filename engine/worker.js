// Prepares one part of a map away from the page. See prepare.js. An error here
// makes the page do the work itself.
import { grain } from "./grain.js";
import {
  buffersOf,
  prepare,
  prepareLines,
  prepareMask,
  prepareTerrain,
} from "./prepare.js";
import { shapeTile } from "./survey-tile.js";

const answer = (made) => self.postMessage(made, buffersOf(made));
// `link` leads to the other worker, which plants the forest that this one saw.
const parts = {
  mask({ raw, want, link }) {
    if (!self.OffscreenCanvas) throw new Error("No canvas in a worker");
    const { made } = prepareMask(
      raw,
      want,
      () => new OffscreenCanvas(1, 1),
      (density) => link.postMessage(density, [density.buffer]),
    );
    answer(made);
  },
  terrain({ raw, link }) {
    // The page can go on with the heights while this shapes the ground.
    const finish = prepareTerrain(raw, (early, water) =>
      self.postMessage({ early, water }),
    );
    link.onmessageerror = () => {
      throw new Error("The forest density got lost");
    };
    link.onmessage = ({ data }) => {
      const { grids, land } = finish(data);
      // The page has the grids already. Lay the lines out while it goes on
      // without them.
      answer({ grids: {}, land });
      let lines = null; // Then the page tries, and can say what is wrong.
      try {
        lines = prepareLines(raw, grids);
      } finally {
        answer({ lines });
      }
    };
  },
  grids: ({ raw }) => answer(prepare(raw)),
  grain: () => answer(grain()),
  /** One tile of streamed ground. A damaged one must not stop the next. */
  survey({ id, job, bytes }) {
    let made, error;
    try {
      made = shapeTile(job, bytes);
    } catch (e) {
      error = e.message;
    }
    self.postMessage({ id, made, error }, buffersOf(made));
  },
};
self.onmessage = ({ data }) => parts[data.part](data);
