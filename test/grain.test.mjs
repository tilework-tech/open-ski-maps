import test from "node:test";
import assert from "node:assert/strict";
import { GRAIN, grain } from "../engine/grain.js";

const made = grain(),
  at = (layer, x, y, channel) =>
    made[((layer * GRAIN + (y % GRAIN)) * GRAIN + (x % GRAIN)) * 4 + channel];
const names = ["snow", "rock"];

test("small shapes repeat without a seam", () => {
  for (const [layer, name] of names.entries())
    for (const channel of [0, 1, 2, 3]) {
      // The mean step from each column to the next, and the same for rows.
      const steps = (along) =>
        Array.from({ length: GRAIN }, (_, a) => {
          let sum = 0;
          for (let b = 0; b < GRAIN; b++)
            sum += along
              ? Math.abs(
                  at(layer, a + 1, b, channel) - at(layer, a, b, channel),
                )
              : Math.abs(
                  at(layer, b, a + 1, channel) - at(layer, b, a, channel),
                );
          return sum / GRAIN;
        });
      for (const along of [true, false]) {
        const all = steps(along),
          seam = all.at(-1),
          most = Math.max(...all.slice(0, -1));
        assert.ok(
          seam <= most * 1.5,
          `${name} ${channel}: ${seam} at the edge, at most ${most} inside`,
        );
      }
    }
});

test("from far away small shapes leave the ground as it is", () => {
  for (const [layer, name] of names.entries())
    for (const channel of [0, 1, 2, 3]) {
      let sum = 0;
      for (let y = 0; y < GRAIN; y++)
        for (let x = 0; x < GRAIN; x++) sum += at(layer, x, y, channel);
      const mean = sum / GRAIN ** 2;
      // What the ground has before the texture arrives.
      assert.ok(Math.abs(mean - 128) < 2, `${name} ${channel}: ${mean}`);
    }
});
