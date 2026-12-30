// Where a visitor stands on the map, from what their device says.
import test from "node:test";
import assert from "node:assert/strict";
import { standing, tracker } from "../engine/location.js";
import { load } from "./packs.mjs";

const killington = load("killington");
/** The nearest named place, which comes from the map and not from this code. */
const peak = killington.places.find((p) => p.kind === "peak");
const fix = (latitude, longitude, more = {}) => ({
  coords: { latitude, longitude, accuracy: 12, heading: null, ...more },
});

test("a place on the mountain lands where the map has it", () => {
  const [lat, lon] = killington.locate(peak.x, peak.z),
    here = standing(killington, { latitude: lat, longitude: lon });
  assert.equal(here.inside, true);
  assert.ok(Math.hypot(here.x - peak.x, here.z - peak.z) < 1);
  // North is up the map, which is toward smaller z.
  const north = standing(killington, { latitude: lat + 0.001, longitude: lon });
  assert.ok(Math.abs(here.z - north.z - 111) < 1);
  assert.ok(Math.abs(north.x - here.x) < 0.1);
  const east = standing(killington, { latitude: lat, longitude: lon + 0.001 });
  assert.ok(Math.abs(east.x - here.x - 80.7) < 1);
});
test("anyone beyond the edge is off the map, with the distance to the mountain", () => {
  const { origin, metersPerDegree } = killington.mountain.projection,
    edge = killington.radius / metersPerDegree[0];
  const at = (latitude, longitude) =>
    standing(killington, { latitude, longitude });
  assert.equal(at(origin[0] + edge * 0.99, origin[1]).inside, true);
  assert.equal(at(origin[0] + edge * 1.01, origin[1]).inside, false);
  // Boston is about 125 miles from Killington, and Sydney is on the other side.
  const boston = at(42.3601, -71.0589);
  assert.equal(boston.inside, false);
  assert.ok(Math.abs(boston.miles - 124) < 3, boston.miles);
  const sydney = at(-33.87, 151.21);
  assert.equal(sydney.inside, false);
  assert.ok(sydney.miles > 9500 && sydney.miles < 11000, sydney.miles);
});

/** A device that says what the test tells it to. */
function device() {
  const watches = new Map();
  let id = 0;
  return {
    watches,
    watchPosition(found, failed) {
      watches.set(++id, { found, failed });
      return id;
    },
    clearWatch: (id) => watches.delete(id),
    say(position) {
      for (const { found } of [...watches.values()]) found(position);
    },
    fail(code) {
      for (const { failed } of [...watches.values()]) failed({ code });
    },
  };
}
const [LAT, LON] = killington.locate(peak.x, peak.z);
function track() {
  const phone = device(),
    seen = [];
  const me = tracker({
    pack: killington,
    geolocation: phone,
    onChange: (state) => seen.push(state),
  });
  return { phone, me, last: () => seen.at(-1) };
}

test("one tap follows a visitor, and the next one stops", () => {
  const { phone, me, last } = track();
  assert.equal(phone.watches.size, 0, "nothing asks before a tap");
  me.toggle();
  assert.equal(phone.watches.size, 1);
  assert.equal(last().on, true);
  assert.equal(last().at, null);
  phone.say(fix(LAT, LON, { heading: 90, accuracy: 25 }));
  const { at, arrived } = last();
  assert.ok(Math.hypot(at.x - peak.x, at.z - peak.z) < 1);
  assert.deepEqual([at.accuracy, at.heading, arrived], [25, 90, true]);
  // The camera goes there once and then belongs to the visitor again.
  phone.say(fix(LAT + 0.001, LON, { heading: NaN }));
  assert.deepEqual([last().arrived, last().at.heading], [false, null]);
  me.toggle();
  assert.equal(phone.watches.size, 0);
  assert.deepEqual([last().on, last().at], [false, null]);
});
test("a visitor at home learns how far the mountain is, and nothing keeps watching", () => {
  const { phone, me, last } = track();
  me.toggle();
  phone.say(fix(42.3601, -71.0589));
  assert.match(last().message, /^Outside this mountain's map — 12\d mi away$/);
  assert.deepEqual([last().on, last().at], [false, null]);
  assert.equal(phone.watches.size, 0);
  phone.say(fix(LAT, LON));
  assert.equal(last().at, null);
});
test("a first guess from far away that could still be on the map is not the last word", () => {
  const { phone, me, last } = track();
  me.toggle();
  phone.say(fix(LAT + 0.08, LON, { accuracy: 20000 }));
  assert.equal(last().on, true);
  assert.equal(last().at, null);
  phone.say(fix(LAT, LON));
  assert.ok(last().at);
});
test("a guess that is miles wide is no arrival, even inside the map", () => {
  const { phone, me, last } = track();
  me.toggle();
  phone.say(fix(LAT, LON, { accuracy: 20000 }));
  assert.deepEqual([last().on, last().at, last().arrived], [true, null, false]);
  phone.say(fix(42.3601, -71.0589));
  assert.equal(last().on, false);
  assert.equal(phone.watches.size, 0);
});
test("a search that finds nothing exact ends by itself", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { phone, me, last } = track();
  me.toggle();
  phone.say(fix(LAT, LON, { accuracy: 50000 }));
  t.mock.timers.tick(60000);
  assert.equal(phone.watches.size, 0);
  assert.equal(last().on, false);
  assert.match(last().message, /could not/i);
  // A visitor who was found is followed for as long as they like.
  me.toggle();
  phone.say(fix(LAT, LON));
  t.mock.timers.tick(3600000);
  assert.equal(phone.watches.size, 1);
  assert.ok(last().at);
});
test("a skier who leaves the map loses the dot and gets it back", () => {
  const { phone, me, last } = track();
  me.toggle();
  phone.say(fix(LAT, LON));
  phone.say(fix(LAT + 0.2, LON));
  assert.deepEqual([last().on, last().at], [true, null]);
  assert.match(last().message, /Outside this mountain's map/);
  phone.say(fix(LAT, LON));
  assert.ok(last().at);
  assert.equal(last().message, "");
});
test("a refusal and a lost signal say so", () => {
  const refused = track();
  refused.me.toggle();
  refused.phone.fail(1);
  assert.match(refused.last().message, /blocked|permission/i);
  assert.equal(refused.last().on, false);
  assert.equal(refused.phone.watches.size, 0);

  const lost = track();
  lost.me.toggle();
  lost.phone.fail(3);
  assert.match(lost.last().message, /could not/i);
  assert.equal(lost.phone.watches.size, 0);

  // A gap in the signal on the hill keeps the last place.
  const gap = track();
  gap.me.toggle();
  gap.phone.say(fix(LAT, LON));
  gap.phone.fail(2);
  assert.ok(gap.last().at);
  assert.equal(gap.phone.watches.size, 1);
});
