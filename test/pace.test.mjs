// How sharp the ground is drawn while the view moves, on devices of every speed.
import test from "node:test";
import assert from "node:assert/strict";
import { breather, pacer } from "../engine/pace.js";

/**
 * Turn the map for some frames on a device. `time` says how long it takes for a
 * picture with this share of the width. Returns the shares that it drew.
 */
function turn(pace, time, frames = 120) {
  const shares = [];
  for (let i = 0; i < frames; i++) {
    shares.push(pace.share);
    pace.took(time(pace.share));
  }
  return shares;
}
// A screen shows a picture at its next beat.
const at60 = (ms) => Math.max(1, Math.ceil(ms / 16.7)) * 16.7;
const last = (list) => list.at(-1);

test("a fast device stays sharp", () => {
  const shares = turn(pacer(), () => 16.7);
  assert.deepEqual([...new Set(shares)], [1]);
});

test("a slow device draws fewer pixels, but never too few", () => {
  const shares = turn(pacer(), (share) => at60(10 + 90 * share ** 2));
  assert.ok(last(shares) < 0.75, String(last(shares)));
  assert.ok(Math.min(...shares) >= 0.6);
  // Within a few frames, because most turns are short.
  assert.ok(shares[8] < 0.75, String(shares[8]));
});

test("one late frame changes nothing", () => {
  const pace = pacer();
  turn(pace, () => 16.7, 10);
  pace.took(180);
  assert.deepEqual([...new Set(turn(pace, () => 16.7))], [1]);
});

test("a device that gains nothing from fewer pixels gets its sharp picture back", () => {
  // Phones that save power show 30 pictures per second, whatever they draw.
  const shares = turn(pacer(), () => 33.3);
  assert.equal(last(shares), 1);
  assert.ok(
    shares.filter((s) => s < 1).length < 30,
    "the search for a gain is short",
  );
});

/** Turn a device whose GPU works on a frame while the page prepares two more. */
function lateTurn(pace, time, frames) {
  const shares = [],
    drawn = [0, 0];
  for (let i = 0; i < frames; i++) {
    shares.push(pace.share);
    drawn.push(pace.share);
    const share = drawn.shift();
    // So a turn starts with quick frames, and a change shows two frames later.
    pace.took(share ? at60(time(share)) : 16.7, i === 0);
  }
  return shares;
}

test("pictures that come late do not hide the gain of fewer pixels", () => {
  const pace = pacer(),
    slow = (share) => 200 + 130 * share ** 2;
  lateTurn(pace, slow, 24);
  for (let round = 0; round < 3; round++)
    assert.deepEqual([...new Set(lateTurn(pace, slow, 15))], [0.6]);
});

test("a heavier view is not taken for a device that gains nothing", () => {
  const pace = pacer();
  lateTurn(pace, (share) => 150 + 150 * share ** 2, 24);
  const shares = lateTurn(pace, (share) => 300 + 150 * share ** 2, 24);
  assert.deepEqual([...new Set(shares)], [0.6]);
});

test("a device that gains nothing stays sharp, also when its turns are short", () => {
  const pace = pacer(),
    shares = [];
  // Half a second each, after some that were shorter.
  for (let i = 0; i < 20; i++) shares.push(...lateTurn(pace, () => 33.3, 8));
  for (let i = 0; i < 20; i++) shares.push(...lateTurn(pace, () => 33.3, 16));
  const end = shares.slice(-160);
  assert.ok(
    end.filter((s) => s === 1).length > 0.9 * end.length,
    end.join(" "),
  );
});

test("a phone that starts to save power gets its pixels back after a while", () => {
  const pace = pacer();
  lateTurn(pace, (share) => 20 + 130 * share ** 2, 60);
  assert.equal(pace.share, 0.6);
  const shares = [];
  for (let i = 0; i < 40; i++) shares.push(...lateTurn(pace, () => 33.3, 30));
  const end = shares.slice(-300);
  assert.ok(
    end.every((s) => s === 1),
    end.join(" "),
  );
});

test("a device in the middle settles between coarse and sharp", () => {
  const shares = turn(pacer(), (share) => at60(5 + 20 * share ** 2), 600),
    end = shares.slice(300),
    swings = end.filter((s, i) => i && s !== end[i - 1]).length;
  assert.ok(Math.min(...end) >= 0.6);
  assert.ok(swings < 8, swings + " changes in five seconds");
  const slow = end.filter((s) => 5 + 20 * s ** 2 > 16.7).length;
  assert.ok(slow < 0.15 * end.length, slow + " slow frames of " + end.length);
});

test("a pause between two frames is no slow frame", () => {
  const pace = pacer();
  for (let i = 0; i < 40; i++) pace.took(4000);
  assert.equal(pace.share, 1);
});

/** How many of 8 pictures each of some rests gets, when a frame takes `ms`. */
function rests(ms, count) {
  const calm = breather(),
    drawn = [];
  let now = 0;
  for (let i = 0; i < count; i++) {
    // Pictures of the turn before.
    for (let k = 0; k < 20; k++) calm.begin();
    let got = 0;
    now += 5000;
    for (let k = 0; k < 8; k++, now += ms) if (calm.takes(now)) got++;
    drawn.push(got);
  }
  return drawn;
}

test("a fast device uses every rest in full", () => {
  assert.deepEqual(rests(16.7, 5), [8, 8, 8, 8, 8]);
});

test("a slow device gives up early, and tries again ever more rarely", () => {
  const drawn = rests(80, 40),
    tries = drawn.filter(Boolean);
  assert.ok(Math.max(...tries) <= 3, drawn.join());
  assert.ok(tries.length > 1, "it may have been a bad moment");
  assert.ok(tries.length <= 6, drawn.join());
});

test("a single late frame does not end a rest", () => {
  const calm = breather();
  calm.begin();
  let now = 0,
    got = 0;
  for (let k = 0; k < 8; k++) {
    now += k === 3 ? 90 : 16.7;
    if (calm.takes(now)) got++;
  }
  assert.equal(got, 8);
});
