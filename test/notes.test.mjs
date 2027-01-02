import assert from "node:assert/strict";
import test from "node:test";
import { Window } from "happy-dom";
import { hud } from "../engine/hud.js";
import { notebook } from "../engine/notes.js";
import { createPack } from "../engine/pack.js";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { resort } from "./fixtures/resort.mjs";

/** The notes of the invented resort in a page of their own. */
function open(t, { blocked = false, storage, notes } = {}) {
  const window = new Window({ url: "https://example.org" });
  if (blocked)
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
  if (storage)
    Object.defineProperty(window, "localStorage", { value: storage });
  for (const name of ["window", "document", "FormData"]) {
    const before = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {
      value: window[name],
      configurable: true,
    });
    t.after(() =>
      before
        ? Object.defineProperty(globalThis, name, before)
        : delete globalThis[name],
    );
  }
  const raw = resort();
  if (notes) raw.notes = notes;
  const pack = createPack(raw);
  document.body.innerHTML = hud(pack.mountain, {}, 1);
  const $ = (s) => document.querySelector(s),
    dialog = $("#editor"),
    visit = () =>
      notebook({
        pack,
        ui: { $, signal: new AbortController().signal },
        onSave() {},
      });
  let book = visit();
  const button = (host, name) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent === name);
  /** The card of a feature or pin, with the articles in it. */
  const card = (id) => {
    const host = document.createElement("section");
    book.attach(host, pack.find(id) ?? book.pins().find((p) => p.id === id));
    return { host, notes: [...host.querySelectorAll("article")] };
  };
  const field = (name) => dialog.querySelector(`[name=${name}]`);
  return {
    raw,
    dialog,
    button,
    card,
    field,
    pins: () => book.pins(),
    /** Opens the map again, with only what the browser stored. */
    reload: () => (book = visit()),
    /** The tab in front, or puts another one there. */
    pick: (tab = book) => (book = tab),
    /** Drops a pin in the middle of the map and fills in its note. */
    drop(fields) {
      book.drop([0, 0]);
      field("category").value = fields.category ?? "tip";
      field("category").onchange();
      for (const [name, value] of Object.entries(fields))
        field(name).value = value;
      button(dialog, "Save note").click();
      return book.pins().find((p) => p.personal).id;
    },
    write(id, title, body) {
      button(card(id).host, "Add personal note").click();
      dialog.querySelector("[name=title]").value = title;
      dialog.querySelector("[name=body]").value = body;
      button(dialog, "Save note").click();
    },
  };
}

test("the note dialog says right under its heading that a note is private", (t) => {
  const { card, button, dialog } = open(t);
  button(card("bubble").host, "Add personal note").click();
  const heading = dialog.querySelector("h2");
  assert.equal(heading.textContent, "Add personal note");
  assert.equal(
    heading.nextElementSibling.textContent,
    "Saved privately on this device only.",
  );
});

test("a saved note is marked as private, and a note of the map is not", (t) => {
  const { raw, card, button, write } = open(t);
  write("b2", "Mine", "Only for me.");
  const { notes } = card("b2"),
    find = (text) => notes.find((n) => n.textContent.includes(text)),
    mine = find("Only for me."),
    curated = find("Crosses private land");
  assert.match(mine.textContent, /Private · this device only/);
  assert.doesNotMatch(mine.textContent, /Curated/);
  assert.match(curated.textContent, /Curated/);
  assert.doesNotMatch(curated.textContent, /this device/);

  // Only the visitor's own note can be changed.
  for (const name of ["Edit", "Delete"]) {
    assert.ok(button(mine, name));
    assert.equal(button(curated, name), undefined);
  }
});

test("without storage a note is private and only lasts for the visit", (t) => {
  const { card, dialog, write } = open(t, { blocked: true });
  write("bubble", "Mine", "Only for me.");
  assert.match(
    dialog.querySelector("h2").nextElementSibling.textContent,
    /^Kept privately until you leave this map\.$/,
  );
  const [mine] = card("bubble").notes;
  assert.match(mine.textContent, /Private · this visit only/);
  assert.doesNotMatch(mine.textContent, /this device/);
});

test("a blank note is refused without hiding that notes are private", (t) => {
  const { card, dialog, write } = open(t);
  write("bubble", " ", " ");
  assert.equal(
    dialog.querySelector("[role=alert]").textContent,
    "Enter a title and a note.",
  );
  assert.match(
    dialog.querySelector("h2").nextElementSibling.textContent,
    /this device only/,
  );
  assert.equal(card("bubble").notes.length, 0);
  write("bubble", "Mine", "Only for me.");
  assert.equal(dialog.querySelector("[role=alert]").textContent, "");
  assert.equal(card("bubble").notes.length, 1);
});

test("editing a note starts from what it says and keeps its place among the others", (t) => {
  const { raw, card, button, write, field, dialog, reload } = open(t),
    titles = () => card("bubble").notes.map((n) => n.querySelector("b").textContent); // prettier-ignore
  for (const title of ["First", "Second", "Third"])
    write("bubble", title, "About " + title);
  const stored = () =>
      JSON.parse(
        window.localStorage.getItem(`open-ski-maps:${raw.mountain.id}:notes`),
      ),
    before = stored().find((n) => n.title === "Second"),
    order = titles();
  const second = card("bubble").notes[order.indexOf("Second")];
  button(second, "Edit").click();
  assert.equal(dialog.querySelector("h2").textContent, "Edit personal note");
  assert.equal(field("title").value, "Second");
  assert.equal(field("body").value, "About Second");
  assert.equal(field("category").value, "tip");
  field("category").value = "hazard";
  field("title").value = "Changed";
  field("body").value = "Another text.";
  button(dialog, "Save note").click();

  reload();
  const expected = order.map((t) => (t === "Second" ? "Changed" : t));
  assert.deepEqual(titles(), expected);
  const { notes } = card("bubble");
  assert.match(
    notes[expected.indexOf("Changed")].textContent,
    /hazard.*Another text\./,
  );
  const after = stored().find((n) => n.title === "Changed");
  assert.deepEqual(after, {
    ...before,
    category: "hazard",
    title: "Changed",
    body: "Another text.",
  });
  assert.deepEqual(validatePack({ ...raw, notes: stored() }), []);

  // The next new note starts empty.
  button(card("bubble").host, "Add personal note").click();
  assert.equal(dialog.querySelector("h2").textContent, "Add personal note");
  assert.equal(field("title").value, "");
});

test("a cancelled edit changes nothing", (t) => {
  const { card, button, write, field, dialog, reload } = open(t);
  write("bubble", "Mine", "Only for me.");
  button(card("bubble").host, "Edit").click();
  field("title").value = "Changed";
  button(dialog, "Cancel").click();
  reload();
  assert.match(card("bubble").notes[0].textContent, /Mine/);
});

test("an edited park feature keeps its place, and its name follows its type", (t) => {
  const { raw, card, button, field, dialog, drop, pins, reload } = open(t),
    id = drop({ category: "park", feature: "rail", freshness: "reshaped" }),
    [before] = pins();
  button(card(id).host, "Edit").click();
  assert.equal(field("feature").value, "rail");
  assert.equal(field("freshness").value, "reshaped");
  field("feature").value = "box";
  field("freshness").value = "present";
  button(dialog, "Save note").click();
  reload();
  const [after, ...others] = pins();
  assert.deepEqual(others, []);
  assert.deepEqual(after.coordinates, before.coordinates);
  assert.equal(after.id, id);
  assert.equal(after.name, "Box");
  assert.equal(after.feature, "Box");
  assert.equal(after.freshness, "Still here");

  // It can also become a plain note, and the format allows no leftovers.
  button(card(id).host, "Edit").click();
  field("category").value = "tip";
  field("category").onchange();
  field("title").value = "Gone";
  field("body").value = "They took it away.";
  button(dialog, "Save note").click();
  assert.equal(pins()[0].feature, undefined);
  const stored = window.localStorage.getItem(
    `open-ski-maps:${raw.mountain.id}:notes`,
  );
  assert.deepEqual(validatePack({ ...raw, notes: JSON.parse(stored) }), []);
});

test("a typo fixed on a park feature does not count as another look at it", (t) => {
  const old = {
      id: "seen",
      targetType: "pin",
      coordinates: [44, -72],
      category: "park",
      title: "Long rial",
      body: "Left side.",
      feature: "rail",
      freshness: "present",
      checkedAt: "2026-12-20T00:00:00Z",
      author: "Me",
      createdAt: "2026-12-19T00:00:00Z",
    },
    { raw, card, button, field, dialog, reload } = open(t);
  window.localStorage.setItem(
    `open-ski-maps:${raw.mountain.id}:notes`,
    JSON.stringify([old]),
  );
  reload();
  button(card("seen").host, "Edit").click();
  assert.equal(field("author").value, "Me");
  field("title").value = "Long rail";
  button(dialog, "Save note").click();
  assert.match(card("seen").host.textContent, /Still here · 2026-12-20/);
  button(card("seen").host, "Edit").click();
  field("freshness").value = "reshaped";
  button(dialog, "Save note").click();
  assert.match(card("seen").host.textContent, /Reshaped · /);
  assert.doesNotMatch(card("seen").host.textContent, /2026-12-20/);
});

test("deleting a note asks once, right on its card", (t) => {
  const { card, button, write, reload } = open(t);
  write("bubble", "Keep", "Stays.");
  write("bubble", "Drop", "Goes.");
  const { host, notes } = card("bubble"),
    goes = notes.find((n) => n.textContent.includes("Goes."));
  button(goes, "Delete").click();
  assert.equal(card("bubble").notes.length, 2, "nothing is gone yet");
  button(goes, "Cancel").click();
  assert.equal(button(goes, "Confirm delete"), undefined);
  assert.ok(host.contains(goes));
  button(goes, "Delete").click();
  button(goes, "Confirm delete").click();
  for (const look of [() => {}, reload]) {
    look();
    const left = card("bubble").notes;
    assert.equal(left.length, 1);
    assert.match(left[0].textContent, /Stays\./);
  }
});

test("a note deleted in one tab does not return with a note from another", (t) => {
  const { card, button, write, reload, pick } = open(t);
  write("bubble", "Secret", "Goes.");
  const here = pick(),
    { host } = card("bubble");
  reload();
  const other = pick();
  pick(here);
  button(host, "Delete").click();
  button(host, "Confirm delete").click();
  pick(other);
  write("bubble", "Other", "Stays.");
  reload();
  const { notes } = card("bubble");
  assert.equal(notes.length, 1);
  assert.match(notes[0].textContent, /Stays/);
});

test("a full browser storage does not keep a note from being deleted", (t) => {
  let saved = null,
    full = false;
  const storage = {
    getItem: () => saved,
    setItem(_, text) {
      if (full) throw new Error("full");
      saved = text;
    },
  };
  const { card, button, write, reload } = open(t, { storage });
  write("bubble", "Secret", "Goes.");
  full = true;
  write("bubble", "New", "Does not fit.");
  full = false;
  const [fresh, old] = card("bubble").notes;
  assert.match(fresh.textContent, /Does not fit/);
  assert.match(fresh.textContent, /this visit only/);
  button(old, "Delete").click();
  button(old, "Confirm delete").click();
  reload();
  const { notes } = card("bubble");
  assert.equal(notes.length, 1);
  assert.match(notes[0].textContent, /Does not fit/);
});

test("a deleted pin is gone from the map", (t) => {
  const { card, button, drop, pins, reload } = open(t, { notes: [] }),
    id = drop({ title: "Meet here", body: "At noon." });
  const { host } = card(id);
  button(host, "Delete").click();
  button(host, "Confirm delete").click();
  assert.deepEqual(pins(), []);
  reload();
  assert.deepEqual(pins(), []);
});

test("deleting your report on a pin of the map brings the map's own back", (t) => {
  const curated = {
      id: "shared",
      targetType: "pin",
      coordinates: [44, -72],
      category: "park",
      title: "Rail",
      body: "Rail",
      feature: "rail",
      freshness: "present",
      checkedAt: "2026-12-20T00:00:00Z",
      author: "Someone",
      createdAt: "2026-12-20T00:00:00Z",
    },
    { card, button, pins } = open(t, { notes: [curated] });
  assert.equal(button(card("shared").host, "Delete"), undefined);
  button(card("shared").host, "Reshaped").click();
  assert.equal(pins()[0].personal, true);
  const { host } = card("shared");
  button(host, "Delete").click();
  button(host, "Confirm delete").click();
  const [pin] = pins();
  assert.equal(pin.personal, false);
  assert.equal(pin.freshness, "Still here");
});
