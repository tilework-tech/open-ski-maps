// Shared notes on the cards, in the panel and as pins. The host, which talks to
// the database, is replaced. The page, the notebook and the pack are real.
import assert from "node:assert/strict";
import test from "node:test";
import { Window } from "happy-dom";
import { communityPanel } from "../engine/community.js";
import { hud } from "../engine/hud.js";
import { notebook } from "../engine/notes.js";
import { createPack } from "../engine/pack.js";
import { resort } from "./fixtures/resort.mjs";

const TODAY = "2027-01-02",
  YESTERDAY = "2027-01-01";
const note = (change = {}) => ({
  id: "n1",
  author: "ada_skis",
  body: "Soft below the trees.",
  category: "Conditions",
  day: TODAY,
  createdAt: Date.parse("2027-01-02T15:00:00Z"),
  edited: false,
  mine: false,
  targetType: "mountain",
  ...change,
});

function open(t, { notes = [], person = null, community = true } = {}) {
  const window = new Window({ url: "https://example.org" });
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
  /** What the map asked of its host. */
  const asked = [],
    listeners = new Set();
  let state = { day: null, notes, busy: false, more: false, message: "", person }; // prettier-ignore
  const ask =
    (name) =>
    async (...args) =>
      void asked.push([name, ...args]);
  const host = {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    show(day) {
      asked.push(["show", day]);
      state = { ...state, day };
    },
    ...Object.fromEntries(
      [
        "more",
        "compose",
        "edit",
        "remove",
        "report",
        "account",
        "verify",
        "author",
      ].map((name) => [name, ask(name)]),
    ),
  };
  const pack = createPack(resort()),
    options = community ? { community: host } : {},
    controller = new AbortController();
  document.body.innerHTML = hud(pack.mountain, options, 1);
  const $ = (s) => document.querySelector(s),
    ui = {
      $,
      signal: controller.signal,
      dayOf: (time) => new Date(time).toISOString().slice(0, 10),
      root: document.body,
      adrift: () => false,
    };
  const opened = [];
  const book = notebook({
    pack,
    ui,
    onSave() {},
    community: options.community,
  });
  const panel =
    community &&
    communityPanel({
      community: host,
      pack,
      ui,
      today: () => TODAY,
      yesterday: () => YESTERDAY,
      details: {
        open: (f) => opened.push(f.id),
        sync() {},
        pin: () => asked.push(["pin"]),
        drop: () => asked.push(["drop"]),
        written: book.written,
        notePin: (id) => book.pins().find((p) => p.id === id),
      },
      close(id) {
        $("#shared").hidden = id !== "community" || !$("#shared").hidden;
      },
    });
  const button = (host, name) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent === name);
  return {
    pack,
    book,
    panel,
    asked,
    opened,
    button,
    box: $("#shared"),
    leave: () => controller.abort(),
    listeners,
    tell(change) {
      state = { ...state, ...change };
      for (const listener of listeners) listener();
    },
    card(id) {
      const host = document.createElement("section");
      book.attach(host, pack.find(id) ?? book.pins().find((p) => p.id === id));
      return host;
    },
  };
}

test("a map without accounts has no shared notes, and says nothing about them", (t) => {
  const { box, card, button } = open(t, { community: false });
  assert.equal(box, null);
  assert.equal(button(card("bubble"), "Post shared note"), undefined);
  assert.ok(button(card("bubble"), "Add personal note"));
});

test("a shared note shows on the card of its lift, with its author and its day", (t) => {
  const { card } = open(t, {
    notes: [
      note({ targetType: "lift", targetId: "bubble", targetName: "Bubble" }),
      note({ id: "n2", body: "About everything." }),
    ],
  });
  const [item, ...others] = card("bubble").querySelectorAll("article");
  assert.match(item.textContent, /Conditions/);
  assert.match(item.textContent, /@ada_skis/);
  assert.match(item.textContent, /Soft below the trees\./);
  assert.match(item.textContent, /Jan 2/);
  assert.doesNotMatch(item.textContent, /Private|Curated/);
  assert.equal(others.length, 0);
});

test("text from other people stays text", (t) => {
  const { card, tell, box } = open(t, {
    notes: [
      note({
        body: "<img src=x onerror=alert(1)>",
        author: "<b>x</b>",
        targetType: "lift",
        targetId: "bubble",
        targetName: "<i>Bubble</i>",
      }),
    ],
  });
  tell({});
  for (const host of [card("bubble"), box]) {
    assert.match(host.textContent, /<img src=x/);
    assert.equal(host.querySelector("img, article b, article i"), null);
  }
});

test("posting from a card says what the note is about", (t) => {
  const { card, button, asked, pack, tell } = open(t);
  // The day that shows is the day of the note.
  tell({ day: TODAY });
  button(card("bubble"), "Post shared note").click();
  assert.deepEqual(asked.at(-1), [
    "compose",
    {
      targetType: "lift",
      targetId: "bubble",
      targetName: pack.find("bubble").name,
    },
    TODAY,
  ]);
});

test("only the author gets Edit and Delete, and everybody else gets Report", (t) => {
  const about = { targetType: "lift", targetId: "bubble" };
  const { card, button, asked } = open(t, {
    notes: [note({ ...about, mine: true }), note({ ...about, id: "n2" })],
  });
  const host = card("bubble"),
    [mine, other] = host.querySelectorAll("article");
  assert.equal(button(mine, "Report"), undefined);
  assert.equal(button(other, "Edit"), undefined);
  assert.equal(button(other, "Delete"), undefined);
  button(mine, "Edit").click();
  button(other, "Report").click();
  button(mine, "Delete").click();
  assert.deepEqual(
    asked.map(([name, id]) => [name, id]),
    [
      ["edit", "n1"],
      ["report", "n2"],
    ],
  );
  button(mine, "Cancel").click();
  button(mine, "Delete").click();
  button(mine, "Confirm delete").click();
  assert.deepEqual(asked.at(-1), ["remove", "n1"]);
});

test("shared pins stand where people put them, and a note about a lift stands at the lift", (t) => {
  const { book, pack, opened, button, box, tell } = open(t, {
    notes: [
      note({ targetType: "pin", coordinates: pack0().locate(120, -80) }),
      note({ id: "n2", targetType: "lift", targetId: "bubble" }),
      note({ id: "n3", targetType: "lift", targetId: "bubble", body: "Older." }), // prettier-ignore
      // Not on this map: a place far away, a lift that is gone, and the whole mountain.
      note({ id: "n4", targetType: "pin", coordinates: [10, 10] }),
      note({ id: "n5", targetType: "lift", targetId: "gone" }),
      note({ id: "n6" }),
    ],
  });
  const shared = book.pins().filter((p) => p.shared);
  assert.equal(shared.length, 2);
  const [pin, lift] = shared;
  assert.ok(Math.hypot(pin.x - 120, pin.z + 80) < 1);
  assert.equal(pin.personal, false);
  assert.match(pin.name, /Soft below/);
  assert.equal(lift.about, pack.find("bubble"));
  // The list leads to both.
  tell({});
  const items = [...box.querySelectorAll("article")];
  assert.equal(items.length, 6);
  button(items[0], "Show on the map").click();
  button(items[1], "Show on the map").click();
  assert.deepEqual(opened, ["n1", "bubble"]);
  for (const item of items.slice(3))
    assert.equal(button(item, "Show on the map"), undefined);
});
const pack0 = () => createPack(resort());

test("the panel chooses a day, and follows the day of the map", (t) => {
  const { box, button, asked, panel } = open(t);
  const pressed = () =>
    [...box.querySelectorAll(".days button")]
      .filter((b) => b.getAttribute("aria-pressed") === "true")
      .map((b) => b.textContent);
  panel.follow(TODAY);
  assert.deepEqual(asked, [["show", TODAY]]);
  panel.follow(TODAY);
  assert.equal(asked.length, 1);
  panel.update();
  assert.deepEqual(pressed(), ["Today"]);
  button(box, "All days").click();
  panel.update();
  assert.deepEqual(asked.at(-1), ["show", null]);
  assert.deepEqual(pressed(), ["All days"]);
  // The map still has the same day, so the choice stays.
  panel.follow(TODAY);
  assert.deepEqual(asked.at(-1), ["show", null]);
  panel.follow(YESTERDAY);
  panel.update();
  assert.deepEqual(pressed(), ["Previous day"]);
  const date = box.querySelector("input[type=date]");
  assert.equal(date.max, TODAY);
  date.value = "2026-12-24";
  date.onchange();
  assert.deepEqual(asked.at(-1), ["show", "2026-12-24"]);
  panel.update();
  assert.deepEqual(pressed(), []);
});

test("the panel lists shared and personal notes together, newest first", (t) => {
  const { box, tell, book, panel } = open(t, {
    notes: [
      note({ createdAt: 2 }),
      note({ id: "n2", body: "First chair.", createdAt: 1 }),
    ],
  });
  panel.follow(TODAY);
  book.drop([0, 0]);
  const form = document.querySelector("#editor form");
  form.querySelector("[name=title]").value = "My stash";
  form.querySelector("[name=body]").value = "Left of the big birch.";
  form.querySelector("[type=submit]").click();
  const [own] = book.pins().filter((p) => p.personal);
  assert.ok(own);
  tell({ day: book.written(null)[0].day });
  const texts = [...box.querySelectorAll("article")].map((a) => a.textContent);
  assert.equal(texts.length, 3);
  assert.match(texts[0], /My stash.*Left of the big birch/);
  assert.match(texts[0], /Private/);
  assert.match(texts[2], /First chair/);
});

test("the panel posts for the whole mountain or a pin, and can still drop a personal note", (t) => {
  const { box, button, asked } = open(t);
  button(box, "Post shared note").click();
  assert.deepEqual(asked.at(-1), ["compose", { targetType: "mountain" }, TODAY]); // prettier-ignore
  button(box, "Pin a shared note").click();
  assert.deepEqual(asked.at(-1), ["pin"]);
  button(box, "Drop personal note").click();
  assert.deepEqual(asked.at(-1), ["drop"]);
});

test("the panel says who is signed in, what goes wrong and that there is more", (t) => {
  const { box, button, asked, tell } = open(t);
  assert.match(box.textContent, /No shared notes here yet/);
  tell({ day: TODAY });
  assert.match(box.textContent, /No shared notes for this day yet/);
  button(box, "Sign in").click();
  tell({ person: "ada_skis", message: "No connection.", more: true, notes: [note()] }); // prettier-ignore
  assert.match(box.querySelector("[role=status]").textContent, /No connection/);
  button(box, "@ada_skis · Account").click();
  button(box, "Show older notes").click();
  assert.deepEqual(asked, [["account"], ["account"], ["more"]]);
  tell({ busy: true, notes: [], message: "", more: false });
  assert.match(box.textContent, /Loading/);
  assert.doesNotMatch(box.textContent, /yet/);
  assert.equal(button(box, "Show older notes"), undefined);
});

test("the panel asks for a confirmed email address only while it is missing", (t) => {
  const { box, button, asked, tell } = open(t),
    shown = () => {
      const ask = button(box, "Confirm your email");
      return !!ask && !ask.closest("#shared > [hidden]");
    };
  assert.equal(shown(), false);
  tell({ person: "ada_skis", unverified: true });
  assert.equal(shown(), true);
  // It stays when the list loads or something else goes wrong.
  tell({ busy: true, message: "No connection." });
  assert.equal(shown(), true);
  button(box, "Confirm your email").click();
  assert.deepEqual(asked, [["verify"]]);
  tell({ unverified: false });
  assert.equal(shown(), false);
});

test("the button counts the shared notes of the day, and leaving the map ends the listening", (t) => {
  const { tell, listeners, leave } = open(t),
    count = () => document.querySelector("#community b").textContent;
  assert.equal(count(), "");
  tell({ notes: [note(), note({ id: "n2" })] });
  assert.equal(count(), "2");
  leave();
  assert.equal(listeners.size, 0);
});
