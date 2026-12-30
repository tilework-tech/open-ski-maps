// Prepares one part of a map away from the page. See prepare.js. An error here
// makes the page do the work itself.
import { buffersOf, prepare, prepareMask, prepareTerrain } from "./prepare.js";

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
    const finish = prepareTerrain(raw);
    link.onmessageerror = () => {
      throw new Error("The forest density got lost");
    };
    link.onmessage = ({ data }) => answer(finish(data));
  },
  grids: ({ raw }) => answer(prepare(raw)),
};
self.onmessage = ({ data }) => parts[data.part](data);
