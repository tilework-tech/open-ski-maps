import { osm, elevation, height, cell, flags } from "./data";
import { isLodge, showLodge } from "./lodge";
import { mountain } from "./data";
import { notebook } from "./notes";
import {
  routeStyles,
  routeGroup,
  routeIndex,
  drawRoutes,
  gradeOf,
} from "./routes";
import { ribbons } from "./ribbons";
import { closed, statusSource, wait, trailVisible } from "./status";
const $ = (s) => document.querySelector(s);
const feet = (m) => Math.round(m * 3.28084).toLocaleString("en-US") + " ft";
function liftDescription(f) {
  if (f.mixed)
    return f.seats + "-seat chairs · " + f.mixed.cabinSeats + "-rider cabins";
  const labels = {
    gondola: f.transfer ? "Transfer gondola" : "Gondola",
    cable_car: "Aerial tramway",
    tramway: "Aerial tramway",
    surface: "Surface lift",
    platter: "Poma",
    magic_carpet: "Carpet",
    rope_tow: "Rope tow",
    "t-bar": "T-bar",
    "j-bar": "J-bar",
  };
  const hood = { orange: "Orange", yellow: "Yellow", red: "Red", smoke: "Smoked", blue: "Blue" };
  const style = f.bubble
    ? (hood[f.bubble] ?? "Blue") + " bubble chair"
    : f.detachable == null
      ? "Chairlift"
      : f.detachable
        ? "Detachable chairlift"
        : "Fixed-grip chairlift";
  return (
    (labels[f.type] ?? style) +
    " · " +
    f.seats +
    " rider" +
    (f.seats === 1 ? "" : "s")
  );
}
const title = (f) =>
  f.name === "Unnamed former cut" ? "Unnamed cut" : f.name || "Unnamed trail";
const kind = (f) =>
  f.pin
    ? "Map note"
    : f.layer
      ? routeStyles[routeGroup(f)].label
      : f.url
        ? f.peak
          ? f.landing ? "Lift landing" : "Peak"
          : "Place"
        : f.seats
          ? "Lift"
          : "Trail";
const midpoint = (f) => (f.p ? f.p[Math.floor(f.p.length / 2)] : [f.x, f.z]);
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
export function inspection({
  state,
  read,
  close,
  engine,
  nori,
  labels,
  aid,
  gl,
  enable,
  reveal,
}) {
  const canvas = $("#map"),
    trace = $("#trace"),
    pen = trace.getContext("2d"),
    pin = $("#cursor"),
    card = node("div", "");
  card.id = "feature";
  card.role = "tooltip";
  canvas.parentElement.after(card);
  state.signal.addEventListener("abort", () => cancelAnimationFrame(raf));
  const panel = $("#lodge");
  let distance = 5000;
  let current,
    pinned = false,
    start,
    raf;
  const projections = new Map();
  const visible = (f) => state.layers[routeIndex(f)];
  const book = notebook((f) => {
    rebuildMarkers();
    show(f, 0, 0, true);
    engine().update();
    if (isLodge(f))
      panel.querySelector(".beta").scrollIntoView({ block: "nearest" });
  });
  let markers = [];
  function rebuildMarkers() {
    $("#markers").replaceChildren();
    markers = [
      ...book.pins(),
      ...osm.offmap.filter(
        (f) => f.approximate || mountain.featuredWays?.includes(f.id),
      ),
    ].map((f) => {
      const btn = node("button", "");
      btn.append(node("span", f.name));
      if (!f.pin) {
        const risk = mountain.accessLabels?.[f.id];
        if (risk) btn.append(node("small", risk));
      }
      btn.hidden = true;
      btn.className = f.pin ? "userPin" : "historicPin";
      btn.title = f.pin ? "Map note" : "Backcountry · " + f.name;
      btn.onpointerenter = (e) => {
        if (!pinned && e.pointerType === "mouse") show(f, e.clientX, e.clientY);
      };
      btn.onpointerleave = () => {
        if (!pinned) clear();
      };
      btn.onclick = (e) => {
        close();
        clear();
        show(f, e.clientX, e.clientY, true);
      };
      $("#markers").append(btn);
      return { f, btn };
    });
  }
  rebuildMarkers();
  function placeMarkers(project) {
    const occupied = [];
    for (const { f, btn } of markers) {
      const [x, z] = midpoint(f);
      const [u, v, behind] = project({ x, y: height(x, z), z, offset: 2 });
      btn.hidden = !!(
        behind ||
        (f.layer && !visible(f)) ||
        u < 0 ||
        u > innerWidth ||
        v < 55 ||
        v > innerHeight - 115
      );
      if (btn.hidden) continue;
      const w = btn.offsetWidth;
      const left = Math.max(6, Math.min(innerWidth - w - 6, u - w / 2));
      btn.style.setProperty("--hook", u - left + "px");
      btn.style.transform =
        "translate(" +
        Math.round(left) +
        "px," +
        Math.round(v - btn.offsetHeight - 15) +
        "px)";
      occupied.push([u, v, w]);
    }
    return occupied;
  }
  function dropMode(on) {
    state.dropping = on;
    $("#dropHint").hidden = !on;
    $("#drop").setAttribute("aria-pressed", String(on));
    document.body.classList.toggle("dropping", on);
    $("#dropHint span").textContent = "Tap terrain to place a note";
  }
  $("#placeNote").onclick = $("#drop").onclick = () => {
    const active = !state.dropping;
    close();
    clear();
    dropMode(active);
  };
  $("#dropHint button").onclick = () => dropMode(false);

  function link(f, marker = false) {
    const a = node("a", marker ? "" : "Official page ↗");
    if (marker && isLodge(f)) {
      a.role = "button";
      a.tabIndex = 0;
      a.setAttribute("aria-haspopup", "dialog");
      a.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          a.click();
        }
      };
    } else {
      a.href = f.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    if (marker) {
      a.onpointerenter = (e) => {
        if (e.pointerType === "mouse" && !pinned) show(f, e.clientX, e.clientY);
      };
      a.onpointerleave = () => {
        if (!pinned) clear();
      };
      a.onfocus = () => {
        if (!pinned) {
          const b = a.getBoundingClientRect();
          show(f, b.left, b.top);
        }
      };
      a.onblur = () => {
        if (!pinned) clear();
      };
    }
    a.onclick = (e) => {
      if (marker && (isLodge(f) || e.pointerType === "touch")) {
        e.preventDefault();
        show(f, e.clientX, e.clientY, true);
        return;
      }
      if (nori) {
        e.preventDefault();
        nori.open(f.url);
      }
    };
    return a;
  }
  function draw() {
    pen.clearRect(0, 0, trace.width, trace.height);
    const points = projections.get(current);
    trace.hidden = false;
    drawRoutes(pen, projections, current, state);
    ribbons(pen, projections, state, distance);
    if (!points || !current.seats || gl) return;
    pen.beginPath();
    let first = true;
    for (const [x, y, behind] of points) {
      if (behind) {
        first = true;
        continue;
      }
      if (first) pen.moveTo(x, y);
      else pen.lineTo(x, y);
      first = false;
    }
    pen.lineJoin = pen.lineCap = "round";
    pen.strokeStyle = "#192139b5";
    pen.lineWidth = 7;
    pen.stroke();
    pen.strokeStyle = "#ffdc77";
    pen.lineWidth = 3.5;
    pen.stroke();
  }
  // Sample long segments against the DEM once for both linework and picking.
  const samples = new Map();
  function sample(f) {
    if (samples.has(f)) return samples.get(f);
    const points = [];
    const add = (x, z) =>
      points.push({ x, y: height(x, z), z, offset: 2, terrainCheck: true });
    f.p.forEach(([x, z], i) => {
      if (i) {
        const [a, b] = f.p[i - 1],
          n = Math.ceil(Math.hypot(x - a, z - b) / 25);
        for (let j = 1; j < n; j++)
          add(a + ((x - a) * j) / n, b + ((z - b) * j) / n);
      }
      add(x, z);
    });
    samples.set(f, points);
    return points;
  }
  function project(fn, paths, range = 5000) {
    distance = range;
    if (trace.width !== innerWidth || trace.height !== innerHeight) {
      trace.width = innerWidth;
      trace.height = innerHeight;
    }
    projections.clear();
    for (const f of [
      ...(state.layers[0]
        ? osm.trails.filter((t) =>
            trailVisible(t, state.previous, state.layers[7]),
          )
        : []),
      ...(state.layers[1] ? osm.lifts : []),
      ...osm.offmap.filter(visible),
    ]) {
      const line = f.seats && paths?.find((l) => l.lift === f);
      const points = line
        ? line.points.map(({ x, y, z }) => fn({ x, y, z, offset: -6 }))
        : sample(f).map(fn);
      projections.set(f, points);
    }
    draw();
  }
  function select(f) {
    if (current === f) return;
    current = f;
    state.highlight = f;
    engine()?.updateLifts();
    draw();
  }
  function clear() {
    cancelAnimationFrame(raf);
    if (state.dropping) dropMode(false);
    if (pinned) engine()?.inset?.(false);
    pinned = false;
    panel.hidden = true;
    panel.replaceChildren();
    select(null);
    card.replaceChildren();
    pin.style.display = "none";
    canvas.style.cursor = "";
  }
  function focus(f) {
    const [x, z] = midpoint(f);
    if (f.seats) {
      const i = Math.floor(f.p.length / 2),
        [a, b] = f.p[i - 1];
      engine().focus((x + a) / 2, (z + b) / 2, true);
    } else engine().focus(x, z, false);
  }
  function show(f, x, y, lock = false) {
    pinned = lock;
    if (lock) {
      cancelAnimationFrame(raf);
      panel.hidden = true;
      for (const b of document.querySelectorAll("#areas button"))
        b.removeAttribute("aria-pressed");
    }
    card.classList.toggle("locked", lock);
    select(f);
    card.replaceChildren();
    delete card.dataset.statusSource;
    card.scrollTop = 0;
    const row = (tag, s) => card.append(node(tag, s));
    if (!f) return;
    if (typeof f === "string") {
      row("span", f);
      position(x, y);
      return;
    }
    read(...midpoint(f));
    if (lock && isLodge(f)) {
      showLodge(panel, f, state, feet(elevation(f.x, f.z)), link(f), clear);
      book.attach(panel, f);
      engine().lodge(f);
      return;
    }
    if (lock) {
      const btn = node("button", "×");
      btn.setAttribute("aria-label", "Dismiss");
      btn.onclick = clear;
      card.append(btn);
    }
    if (f.layer || f.pin) {
      if (lock && innerWidth < 700) engine().inset?.(true, 0.19);
      const label = f.boundary ? "Area boundary" : f.approximate
        ? "Closed year-round · Approximate"
        : f.pin
          ? f.coordinates.join(", ")
          : f.hiking
            ? "Hiking corridor"
            : f.layer === "former"
              ? "Unmaintained"
              : f.layer === "tour"
                ? "Ski tour"
                : "Access unverified";
      row("small", kind(f) + " · " + label);
      row("h3", title(f));
      if (f.layer === "tracks")
        row(
          "p",
          f.access === "private" || f.access === "no"
            ? "Restricted access · Do not enter."
            : "Access may be restricted. A mapped road does not establish a public exit.",
        );
      if (f.layer === "tour")
        row(
          "p",
          ["private", "no"].includes(f.access)
            ? "Restricted access · Do not enter."
            : f.boundary ? "Mapped perimeter only. This outline does not show a descent." : f.hiking
              ? "Mapped hiking corridor. Winter use and access are unverified."
              : "Mapped touring corridor. Check current access and conditions.",
        );
      if (lock) book.attach(card, f);
      else {
        const warning = book.caution(f);
        if (warning) row("p", warning);
        row("em", "Select for notes →");
      }
    } else if (f.url) {
      row(
        "small",
        (f === aid ? "Patrol" : kind(f)) + "  /  " + feet(elevation(f.x, f.z)),
      );
      row("h3", f.name);
      row("p", f.description);
      if (lock) card.append(link(f));
      else
        row(
          "em",
          isLodge(f) ? "View lodge & activity →" : "Open official page ↗",
        );
    } else {
      const shut = closed(f, state.previous);
      card.dataset.statusSource = statusSource;
      row(
        "small",
        kind(f) + "  /  " + (state.previous ? "Previous day" : "Today"),
      );
      row("h3", title(f));
      if (f.seats) {
        row("strong", liftDescription(f));
        row(
          "p",
          feet(f.rise) +
            " rise · " +
            (f.estimated ? "≈ " : "") +
            f.minutes +
            " min ride",
        );
        if (!shut)
          row("p", "Illustrative wait · " + wait(f, state.previous) + " min");
      } else {
        const grade = gradeOf(f);
        const badge = node(
          "strong",
          grade.symbol + " " + (f.localGrade || grade.label),
        );
        badge.className = "grade";
        badge.style.background = grade.ink;
        card.append(badge);
        row(
          "p",
          f.area
            ? "Mapped glade boundary · No surveyed centerline"
            : (f.length / 1609.34).toFixed(2) +
                " mi · " +
                feet(f.drop) +
                " drop · " +
                f.max +
                "° max",
        );
        if (f.steep || f.cliff)
          row(
            "p",
            [
              f.steep === 2 ? "Over 38°" : f.steep ? "Over 32°" : "",
              f.cliff ? "Lidar cliff candidate" : "",
            ]
              .filter(Boolean)
              .join(" · ") + " · Terrain estimate",
          );
        if (f.glade) {
          const tag = node("strong", "Glade");
          tag.className = "tag";
          badge.after(tag);
        }
        if (f.lit) {
          const tag = node("strong", "Night skiing");
          tag.className = "tag";
          badge.after(tag);
        }
      }
      const status = node(
        "em",
        f.historical ? "Retired · Historical animation" : (shut ? "Closed" : "Open") + " · Illustrative status",
      );
      status.className = shut ? "shut" : "open";
      card.append(status);
      if (lock) {
        if (!f.seats && (!state.layers[0] || (shut && !state.layers[7]))) {
          const revealLine = node(
            "button",
            shut ? "Show closed runs" : "Show trails",
          );
          revealLine.onclick = () => {
            reveal(shut);
            show(f, x, y, true);
          };
          card.append(revealLine);
        }
        const actions = node("div", "");
        actions.className = "actions";
        for (const action of f.area ? ["Full"] : ["Top", "Bottom", "Full"]) {
          const b = node("button", action);
          b.setAttribute("aria-label", action);
          b.setAttribute("aria-keyshortcuts", action[0]);
          b.append(node("kbd", action[0]));
          b.onclick = () => {
            for (const opt of actions.children)
              opt.setAttribute("aria-pressed", String(opt === b));
            engine().jump(f, action);
          };
          actions.append(b);
        }
        card.append(actions);
        book.attach(card, f);
      }
    }
    position(x, y);
  }
  function position(x, y) {
    card.style.left =
      (pinned
        ? Math.max(
            12,
            innerWidth < 620 ? (innerWidth - card.offsetWidth) / 2 : 26,
          )
        : Math.min(innerWidth - card.offsetWidth - 9, x + 18)) + "px";
    card.style.top =
      (pinned
        ? Math.max(
            8,
            innerHeight - card.offsetHeight - (innerWidth < 880 ? 154 : 157),
          )
        : Math.max(
            9,
            Math.min(
              innerHeight - card.offsetHeight - 9,
              y - card.offsetHeight / 2,
            ),
          )) + "px";
  }
  function nearest(x, y, hit) {
    let best = innerWidth < 600 ? 13 : 8,
      found = null;
    for (const [f, points] of projections) {
      for (let i = 1; i < points.length; i++) {
        const [a, b, behind] = points[i - 1],
          [u, v, hidden] = points[i];
        if (
          behind ||
          hidden ||
          x < Math.min(a, u) - best ||
          x > Math.max(a, u) + best ||
          y < Math.min(b, v) - best ||
          y > Math.max(b, v) + best
        )
          continue;
        const dx = u - a,
          dy = v - b,
          t = Math.max(
            0,
            Math.min(
              1,
              ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1),
            ),
          );
        const d = Math.hypot(x - a - dx * t, y - b - dy * t);
        if (d < best) {
          found = f;
          best = d;
        }
      }
    }
    if (hit && state.layers[4]) {
      const place = labels.find(
        (l) => Math.hypot(l.x - hit[0], l.z - hit[1]) < 27,
      );
      if (place) return place;
    }
    if (found) return found;
    if (hit && state.layers[3]) {
      const k = flags[cell(...hit)];
      if (k)
        return k & 8
          ? "Lidar cliff candidate"
          : k & 4
            ? "Convex rollover"
            : k & 2
              ? "Over 38°"
              : "Over 32°";
    }
  }
  function inspect(e, lock) {
    if (!engine()) return;
    const x = e.clientX,
      y = e.clientY,
      hit = engine().pick(x, y);
    const f = nearest(x, y, hit);
    pin.style.display = hit ? "block" : "none";
    pin.style.left = x + "px";
    pin.style.top = y + "px";
    canvas.style.cursor = f ? "pointer" : "";
    show(f, x, y, lock && !!f && typeof f !== "string");
    if (hit) read(...hit);
  }
  canvas.addEventListener("pointermove", (e) => {
    if (
      $("#editor").open ||
      state.dropping ||
      e.buttons ||
      e.pointerType !== "mouse" ||
      pinned
    )
      return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => inspect(e, false));
  });
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !pinned ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target.matches("input,textarea,select,[contenteditable]")
      )
        return;
      const k = e.key.toUpperCase();
      if (["T", "B", "F"].includes(k))
        card.querySelector('[aria-keyshortcuts="' + k + '"]')?.click();
    },
    { signal: state.signal },
  );
  canvas.addEventListener("pointerdown", (e) => {
    if (!pinned && !state.dropping) clear();
    start = e;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (
      start &&
      e.button === 0 &&
      start.pointerId === e.pointerId &&
      e.isPrimary &&
      Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 6
    ) {
      if (state.dropping) {
        const hit = engine().pick(e.clientX, e.clientY);
        if (hit) {
          dropMode(false);
          book.drop(hit);
        } else
          $("#dropHint span").textContent = "Choose a point on the terrain";
      } else {
        clear();
        inspect(e, true);
      }
    }
    start = null;
  });
  canvas.addEventListener("pointerleave", () => {
    if (!pinned && !state.dropping) clear();
  });
  canvas.addEventListener("wheel", () => {
    if (!pinned && !state.dropping) clear();
  });
  const search = $("#search input"),
    results = $("#results");
  const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  function list() {
    const query = search.value.toLowerCase().trim();
    const items = [
      ...(aid ? [aid] : []),
      ...labels,
      ...osm.lifts,
      ...osm.trails.filter((t) => t.name),
      ...book.pins(),
      ...osm.offmap.filter((f) => visible(f) || query),
    ].filter((f) =>
      [title(f), ...(f.aliases || [])].some((name) =>
        normalize(name).includes(normalize(query)),
      ),
    );
    results.replaceChildren();
    for (const f of items) {
      const b = node("button", title(f));
      b.append(
        node(
          "span",
          kind(f) +
            (f.p && !f.layer && closed(f, state.previous) ? " · Closed" : ""),
        ),
      );
      b.onclick = () => {
        close();
        if (f.layer && !visible(f)) enable(f);
        if (!isLodge(f)) focus(f);
        show(f, 0, 0, true);
      };
      results.append(b);
    }
    if (!items.length) results.textContent = "No matches";
  }
  search.oninput = list;
  return {
    clear,
    show,
    hover(f, e) {
      if (!pinned) show(f, e.clientX, e.clientY);
    },
    leave() {
      if (!pinned) clear();
    },
    project,
    markers: placeMarkers,
    link,
    refreshSearch: list,
    find() {
      search.value = "";
      list();
      search.focus();
    },
  };
}
