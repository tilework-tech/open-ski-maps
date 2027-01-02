// Places in town load when somebody asks for them, and come from outside, so
// nothing in them is trusted. Every card about a place leads to Google Maps.
import test from "node:test";
import assert from "node:assert/strict";
import { googleMaps } from "../engine/directions.js";
import { createPack } from "../engine/pack.js";
import { giveWay, villageLayer } from "../engine/village.js";
import { resort } from "./fixtures/resort.mjs";

const pack = createPack(resort());
const at = (x, z) => {
  const [lat, lon] = pack.locate(x, z);
  return { lat, lon };
};
const cafe = {
  id: "n1",
  name: "First Cup",
  category: "dining",
  kind: "Cafe",
  ...at(300, 400),
};
/** The layer with a host that gives these answers, in turn. */
function layer(...answers) {
  const seen = { asked: 0, changes: 0 };
  const village = villageLayer({
    pack,
    load: async () => {
      const answer = answers[Math.min(seen.asked++, answers.length - 1)];
      if (answer instanceof Error) throw answer;
      return answer;
    },
    changed: () => seen.changes++,
  });
  return { village, seen };
}
const names = (village) => village.places.map((p) => p.name);

test("nothing is asked of the host before somebody wants the village, and then only once", async () => {
  const { village, seen } = layer({ places: [cafe] });
  assert.equal(seen.asked, 0);
  assert.deepEqual(village.places, []);
  await Promise.all([village.ask(), village.ask()]);
  await village.ask();
  assert.equal(seen.asked, 1);
  assert.deepEqual(names(village), ["First Cup"]);
  assert.ok(seen.changes > 0, "the map hears of it");
});

test("a place stands where it is on the map", async () => {
  const { village } = layer({ places: [cafe] });
  await village.ask();
  const [{ x, z }] = village.places;
  assert.ok(Math.hypot(x - 300, z - 400) < 2, `${x}, ${z}`);
});

test("a host without the service is no failure, and one out of reach can be asked again", async () => {
  const without = layer(null).village;
  await without.ask();
  assert.match(without.message, /not available/i);
  const { village } = layer(new Error("504"), { places: [cafe] });
  await village.ask();
  assert.equal(village.ready, false);
  assert.match(village.message, /again/i);
  await village.ask();
  assert.equal(village.ready, true);
  assert.deepEqual(names(village), ["First Cup"]);
});

test("a village without places says so", async () => {
  const { village } = layer({ places: [] });
  await village.ask();
  assert.equal(village.ready, true);
  assert.match(village.message, /no places/i);
});

test("the message credits OpenStreetMap, whose data this is", async () => {
  const { village } = layer({ places: [cafe] });
  await village.ask();
  assert.match(village.message, /OpenStreetMap/);
});

test("broken places, places off the map and links that run code are left out", async () => {
  const { village } = layer({
    places: [
      { ...cafe, url: "javascript:alert(1)" },
      { ...cafe, id: "n2", lat: "high" },
      { ...cafe, id: "n3", category: "constructor" },
      { ...cafe, id: "n4", name: { html: 1 } },
      { ...cafe, id: "n5", ...at(pack.radius + 500, 0) },
      null,
    ],
  });
  await village.ask();
  assert.deepEqual(names(village), ["First Cup"]);
  assert.equal(village.places[0].url, undefined);
});

test("an answer that is no village counts as out of reach", async () => {
  for (const answer of ["<html>", { places: "many" }, { unavailable: true }]) {
    const { village } = layer(answer);
    await village.ask();
    assert.equal(village.ready, false);
    assert.deepEqual(village.places, []);
  }
});

test("places are found by what they are, and not only by their name", async () => {
  const { village } = layer({
    places: [
      { ...cafe, id: "1", name: "A", category: "parking", kind: "Parking" },
      { ...cafe, id: "2", name: "B", category: "transit", kind: "Bus stop" },
      { ...cafe, id: "3", name: "C", category: "ski", kind: "Sports shop" },
      { ...cafe, id: "4", name: "D", category: "dining", kind: "Pub" },
      { ...cafe, id: "5", name: "E", category: "essentials", kind: "Clinic" },
    ],
  });
  await village.ask();
  const find = (query) =>
    village.places
      .filter((p) => p.aliases.some((a) => a.toLowerCase().includes(query)))
      .map((p) => p.name)
      .join("");
  for (const [query, found] of [
    ["parking", "A"],
    ["shuttle", "B"],
    ["bus", "B"],
    ["rental", "C"],
    ["restaurant", "D"],
    ["clinic", "E"],
  ])
    assert.equal(find(query), found, query);
});

/** A box on the screen that stands on (x, y). */
const box = (x, y = 100, change) => ({
  x,
  y,
  wide: 30,
  tall: 50,
  shown: false,
  ...change,
});

test("where places would cover each other, the more useful one stays", () => {
  const row = [box(100), box(110), box(200), box(195), box(100, 400)];
  assert.deepEqual(giveWay(row), [true, false, true, false, true]);
});

test("places keep clear of what stands on the map anyway", () => {
  assert.deepEqual(giveWay([box(100), box(300)], [box(105)]), [false, true]);
});

test("a place that shows does not blink when the view moves a little", () => {
  // Two that just touch: the second would not appear now, but it may stay.
  const near = 31;
  assert.deepEqual(giveWay([box(100), box(100 + near)]), [true, false]);
  assert.deepEqual(giveWay([box(100), box(100 + near, 100, { shown: true })]), [
    true,
    true,
  ]);
});

test("a link to Google Maps names the place by its coordinates and needs no key", () => {
  const url = new URL(googleMaps([45.5, -110.25]));
  assert.equal(
    url.origin + url.pathname,
    "https://www.google.com/maps/search/",
  );
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    api: "1",
    query: "45.5,-110.25",
  });
});
