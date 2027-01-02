import { icon } from "./icons.js";
import { lodgePanel } from "./lodge.js";
import { googleMaps } from "./directions.js";
import { contains, feet } from "./geometry.js";
import { liftType, running } from "./lift-card.js";
import { drape, drawnGround, mapLine, traceLine } from "./lines.js";
import { notebook } from "./notes.js";
import { ago } from "./people.js";
import {
  routeStyles,
  routeGroup,
  drawn,
  drawRoutes,
  shown,
  gradeOf,
} from "./routes.js";
import { ribbons } from "./ribbons.js";
import { whereabouts } from "./whereabouts.js";

const placeType = {
  peak: "Peak",
  food: "Food & drink",
  village: "Village",
  station: "Station",
  patrol: "Patrol",
  viewpoint: "Viewpoint",
};
/** Why something is drawn as closed when nobody said that it is closed. */
const waitings = {
  scheduled: "Scheduled to open",
  hold: "On hold",
  partial: "Partly open",
};
const title = (f) =>
  f.name ||
  (f.kind === "cut"
    ? "Unnamed cut"
    : f.area
      ? f.glade
        ? "Unnamed glade"
        : "Unnamed area"
      : "Unnamed trail");
const kind = (f) =>
  ({
    pin: f.feature
      ? (f.personal ? "Personal" : "Community") + " pin · " + f.feature
      : f.personal
        ? "Personal note"
        : f.shared
          ? "Shared note"
          : "Map note",
    lodge: "Lodge",
    lift: "Lift",
    trail: f.halfpipe
      ? "Halfpipe"
      : f.park
        ? "Terrain park"
        : !f.area
          ? "Trail"
          : f.glade
            ? "Glade area"
            : "Ski area",
    place: f.measured ? "Resort summit" : placeType[f.kind],
    village: f.kind,
  })[f.type] ?? routeStyles[routeGroup(f)].label;
const miles = (path) =>
  (
    path
      .slice(1)
      .reduce(
        (sum, [x, z], i) => sum + Math.hypot(x - path[i][0], z - path[i][1]),
        0,
      ) / 1609.34
  ).toFixed(2);
const midpoint = (f) =>
  f.path ? f.path[Math.floor(f.path.length / 2)] : [f.x, f.z];
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
/**
 * Selection, hover cards, search, notes and the drawn lines of the 2D relief. The
 * 3D map, which has a `gl`, paints trails on its snow and status on its lifts.
 */
export function inspection({
  state,
  pack,
  ui,
  read,
  close,
  engine,
  openLink,
  gl,
  enable,
  reveal,
  community,
  village,
}) {
  const { $, signal } = ui,
    { ops, trails, lifts, places, lodges, navigation } = pack,
    offmap = state.offered ? pack.offmap : [],
    { elevation, height, cell } = pack,
    // The summit can join the places only once the terrain is there.
    labels = () => [...lodges, ...places];
  const canvas = $("#map"),
    trace = $("#trace"),
    pen = gl ? null : trace.getContext("2d"),
    pin = $("#cursor"),
    card = node("div", "");
  trace.hidden = !!gl;
  card.id = "feature";
  card.role = "tooltip";
  ui.root.append(card);
  const panel = $("#lodge"),
    lodge = lodgePanel({ panel, link, directions, onClose: () => clear() });
  signal.addEventListener("abort", () => cancelAnimationFrame(raf));
  let distance = 5000,
    extent = { width: 0, height: 0 };
  let current,
    pinned = false,
    place = [0, 0],
    spot, // The place on the map under the ring.
    start,
    raf;
  const projections = new Map();
  const visible = (f) =>
    f.type === "village"
      ? state.layers.village
      : state.shows(f.kind === "track" ? "tracks" : "routes");
  const book = notebook({
    pack,
    ui,
    onSave(f) {
      rebuildMarkers();
      show(f, 0, 0, true);
      engine().update();
      if (f.type === "lodge") panel.scrollTop = panel.scrollHeight;
    },
    community,
  });
  const exits = offmap.filter((f) => f.approximate || f.featured);
  let markers = [],
    /** What the pins say, and the shared notes on the open card. */
    planted = "",
    told = "",
    /** The open card is drawn again, so the camera stays where it is. */
    redrawing = false;
  /** What a marker says, and a line below that if there is one. */
  const words = (f) => [
    f.feature || title(f),
    f.feature
      ? f.freshness
      : f.shared
        ? "@" + f.author + (f.more ? ` +${f.more}` : "")
        : f.type === "village"
          ? f.kind !== f.name && f.kind
          : f.accessLabel,
  ];
  const marksNow = () =>
    JSON.stringify(
      book.pins().map(({ id, name, author, more }) => [id, name, author, more]),
    );
  function rebuildMarkers() {
    const pins = book.pins(),
      town = village?.places ?? [];
    planted = marksNow();
    state.parkPins = pins.filter((p) => p.feature);
    // The 3D map has them as stakes in its snow.
    if (gl) {
      state.stakes = [...pins, ...exits, ...town].map((f) => ({
        f,
        icon: f.featureId,
        words: words(f),
        shows: () => f.type === "pin" || visible(f),
        yields: f.type === "village",
      }));
      return;
    }
    $("#markers").replaceChildren();
    markers = [...pins, ...exits, ...town].map((f) => {
      const btn = node("button", ""),
        [name, below] = words(f);
      btn.append(node("span", name));
      if (below) btn.append(node("small", below));
      btn.hidden = true;
      btn.className =
        { pin: "userPin", village: "townPin" }[f.type] ?? "historicPin";
      if (f.type === "village") {
        btn.dataset.category = f.category;
        btn.insertAdjacentHTML("afterbegin", icon(f.category));
      }
      if (f.feature) {
        btn.classList.add("parkPin");
        btn.insertAdjacentHTML("afterbegin", icon(f.featureId));
        btn.dataset.freshness = f.freshness;
      }
      btn.title = f.type === "offmap" ? "Backcountry · " + f.name : kind(f);
      btn.onpointerenter = (e) => {
        if (!pinned && e.pointerType === "mouse") show(f, ...ui.local(e));
      };
      btn.onpointerleave = () => {
        if (!pinned) clear();
      };
      btn.onclick = (e) => {
        close();
        clear();
        show(f, ...ui.local(e), true);
      };
      $("#markers").append(btn);
      return { f, btn };
    });
  }
  rebuildMarkers();
  /** Put the ring on a place of the map that is at (u, v) on the screen. */
  function mark(place, u, v) {
    if (gl) return engine()?.spot(place);
    pin.style.display = place ? "block" : "none";
    pin.style.left = u + "px";
    pin.style.top = v + "px";
  }
  /** The ring and its hint stay on their place while the map moves. */
  function followSpot(project) {
    if (!spot) return;
    const [x, z] = spot,
      [u, v, behind] = project({ x, y: height(x, z), z, offset: 0 });
    if (!gl) mark(behind ? null : spot, u, v);
    if (!pinned && card.firstChild) position(u, v);
  }
  /** Gives the room that the marks take from names, as [x, y, width]. */
  function placeMarkers(project, sizeOf, width, tall, controls) {
    followSpot(project);
    const occupied = [];
    for (const { f, btn } of markers) {
      const [x, z] = midpoint(f);
      const [u, v, behind] = project({
        x,
        y: height(x, z),
        z,
        offset: f.feature ? 0 : 2,
      });
      const hidden = !!(
        behind ||
        (f.type !== "pin" && !visible(f)) ||
        u < 0 ||
        u > width ||
        v < 55 ||
        v > tall - 115
      );
      if (btn.hidden !== hidden) btn.hidden = hidden;
      if (hidden) continue;
      const [w, high] = sizeOf(btn);
      const left = Math.max(6, Math.min(width - w - 6, u - w / 2));
      if (["exit", "hazard"].includes(f.kind) || f.type === "village") {
        const top = v - high - 15;
        const crowded =
          top < (width < 700 ? 115 : 88) ||
          controls.some(
            (rect) =>
              left < rect.right &&
              left + w > rect.left &&
              top < rect.bottom &&
              v > rect.top,
          ) ||
          occupied.some(
            ([x, y, otherWidth]) =>
              Math.abs(u - x) < (w + otherWidth) / 2 + 5 &&
              Math.abs(v - y) < high + 20,
          );
        btn.style.visibility = crowded ? "hidden" : "";
        if (crowded) continue;
      }
      btn.style.setProperty("--hook", u - left + "px");
      btn.style.transform =
        "translate(" +
        Math.round(left) +
        "px," +
        Math.round(v - high - 15) +
        "px)";
      occupied.push([u, v, w, f]);
    }
    // There can be too many places in town for the names of lodges and peaks.
    return occupied.filter(([, , , f]) => f.type !== "village");
  }
  /** With `shared`, the pin is for a note that everybody can read. */
  function dropMode(on, shared = false) {
    if (on) engine()?.expectStake?.();
    state.dropping = on && (shared ? "shared" : "personal");
    $("#dropHint").hidden = !on;
    $("#drop").setAttribute("aria-pressed", String(on));
    ui.root.classList.toggle("dropping", on);
    $("#dropHint span").textContent = shared
      ? "Tap terrain to pin a shared note"
      : "Tap terrain to place a personal note";
  }
  function startPin(shared) {
    const active = state.dropping !== (shared ? "shared" : "personal");
    close();
    clear();
    dropMode(active, shared);
  }
  $("#placeNote").onclick = $("#drop").onclick = () => startPin(false);
  $("#dropHint button").onclick = () => dropMode(false);

  function link(f, marker = false) {
    const a = node("a", marker ? "" : "Official page ↗");
    if (marker && f.type === "lodge") {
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
      if (f.url) a.href = f.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    if (marker) {
      a.onpointerenter = (e) => {
        if (e.pointerType === "mouse" && !pinned) show(f, ...ui.local(e));
      };
      a.onpointerleave = () => {
        if (!pinned) clear();
      };
      a.onfocus = () => {
        if (!pinned) {
          const b = ui.box(a);
          show(f, b.left, b.top);
        }
      };
      a.onblur = () => {
        if (!pinned) clear();
      };
    }
    a.onclick = (e) => {
      if (
        marker &&
        (f.type === "lodge" || !f.url || e.pointerType === "touch")
      ) {
        e.preventDefault();
        show(f, ...ui.local(e), true);
        return;
      }
      if (openLink) {
        e.preventDefault();
        openLink(f.url);
      }
    };
    return a;
  }
  /** A link to a place in Google Maps, which knows the way there. */
  function directions(f) {
    const a = link({ url: googleMaps(pack.locate(f.x, f.z)) });
    a.textContent = "Open in Google Maps ↗";
    return a;
  }
  function draw() {
    if (gl) return;
    // Everything is drawn in CSS pixels, on as many as the screen has.
    const ratio = extent.width ? trace.width / extent.width : 1;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, trace.width, trace.height);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    const line = projections.get(current);
    drawRoutes(pen, projections, current, state, extent);
    ribbons(pen, projections, state, distance, ratio);
    if (!line || current.type !== "lift") return;
    traceLine(pen, line, extent);
    pen.lineJoin = pen.lineCap = "round";
    pen.strokeStyle = "#192139b5";
    pen.lineWidth = 7;
    pen.stroke();
    pen.strokeStyle = "#ffdc77";
    pen.lineWidth = 3.5;
    pen.stroke();
  }
  // Sample long segments against the ground, also to find them under a pointer.
  const samples = new Map(),
    ground = drawnGround(pack);
  function lay(path) {
    const { points, stops } = drape(path, ground, { apart: 25 });
    return Object.assign(mapLine(points, { covered: true, lies: true }), {
      stops,
    });
  }
  function sample(f) {
    if (!samples.has(f)) {
      const line = lay(f.path);
      if (f.approach) line.approach = lay(f.approach);
      samples.set(f, line);
    }
    return samples.get(f);
  }
  // Only a pointer asks where the lines of the 3D map are, so find them then.
  let late = [],
    find;
  function settle() {
    for (const f of late) {
      const line = sample(f);
      find(line);
      projections.set(f, line);
    }
    late = [];
  }
  /** `fill` finds the points of a line on the screen. */
  function project(fill, range = 5000, w = ui.width(), h = ui.height()) {
    distance = range;
    extent = { width: w, height: h };
    projections.clear();
    find = fill;
    // The 3D map finds its lifts by their models.
    late = [...(state.layers.lifts && !gl ? lifts : []), ...shown(pack, state)];
    if (gl) return;
    const ratio = ui.ratio(),
      across = Math.round(w * ratio),
      down = Math.round(h * ratio);
    if (trace.width !== across || trace.height !== down) {
      trace.width = across;
      trace.height = down;
    }
    settle();
    for (const { approach } of projections.values())
      if (approach) fill(approach);
    draw();
  }
  function select(f) {
    if (current === f) return;
    current = f;
    state.highlight = f;
    engine()?.highlight();
    draw();
  }
  /** On a phone, the readout shows only while it is about a chosen place. */
  const reading = (on) => ui.root.classList.toggle("reading", on);
  function clear() {
    cancelAnimationFrame(raf);
    if (state.dropping) dropMode(false);
    if (pinned) engine()?.inset?.(false);
    pinned = false;
    spot = null;
    mark(null);
    reading(false);
    panel.hidden = true;
    panel.replaceChildren();
    select(null);
    card.replaceChildren();
    canvas.style.cursor = "";
  }
  function focus(f) {
    const [x, z] = midpoint(f);
    if (f.type === "lift") {
      const i = Math.floor(f.path.length / 2),
        [a, b] = f.path[i - 1];
      engine().focus((x + a) / 2, (z + b) / 2, true);
    } else engine().focus(x, z, false);
  }
  /** Buttons that fly to the top, the bottom or all of a line. */
  function actions(f) {
    const row = node("div", "");
    row.className = "actions";
    for (const action of f.area ? ["Full"] : ["Top", "Bottom", "Full"]) {
      const b = node("button", action);
      b.setAttribute("aria-label", action);
      b.setAttribute("aria-keyshortcuts", action[0]);
      b.append(node("kbd", action[0]));
      b.onclick = () => {
        for (const opt of row.children)
          opt.setAttribute("aria-pressed", String(opt === b));
        engine().jump(f, action);
      };
      row.append(b);
    }
    card.append(row);
  }
  /** The day that a report speaks for, which can be an earlier date. */
  function groomedWhen() {
    if (state.previous) return "that day";
    const date = new Date(ops.reportedOn + "T12:00:00Z");
    if (isNaN(date) || ops.reportedOn >= ui.dayOf(new Date())) return "today";
    return (
      "on " +
      date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    );
  }
  /** What is known about the grooming of a run, and from whom. */
  function grooming(f) {
    const known = ops.grooming(f, state.previous);
    if (!known) return null;
    const when = groomedWhen(),
      part =
        known === "typical" && ops.groomedPath(f, state.previous) !== f.path;
    const [text, source] = {
      reported: [
        "Groomed " + when,
        "Resort report" +
          (state.previous
            ? " read that day"
            : ops.reportedOn
              ? ""
              : ", undated"),
      ],
      unlisted: ["Not listed as groomed " + when],
      typical: [
        `Typically groomed${part ? " in part" : ""} (OpenStreetMap)`,
        "Map data, not a report for this day",
      ],
      unknown: ["Grooming not reported"],
    }[known];
    const line = node("p", "");
    line.className = "groom " + known;
    if (source) line.innerHTML = icon("corduroy");
    const words = node("span", text);
    if (source) words.append(" ", node("small", source));
    line.append(words);
    return line;
  }
  function show(f, x, y, lock = false) {
    // The pin of a note about a lift or a run leads to its card.
    if (f?.about && lock) f = f.about;
    pinned = lock;
    place = [x, y];
    if (lock) {
      cancelAnimationFrame(raf);
      panel.hidden = true;
      for (const b of ui.$$("#areas button")) b.removeAttribute("aria-pressed");
    }
    card.classList.toggle("locked", lock);
    if (community && f?.type) told = JSON.stringify(book.sharedAbout(f));
    select(f);
    card.replaceChildren();
    delete card.dataset.statusSource;
    card.scrollTop = 0;
    const row = (tag, s) => card.append(node(tag, s));
    if (lock && gl && (spot || f?.type === "trail")) {
      const row = node("div", ""),
        start = node("button", "Drop in here"),
        gear = node("select", "");
      gear.setAttribute("aria-label", "Equipment");
      gear.append(new Option("Skis"), new Option("Snowboard"));
      const point = spot;
      start.onclick = () =>
        engine().drop(point, gear.selectedIndex === 1, start);
      row.className = "launch";
      row.append(start, gear);
      card.append(row);
    }
    if (!f || typeof f === "string") {
      if (lock) {
        const dismiss = node("button", "×");
        dismiss.setAttribute("aria-label", "Dismiss");
        dismiss.onclick = clear;
        card.prepend(dismiss);
        card.insertBefore(
          node("strong", f || feet(elevation(...spot))),
          dismiss.nextSibling,
        );
        position(x, y);
        return;
      }
      if (!f) return;
      row("span", f);
      position(x, y);
      return;
    }
    read(...midpoint(f), f.elevation_m);
    if (lock) reading(true);
    if (lock && f.type === "lodge") {
      lodge.show(f, state, feet(elevation(f.x, f.z)));
      book.attach(panel, f);
      if (!redrawing) engine().lodge(f);
      return;
    }
    if (lock) {
      const btn = node("button", "×");
      btn.setAttribute("aria-label", "Dismiss");
      btn.onclick = clear;
      card.prepend(btn);
    }
    if (f.type === "corridor") {
      row("small", "Computed terrain corridor (canopy + slope)");
      row("h3", "Computed ski line");
      row(
        "p",
        [
          (f.length_m / 1609.34).toFixed(2) + " mi",
          feet(f.drop_m) + " drop",
          f.slope_deg + "° average",
          f.maxSlope_deg + "° steepest",
        ].join(" · "),
      );
      row("p", Math.round(f.cover * 100) + "% under trees, seen from above");
      const warnings = [
        f.hike && "Reaching the top takes a climb from the lifts.",
        f.approach &&
          `The dotted line is an estimated way up, ${miles(f.approach)} mi long${f.approachMaxSlope_deg ? ` and up to ${f.approachMaxSlope_deg}° steep` : ""}.`,
        f.brook && "It crosses a mapped brook, which can be open.",
        Math.max(f.maxSlope_deg, f.approachMaxSlope_deg ?? 0) >= 30 &&
          "Slopes of 30° and more can avalanche.",
      ].filter(Boolean);
      if (warnings.length) row("p", warnings.join(" "));
      row(
        "p",
        "Not a run, and not patrolled, marked or checked by anyone. Brush, drops and closures do not show from above. Check with ski patrol and the avalanche forecast, carry rescue gear and rely on yourself.",
      );
      if (lock) actions(f);
    } else if (f.type === "offmap" || f.type === "pin") {
      if (lock && ui.width() < 700) engine().inset?.(true, 0.19);
      const label =
        f.type === "pin"
          ? f.coordinates.join(", ")
          : [
              f.accessLabel ||
                (f.area && "Area boundary") ||
                {
                  exit: "Boundary exit",
                  hazard: "Hazard",
                  hike: "Hiking corridor",
                  cut: "Unmaintained",
                  tour: "Ski tour",
                  track: "Access unverified",
                }[f.kind],
              f.approximate && "Approximate",
            ]
              .filter(Boolean)
              .join(" · ");
      row("small", kind(f) + " · " + label);
      row("h3", f.shared ? "@" + f.author : title(f));
      if (f.kind === "track")
        row(
          "p",
          f.access === "private" || f.access === "no"
            ? "Restricted access · Do not enter."
            : "Access may be restricted. A mapped road does not establish a public exit.",
        );
      if (f.area)
        row(
          "p",
          "Mapped perimeter only. This outline does not show a descent.",
        );
      else if (["tour", "hike"].includes(f.kind) && !book.caution(f))
        row(
          "p",
          f.kind === "hike"
            ? "Mapped hiking corridor. Winter use and access are unverified."
            : f.accessLabel
              ? "Mapped corridor. Check current access and conditions."
              : "Mapped touring corridor. Check current access and conditions.",
        );
      const ground = [
        f.maxSlope_deg != null && f.maxSlope_deg + "° max terrain pitch",
        f.nearCliff && "Possible cliff nearby",
      ].filter(Boolean);
      if (ground.length) row("p", ground.join(" · "));
      if (lock) book.attach(card, f);
      else {
        const warning = book.caution(f);
        if (warning) row("p", warning);
        row("em", "Select for notes →");
      }
    } else if (f.type === "person") {
      if (lock && ui.width() < 700) engine().inset?.(true, 0.19);
      row("small", "Friend  /  " + feet(elevation(f.x, f.z)));
      row("h3", f.name);
      const near = whereabouts(pack, f.x, f.z);
      if (near)
        row(
          "p",
          near.away
            ? `Near ${near.name} · ${feet(near.away)} away`
            : "In " + near.name,
        );
      row("p", `${ago(f.seen)} · GPS ±${feet(f.accuracy)}`);
      const fly = node("button", "Fly to friend");
      fly.onclick = () => focus(f);
      card.append(fly);
    } else if (["lodge", "place", "village"].includes(f.type)) {
      const inTown = f.type === "village";
      if (lock && inTown && ui.width() < 700) engine().inset?.(true, 0.19);
      const altitude = f.elevation_m ?? elevation(f.x, f.z);
      row("small", kind(f) + "  /  " + feet(altitude));
      row("h3", f.name);
      for (const text of [f.description, ...(f.facts ?? [])])
        if (text) row("p", text);
      if (lock) {
        const links = node("div", "");
        links.className = "links";
        if (f.url) links.append(link(f));
        // Nobody drives to a peak.
        if (f.kind !== "peak") links.append(directions(f));
        if (inTown) {
          const credit = link({
            url: "https://www.openstreetmap.org/copyright",
          });
          credit.textContent = "© OpenStreetMap contributors";
          credit.className = "credit";
          links.append(credit);
        }
        if (links.firstChild) card.append(links);
      } else if (f.url || f.type !== "place")
        row(
          "em",
          { lodge: "View lodge →", village: "Select for details →" }[f.type] ??
            "Open official page ↗",
        );
    } else {
      const shut = ops.closed(f, state.previous);
      card.dataset.statusSource = ops.source;
      row(
        "small",
        kind(f) +
          (ops.known(state.previous)
            ? "  /  " + (state.previous ? "Previous day" : "Today")
            : ""),
      );
      row("h3", title(f));
      if (f.type === "lift") {
        row("strong", liftType(f));
        if (f.minutes)
          row(
            "p",
            feet(f.rise_m) +
              " rise · " +
              (f.estimated ? "≈ " : "") +
              f.minutes +
              " min ride",
          );
      } else {
        const grade = gradeOf(f);
        const badge = node("strong", grade.symbol + " " + grade.label);
        badge.className = "grade";
        badge.style.background = grade.ink;
        card.append(badge);
        if (f.area)
          row(
            "p",
            "Mapped " +
              (f.glade ? "glade" : "area") +
              " boundary · No mapped centerline",
          );
        else if (f.length_m)
          row(
            "p",
            (f.length_m / 1609.34).toFixed(2) +
              " mi · " +
              feet(f.drop_m) +
              " drop · " +
              f.maxSlope_deg +
              "° max",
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
      const groomed = grooming(f);
      if (groomed) card.append(groomed);
      if (f.park) {
        const counts = ops.parkCounts(f, state.previous);
        if (counts) {
          const labels = {
            total: "feature",
            jumps: "open jump",
            jibs: "open jib",
            rails: "rail",
            halfpipes: "halfpipe",
            superpipes: "superpipe",
          };
          const parts = Object.entries(labels)
            .filter(([key]) => counts[key] != null)
            .map(
              ([key, label]) =>
                counts[key] + " " + label + (counts[key] === 1 ? "" : "s"),
            );
          row("p", "Resort report · " + parts.join(" · "));
        }
        row(
          "p",
          f.halfpipe
            ? "OpenStreetMap halfpipe · Shape and dimensions are illustrative."
            : "OpenStreetMap route · Model counts and positions are illustrative. Pins mark community reports and your personal notes.",
        );
      }
      const told = ops.reported(f, state.previous),
        // Somebody said that it is closed, today or until further notice.
        sure = told || f.retired || f.outOfService;
      const waiting = waitings[ops.state(f, state.previous)];
      const text = f.retired
        ? "Retired · Historical animation"
        : told
          ? shut
            ? (waiting ?? "Closed")
            : running({
                wait: ops.wait(f, state.previous),
                closes: ops.closes(f, state.previous),
              })
          : f.outOfService
            ? "Closed · " + f.outOfService
            : // Where nobody reports, a card has nothing to say about it.
              ops.known(state.previous)
              ? "Status not reported"
              : ops.live && ops.unrecorded(f, state.previous)
                ? "No status for this day"
                : "";
      if (text) {
        const status = node("em", text);
        if (sure) status.className = shut ? "shut" : "open";
        card.append(status);
      }
      if (lock) {
        const hiddenRun = f.type === "trail" && !drawn(f, state);
        if (f.type === "trail" && (!state.layers.trails || hiddenRun)) {
          const revealLine = node(
            "button",
            !hiddenRun
              ? "Show trails"
              : sure && !waiting
                ? "Show closed runs"
                : "Show this run",
          );
          revealLine.onclick = () => {
            reveal(hiddenRun);
            show(f, x, y, true);
          };
          card.append(revealLine);
        }
        actions(f);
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
            ui.width() < 620 ? (ui.width() - card.offsetWidth) / 2 : 26,
          )
        : Math.min(ui.width() - card.offsetWidth - 9, x + 18)) + "px";
    card.style.top =
      (pinned
        ? Math.max(
            8,
            ui.height() - card.offsetHeight - (ui.width() < 880 ? 154 : 157),
          )
        : Math.max(
            9,
            Math.min(
              ui.height() - card.offsetHeight - 9,
              y - card.offsetHeight / 2,
            ),
          )) + "px";
  }
  /** How many pixels off a line still counts as on it. */
  const reach = () => (ui.width() < 600 ? 13 : 8);
  /** What is under a pointer, with the place on the map and the 3D lift there. */
  function nearest(x, y, hit, lift) {
    settle();
    let best = reach(),
      found = null;
    for (const [f, { count, screen, hidden }] of projections) {
      for (let i = 1; i < count; i++) {
        const a = screen[i * 2 - 2],
          b = screen[i * 2 - 1],
          u = screen[i * 2],
          v = screen[i * 2 + 1];
        if (
          hidden[i - 1] ||
          hidden[i] ||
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
    const over = lift && lift.apart <= best;
    if (over) found = lift.lift;
    // The name of a place counts for the ground around it, not for a lift there.
    if (hit && state.layers.places && !(over && lift.direct)) {
      const place = labels().find(
        (l) => Math.hypot(l.x - hit[0], l.z - hit[1]) < 27,
      );
      if (place) return place;
    }
    if (found?.type === "cutback")
      return "Cut-back line · Below it, the way out is a climb";
    if (found) return found;
    if (hit && state.layers.steepness) {
      const k = pack.flags[cell(...hit)];
      if (k)
        return k & 8
          ? "Lidar cliff candidate"
          : k & 4
            ? "Convex rollover"
            : k & 2
              ? "Over 38°"
              : "Over 32°";
    }
    if (hit && navigation && state.shows("zones")) {
      const { zone } = navigation.at(...hit);
      if (zone === "hike-in")
        return "Hike in · No lift glides here, but you can glide out";
      if (zone !== "clear") return "Hike out · No glide back to a lift";
    }
    if (hit)
      for (const f of projections.keys())
        if (f.type === "trail" && f.area && contains(hit, f.path)) return f;
  }
  /** The feature of a stake, or else the lift and the place, under a pointer. */
  function under(e) {
    const [x, y] = ui.local(e),
      stake = engine().stake?.(x, y, e.pointerType === "touch" ? 14 : 4);
    if (stake) return { stake };
    return { hit: engine().pick(x, y), lift: engine().lift?.(x, y, reach()) };
  }
  function inspect(e, lock, { stake, hit, lift } = under(e)) {
    const [x, y] = ui.local(e);
    if (stake) {
      spot = null;
      mark(null);
      canvas.style.cursor = "pointer";
      show(stake, x, y, lock);
      return;
    }
    const f = nearest(x, y, hit, lift);
    spot = hit;
    mark(hit, x, y);
    canvas.style.cursor = f ? "pointer" : "";
    show(f, x, y, lock && ((gl && !!hit) || (!!f && typeof f !== "string")));
    if (hit) {
      read(...hit);
      reading(true);
    }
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
    raf = requestAnimationFrame(() => engine() && inspect(e, false));
  });
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !pinned ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        ui.typing(e) ||
        !ui.listening()
      )
        return;
      const k = e.key.toUpperCase();
      if (["T", "B", "F"].includes(k))
        card.querySelector('[aria-keyshortcuts="' + k + '"]')?.click();
    },
    { signal },
  );
  canvas.addEventListener("pointerdown", (e) => {
    if ((!pinned || !current?.type) && !state.dropping) clear();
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
        const hit = engine().pick(...ui.local(e));
        if (hit) {
          const shared = state.dropping === "shared";
          dropMode(false);
          if (shared)
            community.compose(
              { targetType: "pin", coordinates: pack.locate(...hit) },
              community.state().day ?? ui.dayOf(new Date()),
            );
          else book.drop(hit);
        } else
          $("#dropHint span").textContent = "Choose a point on the terrain";
      } else {
        // A card can have moved the picture, and closing it moves the camera back
        // before the next picture. The pointer is about this one.
        const found = engine() && under(e);
        clear();
        if (found) inspect(e, true, found);
      }
    }
    start = null;
  });
  canvas.addEventListener("pointerleave", (e) => {
    // A finger leaves after every tap, and what it found should stay.
    if (e.pointerType === "touch") return;
    if (!pinned && !state.dropping) clear();
  });
  canvas.addEventListener("wheel", () => {
    if ((!pinned || !current?.type) && !state.dropping) clear();
  });
  const search = $("#search input"),
    results = $("#results");
  /** Fly to a feature and pin its card, switching on its layer if needed. */
  function open(f) {
    if (f.about) f = f.about;
    if (["offmap", "corridor"].includes(f.type) && !state.offered) return false;
    close();
    if (
      (["offmap", "village"].includes(f.type) && !visible(f)) ||
      (f.type === "corridor" && !state.shows("corridors"))
    )
      enable(f);
    if (gl && f.park && !f.area) engine().jump(f, "Park");
    else if (f.type !== "lodge") focus(f);
    spot = null;
    show(f, 0, 0, true);
    return true;
  }
  function list() {
    const query = search.value.toLowerCase().trim().replaceAll("–", "-");
    const matches = (name) =>
      name.toLowerCase().replaceAll("–", "-").includes(query);
    // Those whose own words match come before those of the same category.
    const town = (village?.places ?? []).toSorted(
      (a, b) => [b.name, b.kind].some(matches) - [a.name, a.kind].some(matches),
    );
    const items = [
      ...places.filter((p) => p.kind === "patrol"),
      ...labels().filter((l) => l.kind !== "patrol"),
      ...lifts,
      ...trails.filter((t) => t.name || t.park),
      // A note about a lift or a run is found with that.
      ...book.pins().filter((p) => !p.about),
      ...offmap.filter((f) => visible(f) || query),
      ...town,
    ].filter((f) =>
      [
        title(f),
        ...(f.park || f.feature ? [kind(f)] : []),
        ...(f.aliases ?? []),
      ].some(matches),
    );
    results.replaceChildren();
    for (const f of items) {
      const b = node("button", title(f));
      b.append(
        node(
          "span",
          kind(f) +
            (["trail", "lift"].includes(f.type) && ops.closed(f, state.previous)
              ? " · " +
                (f.retired
                  ? "Retired"
                  : (waitings[ops.state(f, state.previous)] ??
                    (f.outOfService || ops.reported(f, state.previous)
                      ? "Closed"
                      : "Not reported")))
              : ""),
        ),
      );
      b.onclick = () => open(f);
      results.append(b);
    }
    if (!items.length) results.textContent = "No matches";
    if (village?.ready && !town.length)
      results.append(node("p", village.message));
    if (!village || village.ready) return;
    const more = node("button", "Load village places");
    more.append(
      node("span", village.message || "Parking, shuttles, shops and food"),
    );
    more.disabled = village.busy;
    more.onclick = village.ask;
    results.append(more);
  }
  search.oninput = list;
  /** Draws the open card anew. The keyboard gets its place back. */
  function again(f) {
    const host = f.type === "lodge" ? panel : card,
      buttons = () => [...host.querySelectorAll("button")],
      held = buttons().findIndex((b) => b.matches(":focus")),
      { scrollTop } = host;
    redrawing = true;
    show(f, ...place, pinned);
    redrawing = false;
    host.scrollTop = scrollTop;
    buttons()[held]?.focus({ preventScroll: true });
  }
  return {
    clear,
    open,
    show,
    hover(f, e) {
      if (!pinned) show(f, ...ui.local(e));
    },
    leave() {
      if (!pinned) clear();
    },
    project,
    markers: placeMarkers,
    link,
    refreshSearch: list,
    /** Brings the marks and the search up to date with the places in town. */
    townChanged() {
      if (village.ready) rebuildMarkers();
      if ($("#search").hidden) return;
      const held = results.querySelector(":focus");
      list();
      // The button that had the keyboard is gone.
      if (held) search.focus({ preventScroll: true });
    },
    groomedWhen,
    /** Draw the card of a trail, lift or friend again after a change. */
    refresh() {
      if (["trail", "lift", "person"].includes(current?.type)) again(current);
    },
    /** What the open card is about. */
    showing: () => current,
    /** Notes from one day. `show` opens what a note is about, if it is there. */
    notesFrom: (day) =>
      book.written(day).map(({ target, title, body, scope }) => ({
        title,
        body,
        scope,
        show: target && (() => open(target)),
      })),
    written: book.written,
    notePin: (id) => book.pins().find((p) => p.id === id),
    drop: () => startPin(false),
    pin: () => startPin(true),
    /** Brings pins and the open card up to date after the shared notes changed. */
    sync() {
      if (marksNow() !== planted) {
        rebuildMarkers();
        engine()?.update();
      }
      if (!pinned || !current) return;
      const said = JSON.stringify(book.sharedAbout(current));
      if (said === told) return;
      if (current.shared && said === "[]") return clear();
      again(
        current.type === "pin"
          ? book.pins().find((p) => p.id === current.id)
          : current,
      );
    },
    find() {
      search.value = "";
      list();
      search.focus({ preventScroll: true });
    },
  };
}
