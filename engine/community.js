// The notes that people share about a mountain: how one looks on a card, and the
// panel that lists those of a day. The host talks to the database and writes the
// posts. `community` is described in index.d.ts. Names and texts come from other
// people, so they only ever become text.

const node = (tag, text, className = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
};
const button = (text, act, className) => {
  const b = node("button", text, className);
  b.type = "button";
  b.onclick = act;
  return b;
};
const dayInWords = (day) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** How many letters of a note its stake on the map shows. */
const GIST = 42;
const gist = (text) => {
  const line = text.replace(/\s+/g, " ").trim(),
    letters = [...line];
  return letters.length > GIST
    ? letters.slice(0, GIST).join("").trimEnd() + "…"
    : line;
};

/** What a shared note is about, if that is on this map: a feature of the pack or a place. */
function placeOf(note, pack) {
  if (note.targetType === "pin") {
    const [x, z] = pack.project(note.coordinates, true);
    return Math.abs(x) <= pack.radius && Math.abs(z) <= pack.radius
      ? { x, z }
      : null;
  }
  const about = note.targetId && pack.find(note.targetId);
  if (about?.type !== note.targetType) return null;
  const [x, z] = about.path
    ? about.path[Math.floor(about.path.length / 2)]
    : [about.x, about.z];
  return { x, z, about };
}

/** The pins for shared notes. Several about one feature share the pin of the newest. */
export function sharedPins(notes, pack) {
  const pins = new Map();
  for (const note of notes) {
    const at = placeOf(note, pack);
    if (!at) continue;
    const { x, z, about } = at,
      id = about ? "about:" + about.id : note.id,
      first = pins.get(id);
    if (first) first.more++;
    else
      pins.set(id, {
        type: "pin",
        id,
        x,
        z,
        about,
        coordinates: note.coordinates ?? pack.locate(x, z),
        name: gist(note.body),
        author: note.author,
        more: 0,
        personal: false,
        shared: true,
      });
  }
  return [...pins.values()];
}

/**
 * One shared note. `lead` opens what it is about. `after` runs when a form about
 * it has closed, because the buttons that opened the form can be new by then.
 */
export function sharedNote(note, community, { lead, after = () => {} } = {}) {
  const item = node("article", "", "shared"),
    row = node("div", "", "own");
  item.append(
    node("small", note.category),
    button("@" + note.author, () => community.author(note.author), "by"),
    node("p", note.body),
    node(
      "div",
      [
        lead !== undefined &&
          (note.targetName ||
            (note.targetType === "pin" ? "A place on the map" : "")),
        dayInWords(note.day),
        note.edited && "Edited",
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  );
  const ask = async (what) => {
    await community[what](note.id);
    after();
  };
  const rest = (focus) => {
    const remove = button("Delete", () => {
      const cancel = button("Cancel", () => rest(true));
      row.replaceChildren(
        cancel,
        button("Confirm delete", () => ask("remove"), "sure"),
      );
      cancel.focus({ preventScroll: true });
    });
    row.replaceChildren(
      ...(lead ? [button("Show on the map", lead)] : []),
      ...(note.mine
        ? [button("Edit", () => ask("edit")), remove]
        : [button("Report", () => ask("report"))]),
    );
    if (focus) remove.focus({ preventScroll: true });
  };
  rest();
  item.append(row);
  return item;
}

/**
 * The panel with the notes of a day. `today` and `yesterday` give the days of the
 * map. `details` opens cards and places pins.
 */
export function communityPanel({
  community,
  pack,
  ui,
  today,
  yesterday,
  details,
  close,
}) {
  const { $, signal } = ui,
    panel = $("#shared"),
    opener = $("#community");
  const heading = node("h2", "Notes"),
    days = node("div", "", "days"),
    date = node("input", ""),
    message = node("p", "", "message"),
    unverified = node("div", "", "unverified"),
    list = node("div", "", "beta"),
    account = button("", () => community.account(), "account");
  const choices = [
    ["Today", today],
    ["Previous day", yesterday],
    ["All days", () => null],
  ].map(([name, day]) => ({
    day,
    b: button(name, () => community.show(day())),
  }));
  heading.tabIndex = -1;
  // It stays in the page, so that screen readers notice when its text changes.
  message.role = "status";
  date.type = "date";
  date.setAttribute("aria-label", "Another day");
  date.onchange = () => date.value && community.show(date.value);
  days.append(...choices.map(({ b }) => b), date);
  const compose = () =>
    community.compose(
      { targetType: "mountain" },
      community.state().day ?? today(),
    );
  unverified.append(
    node("p", "Share, edit and report notes once your email is confirmed."),
    button("Confirm your email", async () => {
      await community.verify();
      // The button is gone once the address is confirmed.
      if (ui.adrift()) heading.focus({ preventScroll: true });
    }),
  );
  const acts = node("div", "", "acts");
  acts.append(
    button("Post shared note", compose, "main"),
    button("Pin a shared note", () => details.pin()),
    button("Drop personal note", () => details.drop()),
  );
  panel.append(
    heading,
    node("p", "Shared notes are public. Personal notes stay on this device."),
    unverified,
    acts,
    days,
    message,
    list,
    account,
  );

  /** Opens what a note is about. Undefined when that is not on this map. */
  function wayTo(note) {
    const at = placeOf(note, pack);
    if (!at) return null;
    return () => details.open(at.about ?? details.notePin(note.id));
  }
  function personal({ title, body, scope, category, show }) {
    const item = node("article", "");
    item.append(
      node("small", scope, "private"),
      node("small", category),
      node("b", title),
      node("p", body),
    );
    if (show) {
      const row = node("div", "", "own");
      row.append(button("Show on the map", show));
      item.append(row);
    }
    return item;
  }
  let drawn = "";
  function update() {
    const { day, notes, busy, more, message: news, person } = community.state();
    date.max = today();
    date.value = day ?? "";
    for (const { b, day: own } of choices)
      b.setAttribute("aria-pressed", String(own() === day));
    if (message.textContent !== news) message.textContent = news;
    unverified.hidden = !community.state().unverified;
    account.textContent = person ? `@${person} · Account` : "Sign in";
    opener.querySelector("b").textContent = notes.length || "";
    details.sync();

    const own = details.written(day).filter((n) => n.scope),
      next = JSON.stringify([notes, own, busy, more, day]);
    // A list that says the same keeps the place of the keyboard.
    if (next === drawn) return;
    drawn = next;
    const items = [
      ...notes.map((n) => [
        n.createdAt,
        sharedNote(n, community, {
          lead: wayTo(n),
          after: () => ui.adrift() && heading.focus({ preventScroll: true }),
        }),
      ]),
      ...own.map((n) => [
        Date.parse(n.createdAt),
        personal({ ...n, show: n.target && (() => details.open(n.target)) }),
      ]),
    ].sort(([a], [b]) => b - a);
    const held = list.contains(ui.root.getRootNode().activeElement);
    list.replaceChildren(...items.map(([, item]) => item));
    if (busy) list.append(node("p", "Loading notes…"));
    else if (!notes.length && !news)
      list.append(
        node(
          "p",
          day
            ? "No shared notes for this day yet. Be the first."
            : "No shared notes here yet. Be the first.",
        ),
      );
    if (more && !busy)
      list.append(button("Show older notes", () => community.more(), "older"));
    // The control that was used is gone, so the keyboard goes on from the top.
    if (held) heading.focus({ preventScroll: true });
  }

  let followed;
  const stop = community.subscribe(update);
  signal.addEventListener("abort", stop, { once: true });
  update();
  return {
    update,
    /** Shows the notes of `day` when the map moves on to it. */
    follow(day) {
      if (day === followed) return;
      followed = day;
      community.show(day);
    },
    /** Opens a note by its ID. Returns whether it is there. */
    focus(id) {
      const note = community.state().notes.find((n) => n.id === id);
      if (!note) return false;
      const lead = wayTo(note);
      if (lead) lead();
      else if (panel.hidden) close("community");
      return true;
    },
  };
}

export const communityButton =
  '<button id="community" data-icon="note" aria-label="Notes" title="Notes" aria-expanded="false"><b aria-hidden="true"></b></button>';
export const communityMarkup =
  '<section id="shared" role="region" aria-label="Notes" hidden></section>';
