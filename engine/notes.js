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
async function copyNote(note, article, btn) {
  const out =
    article.querySelector("textarea") || document.createElement("textarea");
  out.readOnly = true;
  out.setAttribute("aria-label", "PR JSON");
  out.value = JSON.stringify(note, null, 2);
  article.append(out);
  out.focus({ preventScroll: true });
  out.select();
  // The async clipboard is blocked in many frames, and the older command is
  // missing in some browsers. The selected text is the last resort.
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {}
  if (!copied)
    copied = await navigator.clipboard
      ?.writeText(out.value)
      .then(() => true)
      .catch(() => false);
  btn.textContent = copied ? "Copied JSON ✓" : "Select all & copy below";
  setTimeout(() => (btn.textContent = "Copy JSON for PR"), 2200);
}
export function notebook({ pack, ui, onSave }) {
  const { $ } = ui,
    curated = pack.notes,
    key = "open-ski-maps:" + pack.mountain.id + ":notes";
  let local = [],
    storage;
  // Sandboxed frames refuse storage. Notes then last until the visitor leaves the map.
  try {
    storage = window.localStorage;
    const saved = JSON.parse(storage.getItem(key) || "[]");
    if (Array.isArray(saved)) local = saved.filter(valid);
  } catch {
    storage = null;
  }
  const dialog = $("#editor"),
    form = dialog.querySelector("form");
  const notes = () => [
    ...local,
    ...curated.filter((n) => valid(n) && !local.some((l) => l.id === n.id)),
  ];
  /** Says on each of the visitor's own notes that nobody else can see it. */
  const scope = () =>
    "Private · this " + (storage ? "device" : "visit") + " only";
  function save(note) {
    local = [note, ...local.filter((n) => n.id !== note.id)];
    if (storage)
      try {
        storage.setItem(key, JSON.stringify(local));
      } catch {
        storage = null;
      }
  }
  const pins = () =>
    notes()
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
      });
  function attach(host, f) {
    const t = target(f);
    const list = notes().filter(
      (n) =>
        n.targetType === t.targetType &&
        (f.type === "pin" ? n.id === f.id : n.targetId === t.targetId),
    );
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
            onSave(pins()[0]);
          };
          checks.append(b);
        }
        item.append(checks);
      }
      if (mine) {
        const copy = mk("button", "Copy JSON for PR");
        copy.onclick = () => copyNote(n, item, copy);
        item.append(copy);
      }
      group.append(item);
    }
    host.append(group);
  }
  function compose(f) {
    form.reset();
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
    $("#storage").textContent =
      (storage
        ? "Saved privately on this device only."
        : "Kept privately until you leave this map.") +
      " Not published unless you share it with Copy JSON for PR.";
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
          crypto.randomUUID?.() ||
          Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
        ...target(f),
        category: data.category,
        title: data.title || (park && features[data.feature]),
        body: data.body || (park && features[data.feature]),
        ...(park && {
          feature: data.feature,
          freshness: data.freshness,
          checkedAt: now,
        }),
        author: data.author || "Anonymous",
        createdAt: now,
      };
      if (!valid(n)) {
        $("#refused").textContent = "Enter a title and a note.";
        return;
      }
      save(n);
      dialog.close();
      onSave(f.type === "pin" ? pins()[0] : f);
    };
    dialog.showModal();
  }
  ui.signal.addEventListener("abort", () => dialog.close(), { once: true });
  dialog.querySelector("[type=button]").onclick = () => dialog.close();
  /**
   * The notes that people wrote on one day, as { title, body, scope, target }.
   * Only the visitor's own notes have a `scope`.
   */
  const written = (day) =>
    notes()
      .filter((n) => ui.dayOf(n.createdAt) === day)
      .map((n) => ({
        title: n.title,
        body: n.body,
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
    compose,
    drop: ([x, z]) => compose({ type: "pin", coordinates: pack.locate(x, z) }),
  };
}
