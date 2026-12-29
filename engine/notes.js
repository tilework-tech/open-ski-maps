const categories = ["tip", "access", "hazard", "closure", "backcountry"];
function valid(n) {
  return (
    n &&
    ["id", "title", "body", "author", "createdAt"].every(
      (k) => typeof n[k] === "string" && n[k].trim(),
    ) &&
    categories.includes(n.category) &&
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
  // Sandboxed frames refuse storage. Notes then last until reload.
  try {
    storage = window.localStorage;
    const saved = JSON.parse(storage.getItem(key) || "[]");
    if (Array.isArray(saved)) local = saved.filter(valid);
  } catch {
    storage = null;
  }
  const dialog = $("#editor"),
    form = dialog.querySelector("form");
  const notes = () => [...local, ...curated.filter(valid)];
  const pins = () =>
    notes()
      .filter((n) => n.targetType === "pin")
      .map((n) => {
        const [lat, lon] = n.coordinates,
          [x, z] = pack.project([lat, lon]);
        return {
          x,
          z,
          type: "pin",
          coordinates: n.coordinates,
          id: n.id,
          name: n.title,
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
    header.append(mk("strong", "Community notes"));
    if (f.type !== "pin") {
      const b = mk("button", "Add note");
      b.onclick = () => compose(f);
      header.append(b);
    }
    group.append(header);
    for (const n of list) {
      const item = mk("article", "");
      item.append(
        mk(
          "small",
          n.category +
            " · " +
            (local.includes(n)
              ? storage
                ? "Local"
                : "This visit"
              : "Curated"),
        ),
      );
      if (f.type !== "pin") item.append(mk("b", n.title));
      item.append(
        mk("p", n.body),
        mk("div", n.author + " · " + n.createdAt.slice(0, 10)),
      );
      if (local.includes(n)) {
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
    $("#target").textContent =
      f.type === "pin" ? f.coordinates.join(", ") : f.name || "Unnamed trail";
    $("#storage").textContent = storage
      ? "Saved on this device only. Copy JSON to contribute."
      : "Kept until reload. Copy JSON before leaving.";
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(
        [...new FormData(form)].map(([k, v]) => [k, v.trim()]),
      );
      const n = {
        id:
          crypto.randomUUID?.() ||
          Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-"),
        ...target(f),
        category: data.category,
        title: data.title,
        body: data.body,
        author: data.author || "Anonymous",
        createdAt: new Date().toISOString(),
      };
      if (!valid(n)) {
        $("#storage").textContent = "Enter a title and a note.";
        return;
      }
      local.unshift(n);
      if (storage)
        try {
          storage.setItem(key, JSON.stringify(local));
        } catch {
          storage = null;
        }
      dialog.close();
      onSave(f.type === "pin" ? pins()[0] : f);
    };
    dialog.showModal();
    ui.signal.addEventListener("abort", () => dialog.close(), { once: true });
  }
  dialog.querySelector("[type=button]").onclick = () => dialog.close();
  /** The notes that people wrote on one day, as { title, body, target }. */
  const written = (day) =>
    notes()
      .filter((n) => ui.dayOf(n.createdAt) === day)
      .map((n) => ({
        title: n.title,
        body: n.body,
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
