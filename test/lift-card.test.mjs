import assert from "node:assert/strict";
import { test } from "node:test";
import { liftType, running } from "../engine/lift-card.js";

test("a lift card gives the size of one chair or cabin, never a count of people", () => {
  for (const [lift, text] of [
    [{ archetype: "six", seats: 6 }, "6-person chairlift"],
    [{ archetype: "single", seats: 1 }, "1-person chairlift"],
    [{ archetype: "bubble-8", seats: 8 }, "8-person bubble chair"],
    [{ archetype: "gondola", seats: 8 }, "8-person gondola"],
    [
      { archetype: "gondola", seats: 8, openAir: true },
      "8-person open-air gondola",
    ],
    [{ archetype: "tram", seats: 100 }, "100-person aerial tram"],
    // The cabins of a chondola hold another number, which the map does not know.
    [{ archetype: "chondola", seats: 6 }, "Chondola · 6-person chairs"],
  ])
    assert.equal(liftType(lift), text);
});

test("surface lifts have no seats to count", () => {
  for (const [lift, text] of [
    [{ archetype: "carpet", seats: 1 }, "Magic carpet"],
    [{ archetype: "surface", surface: "rope", seats: 1 }, "Rope tow"],
    [{ archetype: "surface", surface: "platter", seats: 1 }, "Platter"],
    [{ archetype: "surface", surface: "j-bar", seats: 1 }, "J-bar"],
    [{ archetype: "surface", surface: "t-bar", seats: 2 }, "T-bar"],
    [{ archetype: "surface", seats: 1 }, "Platter"],
  ])
    assert.equal(liftType(lift), text);
});

test("a guessed seat count stays off the card", () => {
  for (const [archetype, text] of [
    ["double", "Chairlift"],
    ["bubble-4", "Bubble chair"],
    ["gondola", "Gondola"],
    ["tram", "Aerial tram"],
    ["chondola", "Chondola"],
  ])
    assert.equal(
      liftType({ archetype, seats: 2, seatsEstimated: true }),
      text,
      archetype,
    );
});

test("an open lift gives its wait and closing time only when they are known", () => {
  for (const [wait, closes, text] of [
    [null, null, "Open"],
    [null, "16:00", "Open · Closes 4:00 PM"],
    [6, "16:00", "Open · 6 min wait · Closes 4:00 PM"],
    [6, null, "Open · 6 min wait"],
    [0, "15:45", "Open · No wait · Closes 3:45 PM"],
    [null, "09:30", "Open · Closes 9:30 AM"],
    [null, "12:00", "Open · Closes 12:00 PM"],
    [null, "00:00", "Open · Closes 12:00 AM"],
    [null, "01:30", "Open · Closes 1:30 AM"],
  ])
    assert.equal(running({ wait, closes }), text);
});
