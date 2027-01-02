/** A friend who was not heard from for this long leaves the map, in ms. */
const GONE = 20 * 60000;
/** From this age on, a pin says how old it is. */
const QUIET = 60000;
/** Pins closer than this on the screen, in pixels, become one. */
const APART = 34;

const node = (tag, text, className = "") => {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
};
/** How long ago a friend was seen, in words. */
export function ago(seen) {
  const s = Math.max(0, Math.round((Date.now() - seen) / 1000));
  if (s < 20) return "Seen just now";
  if (s < 90) return `Last seen ${s} s ago`;
  return `Last seen ${Math.round(s / 60)} min ago`;
}
const initials = (name) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();

/**
 * The group panel and the pins of friends. `group` belongs to the host and is
 * described in index.d.ts. Names come from other people, so they only ever
 * become text.
 */
export function people({ group, pack, ui, details, close, redraw }) {
  const { $, signal } = ui,
    { radius } = pack,
    panel = $("#company"),
    opener = $("#people"),
    /** By member ID. A friend keeps one object, so that an open card follows. */
    friends = new Map();
  const isFresh = (f) => Date.now() - f.seen < GONE;

  // Pins
  function pinOf(friend) {
    const pin = node("button", "", "friend");
    pin.hidden = true;
    pin.append(
      node("span", "", "who"),
      node("b", ""),
      node("i", "", "more"),
      node("small", ""),
    );
    pin.onclick = () => {
      // Friends who stand together are easier to tell apart in the list.
      if (friend.together) return close("people");
      close();
      details.clear();
      details.show(friend, 0, 0, true);
    };
    $("#friends").append(pin);
    return pin;
  }
  function label(friend) {
    const { pin, name, color, together } = friend,
      quiet = Date.now() - friend.seen > QUIET,
      [who, face, more, age] = pin.children;
    pin.style.setProperty("--ink", color);
    pin.classList.toggle("quiet", quiet);
    who.textContent = name;
    face.textContent = initials(name);
    more.textContent = together ? "+" + together : "";
    age.textContent = quiet ? ago(friend.seen).replace("Last seen ", "") : "";
    pin.setAttribute(
      "aria-label",
      name +
        (together ? ` and ${together} nearby` : "") +
        (quiet ? ", " + ago(friend.seen).toLowerCase() : ""),
    );
  }
  /** Puts each pin on its place on the screen, and gives the boxes they take. */
  function place({ project, covered }, sizeOf, width, tall) {
    const taken = [];
    const shown = details.showing();
    // Whoever has the open card keeps the pin when several become one.
    const order = [...friends.values()].sort(
      (a, b) => (b === shown) - (a === shown),
    );
    for (const friend of order) {
      const { pin } = friend;
      let hidden = !friend.here || !isFresh(friend),
        u,
        v;
      if (!hidden) {
        let behind;
        [u, v, behind] = project({ ...friend.spot, offset: 2 });
        hidden = behind || u < 0 || u > width || v < 60 || v > tall - 60;
      }
      const leader =
        !hidden &&
        taken.find((t) => Math.hypot(t.u - u, t.v - v) < APART)?.friend;
      if (leader) {
        leader.crowd++;
        hidden = true;
      }
      if (pin.hidden !== hidden) pin.hidden = hidden;
      if (hidden) continue;
      friend.crowd = 0;
      const [w, high] = sizeOf(pin);
      pin.style.transform = `translate(${Math.round(u - w / 2)}px,${Math.round(v - high)}px)`;
      // A ridge in front does not hide a friend, but the pin shows it.
      pin.classList.toggle("behind", !!covered?.(friend.spot));
      taken.push({ friend, u, v, w });
    }
    for (const { friend } of taken)
      if (friend.together !== friend.crowd) {
        friend.together = friend.crowd;
        label(friend);
      }
    return taken.map(({ u, v, w }) => [u, v, w]);
  }

  // Panel
  let form = "",
    said = "",
    /** What the open card says, and how many pins the map shows. */
    told = "",
    drawn = 0;
  const heading = node("h2", ""),
    body = node("div", ""),
    message = node("p", "", "message"),
    foot = node("div", ""),
    list = node("div", "", "friends");
  heading.tabIndex = -1;
  // It stays in the page, so that screen readers notice when its text changes.
  message.role = "status";
  panel.append(heading, body, message, foot);
  const button = (text, action, className) => {
    const b = node("button", text, className);
    b.type = "button";
    b.onclick = action;
    return b;
  };
  async function handOut() {
    const how = await group.share();
    if (signal.aborted) return;
    said =
      { copied: "Link copied.", shown: "Copy the address above." }[how] ?? "";
    if (how === "shown") panel.querySelector("input")?.select();
    update();
  }
  function asking(invited) {
    const el = node("form", ""),
      field = node("label", "Your name"),
      input = node("input", ""),
      submit = node(
        "button",
        invited ? "Join the group" : "Start a group",
        "main",
      );
    Object.assign(input, {
      name: "name",
      required: true,
      maxLength: 24,
      autocomplete: "nickname",
      value: group.state().name,
    });
    // Spaces alone do not count.
    input.pattern = ".*\\S.*";
    field.append(input);
    el.append(field, submit);
    if (invited)
      el.append(
        button("Not now", () => {
          group.decline();
          close();
        }),
      );
    el.onsubmit = async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      await (invited ? group.join(name) : group.start(name));
      if (!invited && group.state().phase === "sharing") await handOut();
    };
    heading.textContent = invited ? "Your friends are here" : "Ski together";
    foot.replaceChildren();
    body.replaceChildren(
      node(
        "p",
        "Everyone who has your link sees where you are while this map is open. " +
          (invited
            ? "No account needed."
            : "You need a free account to start, and your friends need none.") +
          " Positions expire after a day.",
      ),
      el,
    );
  }
  function sharing() {
    const link = node("input", "");
    link.readOnly = true;
    link.setAttribute("aria-label", "Group link");
    link.value = group.state().link;
    link.onfocus = () => link.select();
    heading.textContent = "Your group";
    body.replaceChildren(link, button("Share link", handOut, "main"));
    foot.replaceChildren(
      list,
      button("Leave group", () => group.leave(), "leave"),
    );
  }
  function listed() {
    const rows = [...friends.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    // Taps and the keyboard keep their row while the ages change.
    for (const row of [...list.children])
      if (!rows.some((f) => f.row === row)) row.remove();
    if (!rows.length)
      list.replaceChildren(
        node("p", "Nobody else is here yet. Send your friends this link."),
      );
    rows.forEach((f, i) => {
      if (list.children[i] !== f.row)
        list.insertBefore(f.row, list.children[i] ?? null);
      const [dot, name, where] = f.row.children;
      dot.style.background = f.color;
      name.textContent = f.name;
      where.textContent = f.here ? ago(f.seen) : "Not on this map";
      f.row.disabled = !f.here;
    });
  }

  function befriend(memberId) {
    const friend = { type: "person", id: memberId, together: 0, crowd: 0 };
    friend.pin = pinOf(friend);
    friend.row = button("", () => details.open(friend));
    friend.row.append(node("i", ""), node("span", ""), node("em", ""));
    friends.set(memberId, friend);
    return friend;
  }
  function forget(friend) {
    if (details.showing() === friend) details.clear();
    friend.pin.remove();
    friends.delete(friend.id);
  }
  /** Shows what the group knows now. */
  function update() {
    const { phase, members, message: news, offline } = group.state();
    for (const friend of friends.values())
      if (!members.some((m) => m.memberId === friend.id)) forget(friend);
    for (const m of members) {
      const friend = friends.get(m.memberId) ?? befriend(m.memberId),
        [x, z] = pack.project([m.lat, m.lon]),
        here = Math.abs(x) <= radius && Math.abs(z) <= radius;
      Object.assign(friend, { name: m.name, seen: m.seen, x, z, here });
      friend.color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : "#8ea6ff";
      friend.accuracy = m.accuracy_m;
      friend.spot = here && { x, y: pack.height(x, z), z };
      label(friend);
    }
    const shown = details.showing();
    if (shown?.type === "person") {
      const news = [shown.x, shown.z, ago(shown.seen)].join();
      if (!shown.here) details.clear();
      else if (news !== told) details.refresh();
      told = news;
    }

    const next = phase === "joining" ? form || "idle" : phase;
    if (next !== form) {
      const held = panel.contains(ui.root.getRootNode().activeElement);
      form = next;
      said = "";
      if (form === "sharing") sharing();
      else asking(form === "invited");
      // The control that was used is gone, so the keyboard goes on from here.
      if (held) heading.focus();
    }
    const submit = panel.querySelector("form .main");
    if (submit) submit.disabled = phase === "joining" || !!offline;
    message.textContent = news || said;
    listed();
    opener.setAttribute("aria-pressed", String(phase === "sharing"));
    opener.querySelector("b").textContent = members.length || "";
    if (members.length || drawn) redraw();
    drawn = members.length;
  }

  const stop = group.subscribe(update),
    // The ages of friends grow by themselves.
    timer = setInterval(() => friends.size && update(), 10000);
  signal.addEventListener("abort", () => {
    stop();
    clearInterval(timer);
  });
  update();
  return { place };
}

export const groupButton =
  '<button id="people" data-icon="people" aria-label="Share group" title="Share group" aria-expanded="false"><b aria-hidden="true"></b></button>';
export const groupPanel =
  '<section id="company" role="region" aria-label="Group" hidden></section>';
