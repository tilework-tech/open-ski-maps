import { sharedNote, sharedPins } from "./community.js";

export const features = {
  smallJump: "Small Jump",
  mediumJump: "Medium Jump",
  largeJump: "Large Jump",
  box: "Box",
  rail: "Rail",
  tube: "Tube",
  halfpipe: "Halfpipe",
  wallride: "Wallride",
};
const freshness = { present: "Still here", reshaped: "Reshaped" };
const ANONYMOUS = "Anonymous";
const categories = ["tip", "access", "hazard", "closure", "backcountry"];
function valid(n) {
  return (
    n &&
    ["id", "title", "body", "author", "createdAt"].every(
      (k) => typeof n[k] === "string" && n[k].trim(),
    ) &&
    (n.category === "park"
      ? n.targetType === "pin" &&
        typeof n.feature === "string" &&
        Object.hasOwn(features, n.feature) &&
        typeof n.freshness === "string" &&
        Object.hasOwn(freshness, n.freshness) &&
        typeof n.checkedAt === "string" &&
        Number.isFinite(Date.parse(n.checkedAt))
      : categories.includes(n.category)) &&
    (n.targetType === "pin"
      ? Array.isArray(n.coordinates) &&
        n.coordinates.length === 2 &&
        n.coordinates.every(Number.isFinite) &&
        Math.abs(n.coordinates[0]) <= 90 &&
        Math.abs(n.coordinates[1]) <= 180
      : ["offmap", "lodge", "trail", "lift"].includes(n.targetType) &&
        typeof n.targetId === "string" &&
        !!n.targetId)
  );
}
function target(f) {
  return f.type === "pin"
    ? { targetType: "pin", coordinates: f.coordinates }
    : { targetType: f.type, targetId: f.id };
}
const mk = (tag, text) => {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
};
export function notebook({ pack, ui, onSave, community }) {
  const { $ } = ui,
    curated = pack.notes,
    key = "open-ski-maps:" + pack.mountain.id + ":notes";
  let local = [],
    storage,
    kept = false; // Whether the browser has stored all of `local`.
  const stored = () => {
    const saved = JSON.parse(storage.getItem(key) || "[]");
    return Array.isArray(saved) ? saved.filter(valid) : [];
  };
  // Sandboxed frames refuse storage. Notes then last until the visitor leaves the map.
  try {
    storage = window.localStorage;
    local = stored();
    kept = true;
  } catch {}
  const dialog = $("#editor"),
    form = dialog.querySelector("form");
  const notes = () => [
    ...local,
    ...curated.filter((n) => valid(n) && !local.some((l) => l.id === n.id)),
  ];
  /** Says on each of the visitor's own notes that nobody else can see it. */
  const scope = () => "Private · this " + (kept ? "device" : "visit") + " only";
  function change(edit) {
    try {
      // Another tab can have changed the notes of this map.
      if (kept) local = stored();
    } catch {}
    local = edit(local);
    try {
      storage.setItem(key, JSON.stringify(local));
      kept = true;
    } catch {
      kept = false;
    }
  }
  /** A new note comes first, and a changed one stays in its place. */
  const save = (note) =>
    change((all) =>
      all.some((n) => n.id === note.id)
        ? all.map((n) => (n.id === note.id ? note : n))
        : [note, ...all],
    );
  const shared = () => community?.state().notes ?? [];
  const pins = () => [
    ...notes()
      .filter((n) => n.targetType === "pin")
      .map((n) => {
        const [lat, lon] = n.coordinates,
          [x, z] = pack.project([lat, lon], true);
        return {
          x,
          z,
          type: "pin",
          coordinates: n.coordinates,
          id: n.id,
          name: n.title,
          personal: local.includes(n),
          ...(n.category === "park" && {
            feature: features[n.feature],
            featureId: n.feature,
            freshness: freshness[n.freshness],
          }),
        };
      }),
    ...sharedPins(shared(), pack),
  ];
  /** The shared notes about a feature, or the one of a pin. */
  const sharedAbout = (f) =>
    shared().filter((n) =>
      f.type === "pin"
        ? n.id === f.id
        : n.targetType === f.type && n.targetId === f.id,
    );
  /** Show what note `id` about `f` says now. A deleted pin leaves no card. */
  function changed(f, id) {
    const now = f.type === "pin" ? pins().find((p) => p.id === id) : f;
    onSave(now ?? f);
    ui.notesChanged?.(!now);
    // The card is new, so the keyboard needs a place on it, or else on the map.
    const next = !now ? $("#map") : edits.get(id);
    (next?.isConnected ? next : $(".beta button"))?.focus({
      preventScroll: true,
    });
  }
  /** The Edit button of each note on the card that shows. */
  const edits = new Map();
  /** Buttons to edit a note or, after a second press, delete it. */
  function controls(f, n) {
    const row = mk("div", "");
    row.className = "own";
    const button = (text, act) => {
      const b = mk("button", text);
      b.onclick = act;
      return b;
    };
    const rest = (focus) => {
      const remove = button("Delete", () => {
        const cancel = button("Cancel", () => rest(true)),
          sure = button("Confirm delete", () => {
            change((all) => all.filter((l) => l.id !== n.id));
            changed(f, n.id);
          });
        sure.className = "sure";
        row.replaceChildren(cancel, sure);
        cancel.focus({ preventScroll: true });
      });
      const edit = button("Edit", () => compose(f, n));
      edits.set(n.id, edit);
      row.replaceChildren(edit, remove);
      if (focus) remove.focus({ preventScroll: true });
    };
    rest();
    return row;
  }
  function attach(host, f) {
    const t = target(f);
    const list = notes().filter(
      (n) =>
        n.targetType === t.targetType &&
        (f.type === "pin" ? n.id === f.id : n.targetId === t.targetId),
    );
    /** The card can be new after a form, so the keyboard needs a place on it. */
    const back = () =>
      ui.adrift() && $(".beta button")?.focus({ preventScroll: true });
    const group = mk("div", "");
    group.className = "beta";
    const header = mk("div", "");
    header.append(mk("strong", "Notes"));
    if (f.type !== "pin") {
      const b = mk("button", "Add personal note");
      b.onclick = () => compose(f);
      header.append(b);
    }
    group.append(header);
    if (community && ["lodge", "trail", "lift"].includes(f.type)) {
      const b = mk("button", "Post shared note");
      b.className = "post";
      b.onclick = async () => {
        await community.compose(
          {
            targetType: f.type,
            targetId: f.id,
            ...(f.name && { targetName: f.name }),
          },
          community.state().day ?? ui.dayOf(new Date()),
        );
        back();
      };
      group.append(b);
    }
    for (const n of sharedAbout(f))
      group.append(sharedNote(n, community, { after: back }));
    for (const n of list) {
      const item = mk("article", ""),
        mine = local.includes(n);
      if (mine) {
        const badge = mk("small", scope());
        badge.className = "private";
        item.append(badge);
      }
      item.append(
        mk(
          "small",
          (n.category === "park" ? "Terrain park feature" : n.category) +
            (mine ? "" : " · Curated"),
        ),
      );
      if (f.type !== "pin") item.append(mk("b", n.title));
      if (n.category !== "park" || n.body !== features[n.feature])
        item.append(mk("p", n.body));
      item.append(mk("div", n.author + " · " + n.createdAt.slice(0, 10)));
      if (n.category === "park") {
        item.append(
          mk("p", freshness[n.freshness] + " · " + n.checkedAt.slice(0, 10)),
        );
        const checks = mk("div", "");
        checks.className = "freshness";
        for (const [value, label] of Object.entries(freshness)) {
          const active = value === n.freshness;
          const b = mk("button", label);
          b.setAttribute("aria-pressed", String(active));
          b.onclick = () => {
            save({
              ...n,
              freshness: value,
              checkedAt: new Date().toISOString(),
            });
            changed(f, n.id);
          };
          checks.append(b);
        }
        item.append(checks);
      }
      if (mine) item.append(controls(f, n));
      group.append(item);
    }
    host.append(group);
  }
  /** Write a note about `f`, or change the `old` one. */
  function compose(f, old) {
    form.reset();
    const fields = { ...old };
    // What the type of a park feature filled in follows that type.
    for (const name of ["title", "body"])
      if (old?.feature && old[name] === features[old.feature])
        fields[name] = "";
    if (old?.author === ANONYMOUS) fields.author = "";
    for (const input of form.elements)
      if (fields[input.name] !== undefined) input.value = fields[input.name];
    $("#noteHeading").textContent = (old ? "Edit" : "Add") + " personal note";
    const category = form.elements.namedItem("category"),
      option = category.querySelector('[value="park"]');
    option.disabled = option.hidden = f.type !== "pin";
    category.onchange = () => {
      const park = category.value === "park";
      for (const name of ["feature", "freshness"]) {
        const input = form.elements.namedItem(name);
        input.disabled = input.parentElement.hidden = !park;
      }
      for (const name of ["title", "body"]) {
        const input = form.elements.namedItem(name);
        input.required = !park;
        input.parentElement.querySelector("span").hidden = !park;
      }
    };
    category.onchange();
    $("#target").textContent =
      f.type === "pin" ? f.coordinates.join(", ") : f.name || "Unnamed trail";
    $("#storage").textContent = kept
      ? "Saved privately on this device only."
      : "Kept privately until you leave this map.";
    $("#refused").textContent = "";
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(
        [...new FormData(form)].map(([k, v]) => [k, v.trim()]),
      );
      const now = new Date().toISOString(),
        park = data.category === "park";
      const n = {
        id:
          old?.id ||
          crypto.randomUUID?.() ||
          Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
        ...target(f),
        category: data.category,
        title: data.title || (park && features[data.feature]),
        body: data.body || (park && features[data.feature]),
        ...(park && {
          feature: data.feature,
          freshness: data.freshness,
          // Other changes do not mean that anyone looked at it again.
          checkedAt: data.freshness === old?.freshness ? old.checkedAt : now,
        }),
        author: data.author || ANONYMOUS,
        createdAt: old?.createdAt ?? now,
      };
      if (!valid(n)) {
        $("#refused").textContent = "Enter a title and a note.";
        return;
      }
      save(n);
      dialog.close();
      changed(f, n.id);
    };
    dialog.showModal();
  }
  ui.signal.addEventListener("abort", () => dialog.close(), { once: true });
  dialog.querySelector("[type=button]").onclick = () => dialog.close();
  /**
   * The notes that people wrote on one day, or with null on any, as { title,
   * body, scope, target }. Only the visitor's own notes have a `scope`.
   */
  const written = (day) =>
    notes()
      .filter((n) => day === null || ui.dayOf(n.createdAt) === day)
      .map((n) => ({
        title: n.title,
        body: n.body,
        category: n.category === "park" ? "Terrain park feature" : n.category,
        createdAt: n.createdAt,
        day: ui.dayOf(n.createdAt),
        scope: local.includes(n) ? scope() : "",
        target:
          n.targetType === "pin"
            ? pins().find((p) => p.id === n.id)
            : pack.find(n.targetId),
      }));
  return {
    pins,
    written,
    caution(f) {
      return curated.find(
        (n) => n.targetType === "offmap" && n.targetId === f.id,
      )?.body;
    },
    attach,
    sharedAbout,
    compose,
    drop: ([x, z]) => compose({ type: "pin", coordinates: pack.locate(x, z) }),
  };
}
