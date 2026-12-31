import assert from "node:assert/strict";
import test from "node:test";
import { Window } from "happy-dom";
import { hud } from "../engine/hud.js";
import { notebook } from "../engine/notes.js";
import { createPack } from "../engine/pack.js";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { resort } from "./fixtures/resort.mjs";

/** The notes of the invented resort in a page of their own. */
function open(t, { blocked = false } = {}) {
  const window = new Window({ url: "https://example.org" });
  if (blocked)
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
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
  const raw = resort(),
    pack = createPack(raw);
  document.body.innerHTML = hud(pack.mountain, {}, 1);
  const $ = (s) => document.querySelector(s),
    dialog = $("#editor"),
    book = notebook({
      pack,
      ui: { $, signal: new AbortController().signal },
      onSave() {},
    });
  const button = (host, name) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent === name);
  /** The card of a feature, with the articles in it. */
  const card = (id) => {
    const host = document.createElement("section");
    book.attach(host, pack.find(id));
    return { host, notes: [...host.querySelectorAll("article")] };
  };
  return {
    raw,
    dialog,
    button,
    card,
    write(id, title, body) {
      button(card(id).host, "Add personal note").click();
      dialog.querySelector("[name=title]").value = title;
      dialog.querySelector("[name=body]").value = body;
      button(dialog, "Save note").click();
    },
  };
}

test("the note dialog says right under its heading that nothing is published", (t) => {
  const { card, button, dialog } = open(t);
  button(card("bubble").host, "Add personal note").click();
  const heading = dialog.querySelector("h2");
  assert.equal(heading.textContent, "Add personal note");
  assert.equal(
    heading.nextElementSibling.textContent,
    "Saved privately on this device only. Not published unless you share it with Copy JSON for PR.",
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

  // Only the visitor's own note can be contributed, and as the format asks.
  assert.equal(button(curated, "Copy JSON for PR"), undefined);
  document.execCommand = () => true;
  button(mine, "Copy JSON for PR").click();
  const json = JSON.parse(mine.querySelector("textarea").value);
  assert.equal(json.title, "Mine");
  assert.deepEqual(validatePack({ ...raw, notes: [json] }), []);
});

test("without storage a note is private and only lasts for the visit", (t) => {
  const { card, dialog, write } = open(t, { blocked: true });
  write("bubble", "Mine", "Only for me.");
  assert.match(
    dialog.querySelector("h2").nextElementSibling.textContent,
    /until you leave this map.*Not published/,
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
