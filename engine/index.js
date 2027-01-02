import "./fonts.css";
import css from "./style.css?inline";
import { fetchForecast, forecastAt } from "./avalanche.js";
import { loadSprays } from "./astra/boughs.js";
import { preparer } from "./background.js";
import { conditions as weatherFor } from "./conditions.js";
import { forecastCard } from "./forecast-card.js";
import { feet } from "./geometry.js";
import { hud, shareTouches } from "./hud.js";
import { icon } from "./icons.js";
import { inspection } from "./inspect.js";
import { tracker, visitor } from "./location.js";
import { people } from "./people.js";
import {
  EXAGGERATION,
  loadPack,
  outlinePack,
  packFiles,
  readFiles,
  usableWeather,
} from "./pack.js";
import { random } from "./random.js";
import {
  drawn as onMap,
  gladeStyle,
  grades,
  marked,
  ribStyle,
  routeGroup,
  routeStyles,
} from "./routes.js";
import { communityPanel } from "./community.js";
import { offlineControl } from "./offline.js";
import { navigationBar, navigationParts, wayOut } from "./sidecountry.js";
import { weatherReport } from "./report.js";
import { bareSlopes } from "./snowpack.js";
import { software } from "./software.js";
import { maskFormat } from "./terrain.js";
import { MARKS, timeline } from "./timeline.js";
import { treeline } from "./treeline.js";
import { createUi } from "./ui.js";
import { villageLayer } from "./village.js";
import { roomy, world } from "./world.js";

export { loadPack, packFiles };

// A host, a test or a screenshot may fix the light and the sky with `set`.
// Visitors see the real ones.
const times = [
  "Live",
  "Morning",
  "Midday",
  "Golden Hour",
  "Alpenglow",
  "Night",
];
/** The minutes after midnight that each of them stands for. */
const clocks = {
  Morning: MARKS[0].minutes,
  Midday: MARKS[1].minutes,
  "Golden Hour": MARKS[2].minutes,
  Alpenglow: 990,
  Night: MARKS[3].minutes,
};
const weathers = ["Live", "Clear", "Overcast", "Snow", "Rain", "Fog"];
const layerNames = {
  trails: "Trails",
  closed: "All trail lines (incl. closed)",
  lifts: "Lifts",
  trees: "Tree Cover",
  steepness: "Steepness Warning",
  contours: "Contour lines",
  treeline: "Treeline",
  places: "Lodges/POIs",
  village: "Village",
  water: "Rivers",
  weather: "Weather",
};
const defaults = {
  trails: true,
  closed: false,
  groomed: false,
  lifts: true,
  trees: true,
  steepness: false,
  contours: true,
  treeline: false,
  places: true,
  // The host gets these from elsewhere, which costs a request.
  village: false,
  water: true,
  weather: true,
  // Backcountry is one view. What it holds shows only while it is on.
  backcountry: false,
  routes: true,
  zones: true,
  corridors: true,
  density: true,
  // There can be hundreds, so they wait until somebody asks for them.
  tracks: false,
};

/** The layers that only Backcountry shows. */
const PARTS = ["routes", "zones", "corridors", "density", "tracks"];

/** Where the label of the summit may stand, from its middle to either end. */
const SLIDES = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1];

/** How long live weather and avalanche forecasts stand before the next look. */
const REFRESH = 900000;
const DAY = 24 * 3600000;
/** Rock that shows this many degrees earlier or later looks different. */
const VISIBLE = 0.5;

/**
 * Draw one mountain in `container`, which needs a height. `source` is a pack
 * folder URL, its mountain.json URL, or a pack object.
 *
 * Returns at once: { ready, destroy, select, camera, set }. `ready` resolves to
 * the decoded pack, or rejects after showing the reason in the container.
 */
export function mountSkiMap(container, source, options = {}) {
  const controller = new AbortController(),
    { signal } = controller;
  // Filled while the map is built, so a failure halfway also releases all.
  const cleanups = [];
  let ui,
    map = null;
  function release() {
    map = null;
    controller.abort();
    for (const clean of cleanups.splice(0).reverse()) clean();
  }
  function destroy() {
    release();
    ui.host.remove();
  }
  options.signal?.addEventListener("abort", destroy, { once: true });
  ui = createUi(container, css, signal);
  ui.root.innerHTML = '<div id="load" role="status">Loading map…</div>';
  const ready = (async () => {
    if (options.signal?.aborted) destroy();
    signal.throwIfAborted();
    try {
      const prepare = preparer(signal),
        files = readFiles(source, { signal, fetch: options.fetch });
      // Its failure is reported below, after the steps in between.
      files.catch(() => {});
      // Let the loading message paint. Then start the GPU while files arrive.
      await new Promise((r) => setTimeout(r, 30));
      signal.throwIfAborted();
      const canvas = document.createElement("canvas"),
        gl =
          options.renderer === "2d"
            ? null
            : canvas.getContext("webgl2", {
                alpha: false,
                antialias: roomy,
                // Keeps the glow along lit runs even where they meet.
                stencil: true,
              });
      // Covers a failure before the renderer exists to clean up after itself.
      if (gl) {
        // Without this, a browser that drops the context while files load never
        // gives it back.
        canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
        cleanups.push(() => {
          if (!gl.isContextLost())
            gl.getExtension("WEBGL_lose_context")?.loseContext();
        });
      }
      const sprays = gl && loadSprays(),
        raw = await files,
        { pack, fill } = outlinePack(raw);
      let known;
      const early = new Promise((r) => (known = r)),
        preparing = prepare(
          raw,
          gl && { mask: maskFormat(gl) },
          (grids, water) => {
            fill(grids);
            known(water);
          },
        ).then(async ({ grids, land }) => {
          fill(grids);
          if (gl) land.forest.sprays = await sprays;
          return land;
        });
      // The heights and the water come long before the rest, unless the page does
      // the work.
      preparing.water = Promise.race([early, preparing.then((l) => l?.water)]);
      preparing.water.catch(() => {});
      // The controls are built under the loading cover in the meantime.
      preparing.catch(() => {});
      map = await draw(pack, preparing, { canvas, gl }, ui, options, cleanups);
      return pack;
    } catch (error) {
      if (!signal.aborted) {
        release();
        const message = document.createElement("div");
        message.id = "load";
        message.role = "alert";
        message.textContent = "This map could not load. " + error.message;
        ui.root.replaceChildren(message);
      }
      throw error;
    }
  })();
  // A caller that only destroys the map should not see an unhandled rejection.
  ready.catch(() => {});
  return {
    ready,
    destroy,
    /** Pin a trail, lift, lodge, place or off-map feature by its pack ID, or a shared note by its own. */
    select: (id) => map?.select(id) ?? false,
    /** Fly to a camera view by index or name. */
    camera: (view) => map?.camera(view) ?? false,
    /**
     * Change { previous, minutes, layers: { name: boolean } }. `minutes` is the
     * time on the previous day. For tests and pictures, `time` and `weather`
     * replace the real light and sky until the visitor chooses a day.
     */
    set: (change) => map?.set(change),
    /**
     * Show live lift and trail status, as docs/live-feeds.md describes it. Null
     * says that there is none. That, and status that is malformed or old, leaves
     * a map without any. `how.saved` says that the host kept it from an earlier
     * request. Returns whether the map shows live status.
     */
    operations: (live, how) => map?.operations(live, how) ?? false,
  };
}

/**
 * Wait until the GPU has caught up and the context is there. three.js starts
 * with questions that would otherwise hold up the page for as long.
 */
async function idle(gl, signal) {
  const pause = async () => {
    await new Promise((r) => setTimeout(r, 10));
    signal.throwIfAborted();
  };
  let fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  // A context that is lost forgets the fence, and must not be asked about it
  // once it is back.
  gl.canvas.addEventListener("webglcontextlost", () => (fence = null), {
    once: true,
    signal,
  });
  gl.flush();
  while (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED)
    await pause();
  if (fence) gl.deleteSync(fence);
  while (gl.isContextLost()) await pause();
}

async function draw(pack, preparing, { canvas, gl }, ui, options, cleanups) {
  const { mountain, ops, elevation, cell } = pack,
    { cameras, areas } = mountain,
    { $, $$, signal } = ui;
  ui.root.innerHTML = hud(mountain, options, EXAGGERATION);
  // Nothing behind the cover answers until the map is there.
  const behind = [...ui.root.children].filter((el) => el.id !== "load");
  for (const el of behind) el.inert = true;
  const load = $("#load");
  const weather = weatherFor(mountain);
  const unknown = {
    time: new Date().toISOString(),
    cloud: 0,
    snowing: false,
    wet: false,
    fog: false,
  };
  let data = pack.weather ?? { today: unknown, previous: null },
    live = false,
    /** When the weather was read from its service, or null for the pack's own. */
    readAt = null;
  const { savedWeather: saved } = options;
  if (
    usableWeather(saved?.value) &&
    !(
      Date.parse(data.today.time) > Date.parse(saved.value.today.time) &&
      pack.weather
    )
  ) {
    data = saved.value;
    readAt = saved.at;
  }
  const sky = weather.atmosphere(new Date(), data.today);
  /** How much rock shows. Weather that was read long ago no longer says. */
  const snowpack = (w, previous) =>
    bareSlopes({
      snow: ops.snow(previous),
      fresh: Date.now() - readAt < DAY && {
        base: w.base?.snow,
        summit: w.summit?.snow,
      },
      vertical: pack.vertical,
    });
  const state = {
    ops,
    // The first sky is painted before the controls run, so start it right.
    style: sky.style,
    auto: true,
    previous: false,
    time: "Live",
    weatherChoice: "Live",
    weather: data.today,
    get weatherCurrent() {
      return Date.now() - readAt < DAY;
    },
    snowpack: snowpack(data.today, false),
    sky,
    // The previous day opens at midday.
    day: "",
    minutes: MARKS[1].minutes,
    instant: 0,
    view: 0,
    layers: { ...defaults, ...options.savedLayers },
    /** Whether the map has backcountry worth showing. Older packs do not say. */
    offered: mountain.backcountry?.available ?? true,
    /** Whether only groomed runs stand out now. */
    spotlight: false,
    /** The height where the forest ends, in meters, on a map that has one. */
    treeline: null,
    /** Whether a part of the Backcountry view shows now. */
    shows: (part) => state.layers.backcountry && state.layers[part],
  };
  // The page's canvas has its graphics context already.
  for (const { name, value } of $("#map").attributes)
    canvas.setAttribute(name, value);
  $("#map").replaceWith(canvas);
  shareTouches($("main"), canvas);
  let engine, friends, shared;
  /** Whether the visitor sees the map. Nothing may slow down what comes before. */
  let open = false;
  const village =
    options.village &&
    villageLayer({
      pack,
      load: () => options.village(signal),
      changed() {
        if (signal.aborted) return;
        // Without places to show, the switch would be an empty promise. The
        // visitor's choice stays for other maps.
        if (!village.busy && !village.ready) state.layers.village = false;
        details.townChanged();
        update(true);
      },
    });

  // Controls
  const views = cameras.map((view, i) => {
    const b = document.createElement("button");
    b.dataset.icon = view.icon ?? "camera";
    b.textContent = view.name;
    b.onclick = () => camera(i);
    return b;
  });
  const caption = document.createElement("small");
  caption.textContent = "Camera views";
  $("#cameras").append(caption, ...views);
  const legend =
    '<div id="key" role="note" aria-label="Map legend">' +
    Object.values(grades)
      .map(
        (g) =>
          `<span><b style="color:${g.ink}">${g.symbol}</b> ${g.label}</span>`,
      )
      .join("") +
    `<span><svg viewBox="0 0 26 16" aria-hidden="true"><path stroke="${grades.advanced.ink}" stroke-width="2.6" stroke-dasharray="6 4" d="M0 14h26"/><path fill="${gladeStyle.tree}" d="M13 0 9.6 5.4h1.5L8.4 11h9.2l-2.7-5.6h1.5z"/></svg>${gladeStyle.label}</span>` +
    `<span id="ribbed"><svg viewBox="0 0 26 16" aria-hidden="true"><path stroke="${grades.intermediate.ink}" stroke-opacity="${ribStyle.alpha}" stroke-width="10" stroke-dasharray="${ribStyle.dash.join(" ")}" d="M0 8h26"/><path stroke="${grades.intermediate.ink}" stroke-width="2.7" d="M0 8h26"/></svg><span></span></span>` +
    '<span id="faint">Faint = not marked as groomed</span>' +
    '<span id="fade">Faded = not fully open or not reported</span>' +
    `<span id="offmap"><i style="--ink:${routeStyles.backcountry.color}"></i>Backcountry</span></div>`;
  const row = (key, name) =>
    `<label>${name}<input data-layer="${key}" type="checkbox" role="switch"></label>`;
  // Layers with nothing to show would only raise false hopes.
  const routes = Object.entries(routeStyles).filter(
    ([key]) => state.offered && pack.offmap.some((f) => routeGroup(f) === key),
  );
  const computed = state.offered && !!pack.navigation,
    // Names in Layers, and shorter ones for the bar.
    mapped = routes.some(([key]) => key === "backcountry")
      ? [["routes", routeStyles.backcountry.name, "Mapped routes"]]
      : [],
    // Dense woods or gentle ground can leave a map without a single ski line.
    guides = computed
      ? navigationParts.filter(
          ([key]) => key !== "corridors" || pack.navigation.corridors.length,
        )
      : [],
    roads = routes.some(([key]) => key === "tracks")
      ? [["tracks", routeStyles.tracks.name, "Logging roads"]]
      : [],
    parts = [...mapped, ...guides, ...roads];
  $("#options").innerHTML =
    legend +
    row("groomed", "Highlight groomed runs") +
    (options.offline ? offlineControl.markup : "") +
    (parts.length
      ? "<small>Off-Map &amp; Backcountry</small>" +
        parts.map(([key, name]) => row(key, name)).join("") +
        "<p>Some cuts cross private land or are closed. Check access before travel.</p>"
      : "") +
    '<small class="routeTitle">Map layers</small>' +
    Object.entries(layerNames)
      // The flat relief draws no contour lines.
      .filter(
        ([key]) => (gl || key !== "contours") && (village || key !== "village"),
      )
      .map(
        ([key, name]) =>
          row(key, name) +
          (key === "village" ? '<p id="villageNote" role="status"></p>' : ""),
      )
      .join("") +
    '<button id="placeNote" data-icon="drop">Drop personal note</button>';
  if (options.offline)
    offlineControl(options.offline, ui, (at) => weather.label(at));
  const switches = $$("#options input[data-layer]"),
    standing = pack.trails.some((t) => t.outOfService);
  for (const [key, color] of [
    ["routes", routeStyles.backcountry.color],
    ["tracks", routeStyles.tracks.color],
    ["corridors", routeStyles.corridor.color],
    ["zones", routeStyles.cutback.color],
  ]) {
    const input = $(`#options input[data-layer="${key}"]`);
    if (!input) continue;
    const sample = document.createElement("i");
    sample.style.borderColor = color;
    input.parentElement.className = "routeOpt " + key;
    input.parentElement.prepend(sample);
  }
  const backcountry = $("#backcountry");
  // Roads alone are not backcountry skiing.
  backcountry.hidden = !mapped.length && !guides.length;
  /** The parts of Backcountry here, as they first are. */
  const fresh = () =>
      Object.fromEntries(parts.map(([part]) => [part, defaults[part]])),
    some = (layers, list = parts.map(([part]) => part)) =>
      list.some((part) => layers[part]);
  // The choices can come from a map with other parts. A view that they leave
  // empty here opens as it first did.
  if (!some(state.layers) && (!computed || some(state.layers, PARTS)))
    Object.assign(state.layers, fresh());
  // Without its button, the view is there for the roads alone.
  if (backcountry.hidden) state.layers.backcountry = some(state.layers);
  Object.assign(state.layers, options.layers);
  /** Layers as the visitor wants them, here and on the next map. */
  function want(change) {
    Object.assign(state.layers, change);
    for (const key in change) borrowed.delete(key);
    options.onLayers?.(change);
  }
  backcountry.onclick = () => {
    want({ backcountry: !state.layers.backcountry });
    explain(false);
    update();
    if (!$("#search").hidden) details.refreshSearch();
  };
  /** Switch one layer. Parts of Backcountry bring the view with them. */
  function choose(key, on) {
    const { layers } = state,
      change = { [key]: on };
    // These show among the trails.
    if (["closed", "groomed"].includes(key) && on) change.trails = true;
    if (parts.some(([part]) => part === key)) {
      const opens = !layers.backcountry;
      // The host may have kept other parts than this map opened with, so it
      // gets all of them.
      for (const [part] of parts)
        if (part !== key) change[part] = !opens && layers[part];
      // With nothing left to show, the view would be an empty promise, unless
      // its bar offers more. It opens again as it first did.
      const closes = !computed && !some(change);
      if (closes) Object.assign(change, fresh());
      // A view without a button is not for other maps.
      if (opens || closes)
        (backcountry.hidden ? layers : change).backcountry = !closes;
    }
    want(change);
  }
  const bar = $("#terrain"),
    chips = [];
  /** Whether a phone shows what the colors of the Backcountry view mean. */
  function explain(open) {
    bar.classList.toggle("explained", open);
    $("#explain")?.setAttribute("aria-expanded", String(open));
  }
  if (computed) {
    bar.innerHTML = navigationBar;
    // Nor does the legend explain what is not there.
    for (const el of $$("#terrain [data-for]"))
      if (!parts.some(([key]) => key === el.dataset.for)) el.remove();
    if (!pack.navigation.corridors.some((f) => f.approach))
      $("#terrain .wayUp")?.remove();
    for (const [key, , name] of [
      ...guides,
      ...mapped,
      ...roads,
      ["steepness", , "Steepness"],
      ["water", , "Streams"],
    ]) {
      const b = document.createElement("button");
      b.textContent = name;
      b.dataset.layer = key;
      b.onclick = () => {
        choose(key, b.getAttribute("aria-pressed") !== "true");
        update();
      };
      $("#terrain .chips").append(b);
      chips.push(b);
    }
    ui.fadeEdges($("#terrain .chips"));
    $("#explain").onclick = () => explain(!bar.classList.contains("explained"));
  }
  const danger = forecastCard(weather);
  bar.prepend(danger.card);
  for (const el of $$("[data-icon]"))
    el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon));
  function statusHelp() {
    const lines = "Mint lift lines are open.";
    $("#statusHelp").textContent = !ops.known(false)
      ? "There is no lift and trail report for this map, so all of them are drawn the same way. Moving lifts are only a picture. Outside typical hours they stand still."
      : ops.live
        ? `Lift and trail status comes from ${ops.source} and can change at any time. ${lines} Whatever the source does not report as open is drawn as closed: lifts stand still with a dashed line, trails show only with all trail lines, and parks show no obstacles. The card says which it is: closed, scheduled to open, on hold, partly open or not reported. When no lift runs any more, the trails that the source still calls open are faded. On a Previous Day without a saved report, lines keep their usual look, and mint does not mean open.`
        : `${lines} Dashed ones are closed.`;
  }
  statusHelp();
  const switcher = $(".switcher select");
  if (switcher) switcher.onchange = () => options.onMountain?.(switcher.value);
  const back = $("#back");
  if (back && options.onHome)
    back.onclick = (e) => {
      // Leave clicks that open a new tab or window to the browser.
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      options.onHome();
    };

  ui.dayOf = weather.day;
  // The notes of the day change with a note, and the card of a deleted pin goes.
  ui.notesChanged = (gone) => {
    conditions(!gone);
    shared?.update();
  };
  const details = inspection({
    state,
    pack,
    ui,
    reveal(shut) {
      state.layers.trails = true;
      if (shut) state.layers.closed = true;
      update(true);
    },
    enable(f) {
      const { layers } = state;
      if (f.type === "village") {
        layers.village = true;
        return update();
      }
      layers.backcountry = true;
      layers[
        f.type === "corridor"
          ? "corridors"
          : f.kind === "track"
            ? "tracks"
            : "routes"
      ] = true;
      update();
    },
    read,
    close,
    engine: () => engine,
    openLink: options.openLink,
    gl,
    community: options.community,
    village,
  });
  // Sources and credits are links too, so they follow the host's rule for leaving the page.
  function leave(a) {
    if (options.openLink)
      a.onclick = (e) => {
        e.preventDefault();
        if (!a.href) return;
        options.openLink(a.href);
      };
  }
  $$("#notes a").forEach(leave);
  leave(danger.card);
  const report = weatherReport({
    ui,
    state,
    weather,
    pack,
    onInterest: options.onInterest,
    link(a, href) {
      Object.assign(a, { href, target: "_blank", rel: "noopener noreferrer" });
      leave(a);
    },
    notesFrom: details.notesFrom,
  });
  for (const { name, point } of areas) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => {
      close();
      details.clear();
      for (const other of $("#areas .chips").children)
        other.setAttribute("aria-pressed", String(other === b));
      engine.focus(...point, false);
      read(...point);
    };
    $("#areas .chips").append(b);
  }
  ui.fadeEdges($("#areas .chips"));
  $("#areas").hidden = !areas.length;

  // Labels. They wait for the terrain, which tells how high the peaks are.
  let markers = [],
    pins = [],
    styles = [],
    // Which labels go first when they compete for space.
    priority = [];
  function buildLabels() {
    const patrol = pack.places.filter((p) => p.kind === "patrol" && p.lodge),
      // The summit comes first, and then the others by height.
      peaks = pack.places
        .filter((p) => p.kind === "peak")
        .sort(
          (a, b) =>
            (b === pack.summit) - (a === pack.summit) ||
            b.elevation_m - a.elevation_m,
        ),
      stages = pack.lifts
        .filter((l) => l.label)
        .map((lift) => {
          const [x, z] = lift.path[Math.floor(lift.path.length / 2)],
            y = pack.height(x, z) + 22;
          return { id: lift.id, lift, name: lift.label, x, z, y };
        });
    markers = [
      ...peaks,
      ...pack.lodges,
      ...pack.places.filter((p) => !patrol.includes(p) && !peaks.includes(p)),
      ...stages,
    ];
    pins = markers.map((l) => pinOf(l, patrol));
    styles = pins.map(() => ({ visibility: "", transform: "" }));
    priority = markers.map((_, i) => i);
    $("#labels").replaceChildren(...pins);
    for (const pin of pins) resized.observe(pin);
  }
  function pinOf(l, patrol) {
    if (l.lift) {
      const button = document.createElement("button");
      button.className = "label stage";
      button.textContent = l.name;
      button.onclick = (e) => details.show(l.lift, ...ui.local(e), true);
      button.onpointerenter = (e) => {
        if (e.pointerType === "mouse") details.hover(l.lift, e);
      };
      button.onpointerleave = details.leave;
      return button;
    }
    const el = details.link(l, true);
    el.className = "label " + (l.kind === "peak" ? "peak" : "");
    el.innerHTML = icon({ peak: "peak", patrol: "plus" }[l.kind] ?? "lodge");
    el.append(l.name);
    if (l.kind === "peak") {
      const altitude = document.createElement("span");
      altitude.className = "altitude";
      altitude.textContent = "· " + feet(l.elevation_m);
      el.append(" ", altitude);
    }
    const aid = patrol.find((p) => p.lodge === l.id);
    if (!aid) return el;
    const group = document.createElement("div");
    group.className = "label base";
    el.className = "";
    const firstAid = details.link(aid, true);
    firstAid.id = "aid";
    firstAid.setAttribute("aria-label", aid.name);
    firstAid.innerHTML =
      '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>';
    group.append(el, firstAid);
    return group;
  }
  // Measuring the page forces a layout, so keep each size until something
  // resizes or the controls change.
  const weatherPanel = $("#conditions"),
    warnings = $("#warnings"),
    needle = $("#north svg");
  let boxes;
  function remeasure() {
    boxes = null;
  }
  // Cards hide panels on phones, and late fonts resize labels.
  const readout = $("output");
  const resized = new ResizeObserver((entries) => {
    // Only on a phone do labels make room for the readout.
    if (!ui.phone() && entries.every((e) => e.target === readout)) return;
    remeasure();
    engine?.redraw?.();
  });
  for (const el of [weatherPanel, warnings, bar, readout]) resized.observe(el);
  cleanups.push(() => resized.disconnect());
  function sizeOf(el) {
    let size = boxes.sizes.get(el);
    if (!size) boxes.sizes.set(el, (size = [el.offsetWidth, el.offsetHeight]));
    return size;
  }
  function restyle(i, name, value) {
    if (styles[i][name] === value) return;
    styles[i][name] = value;
    pins[i].style.setProperty(name, value);
  }
  function place(view, yaw, range) {
    const { project, projectLine } = view;
    if (!boxes) {
      const panel = ui.box(weatherPanel);
      warnings.style.top = panel.bottom + 8 + "px";
      boxes = {
        panel,
        // A phone has controls on every side of a small picture, so nothing
        // but their real places will do.
        phone: ui.phone(),
        controls: ui.phone()
          ? [
              ...$$("header > *, nav > *, #tools > *, footer > *"),
              weatherPanel,
              warnings,
            ]
              .map(ui.box)
              .filter((b) => b.right > b.left)
          : state.layers.backcountry
            ? [panel, ui.box($("#tools")), ui.box(computed ? bar : $("#areas"))]
            : [],
        alert: ui.box(warnings),
        bar: ui.box(bar),
        w: ui.width(),
        h: ui.height(),
        sizes: new WeakMap(),
      };
      pins.forEach(sizeOf);
    }
    const { panel, alert, bar: low, w, h, phone, controls } = boxes;
    const covered = (left, top, right, bottom) =>
      controls.some(
        (b) =>
          left < b.right + 4 &&
          right > b.left - 4 &&
          top < b.bottom + 4 &&
          bottom > b.top - 4,
      );
    details.project(projectLine, range, w, h);
    if (!gl) me.draw(project, range);
    const occupied = details.markers(project, sizeOf, w, h, controls),
      // Labels make room for friends and stakes, who do not count as labels. Of
      // places in town there can be too many for that.
      guests = [
        ...(friends?.place(view, sizeOf, w, h) ?? []),
        ...(view.stakes ?? [])
          .filter(({ s }) => !s.yields)
          .map(({ x, y, wide }) => [x, y, wide]),
      ];
    occupied.push(...guests);
    needle.style.transform = "rotate(" + yaw + "rad)";
    const favorites = cameras[state.view].labels ?? [];
    const rank = (i) => {
      const at = favorites.indexOf(markers[i].id);
      return at < 0 ? favorites.length : at;
    };
    const order = [...priority].sort((a, b) => rank(a) - rank(b));
    for (const i of order) {
      const p = pins[i],
        l = markers[i],
        [x, y, behind] = project(l),
        [wid, tall] = sizeOf(p),
        top = y - tall - (w < 700 && l.lift ? 15 : 25);
      /** Whether something is in the way of a label with its middle at `x`. */
      const crowded = (x) =>
        (top < panel.bottom + 5 && x - wid / 2 < panel.right + 5) ||
        (top < alert.bottom + 4 && x - wid / 2 < alert.right + 4) ||
        (y > low.top - 5 &&
          x - wid / 2 < low.right + 5 &&
          x + wid / 2 > low.left - 5) ||
        x < wid / 2 + 6 ||
        x > w - wid / 2 - 6 ||
        (phone
          ? covered(x - wid / 2, top, x + wid / 2, y)
          : y > h - (w < 880 ? 165 : 168) ||
            (x > w - 78 && y > h * 0.3 && y < h * 0.7)) ||
        occupied.some(
          ([u, v, b]) =>
            Math.abs(x - u) < (wid + b) / 2 + (w < 700 ? 3 : 12) &&
            Math.abs(y - v) < (l.lift && w < 700 ? 34 : l.lift ? 39 : 62),
        );
      // The summit has the one label that every map should show, so it moves
      // aside as far as its stem allows. All others stand above their place.
      const stand = () =>
        (l === pack.summit ? SLIDES : [0])
          .map((part) => x + part * (wid / 2 - 14))
          .find((x) => !crowded(x));
      const hidden =
        behind ||
        (range < 240 && !l.lift) ||
        (l.lift
          ? !favorites.includes(l.id) || !state.layers.lifts
          : !state.layers.places) ||
        top < (w < 600 ? 66 : 88) ||
        occupied.length - guests.length >= (w < 620 ? 6 : 9);
      const middle = hidden ? undefined : stand(),
        // The mountain hides a name together with its place. A label stands over
        // it, and a peak more so, or the brow below would hide a summit that is
        // on the skyline.
        skip =
          middle === undefined ||
          !!view.covered?.(l, l.kind === "peak" ? 45 : 20);
      restyle(i, "visibility", skip ? "hidden" : "visible");
      if (!skip) {
        restyle(
          i,
          "transform",
          "translate(" +
            Math.round(middle - wid / 2) +
            "px," +
            Math.round(top) +
            "px)",
        );
        restyle(i, "--stem", Math.round(wid / 2 + x - middle) + "px");
        occupied.push([middle, y, wid]);
      }
    }
  }

  // Where the visitor is. Nothing asks for it before a tap on the button.
  const me = visitor($("#me"), pack),
    locate = $("#locate"),
    locating = $("#locating");
  let quiet;
  const position = tracker({
    pack,
    geolocation: navigator.geolocation,
    onChange({ on, at, arrived, message }) {
      locate.setAttribute("aria-pressed", String(on));
      if (gl) engine.visit(at);
      else me.show(at);
      locating.textContent = message;
      locating.hidden = !message;
      clearTimeout(quiet);
      // While the search goes on, so does its message.
      if (message && !on)
        quiet = setTimeout(() => (locating.hidden = true), 8000);
      if (arrived) {
        close();
        details.clear();
        for (const b of $$("#areas button")) b.removeAttribute("aria-pressed");
        engine.focus(at.x, at.z, false);
        read(at.x, at.z);
      }
      if (!gl) engine.redraw();
    },
  });
  locate.hidden = !navigator.geolocation;
  locate.onclick = position.toggle;
  cleanups.push(() => {
    clearTimeout(quiet);
    position.stop();
  });

  // Panels
  const menus = {
    camera: "cameras",
    layers: "options",
    info: "notes",
    find: "search",
    ...(options.group && { people: "company" }),
    ...(options.community && { community: "shared" }),
  };
  function close(except) {
    for (const [id, panel] of Object.entries(menus)) {
      const el = $("#" + panel);
      el.hidden = id !== except || !el.hidden;
      $("#" + id).setAttribute("aria-expanded", String(!el.hidden));
    }
  }
  for (const id of Object.keys(menus))
    $("#" + id).onclick = () => {
      details.clear();
      close(id);
      if (id === "find" && !$("#search").hidden) details.find();
    };
  close();
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && !$("#editor").open && ui.listening()) {
        if (report.dismiss()) return;
        // Hiding the focused control would drop the keyboard's place.
        const { activeElement } = ui.root.getRootNode();
        for (const [id, panel] of Object.entries(menus))
          if ($("#" + panel).contains(activeElement)) $("#" + id).focus();
        close();
        details.clear();
      }
    },
    { signal },
  );
  $(".close").onclick = () => close();
  canvas.addEventListener("pointerdown", () => {
    close();
    explain(false);
    canvas.focus({ preventScroll: true });
  });
  // Conditions
  const days = [...$("#days").children];
  function offerDays() {
    $("#days").hidden = !data.previous && !ops.known(true);
    if ($("#days").hidden) state.previous = false;
  }
  days.forEach(
    (button, i) =>
      (button.onclick = () => {
        close();
        state.previous = !!i;
        state.time = state.weatherChoice = "Live";
        conditions();
      }),
  );
  // One beside the time, and one in the report, where a phone keeps it.
  for (const b of $$(".veil"))
    b.onclick = () => {
      want({ weather: !state.layers.weather });
      conditions(true);
    };
  const scrubber = timeline(ui, (minutes) => {
    state.minutes = minutes;
    conditions(true);
    details.refresh();
  });

  /**
   * The day that Previous Day shows. That is yesterday, but a snapshot of the
   * weather that is older than that has only its own previous day.
   */
  function pastDay() {
    if (data.previous && !live && !ops.known(true))
      return weather.day(data.previous.time);
    return weather.day(weather.instant(weather.day(new Date()), -720));
  }
  let shownDay = "";
  function lookBack() {
    state.day = pastDay();
    state.instant = weather.instant(state.day, state.minutes);
    ops.scrub(state.instant, state.minutes);
    if (shownDay !== state.day) {
      shownDay = state.day;
      const at = (minutes) => weather.instant(state.day, minutes);
      scrubber.day(
        (minutes) => weather.clock(at(minutes)),
        (minutes) => weather.atmosphere(at(minutes), { cloud: 0 }),
      );
    }
    scrubber.show(state.minutes);
  }
  /** Leaves the last picture on top for a moment, so the light changes softly. */
  const earlier = $("#earlier");
  earlier.ontransitionend = earlier.ontransitioncancel = () => {
    earlier.hidden = true;
    earlier.width = earlier.height = 0;
  };
  function dissolve() {
    if (!engine || ui.still() || !earlier.hidden) return;
    engine.copy(earlier);
    earlier.hidden = false;
    earlier.style.opacity = 1;
    // Reading a size starts the change from full strength.
    void earlier.offsetWidth;
    earlier.style.opacity = 0;
  }
  function conditions(refresh = false) {
    const now = new Date(),
      { previous } = state;
    if (previous) lookBack();
    ops.at(clocks[state.time] ?? weather.minutes(now), state.time in clocks);
    const w = (state.weather =
      (previous && (weather.reportAt(data, state.instant) ?? data.previous)) ||
      weather.current(data));
    const sky = (enabled) =>
      weather.atmosphere(
        previous ? state.instant : now,
        w,
        state.time,
        state.weatherChoice,
        enabled,
      );
    const next = sky(state.layers.weather),
      lies = snowpack(w, previous),
      // Without the weather, every hour has the same light.
      look = (a) => a.diffuse || a.time + a.weather;
    if (
      look(next) !== look(state.sky) ||
      ["base", "summit"].some(
        (end) => Math.abs(lies.off[end] - state.snowpack.off[end]) > VISIBLE,
      )
    )
      dissolve();
    state.sky = next;
    state.snowpack = lies;
    state.measured = sky(true).weather;
    state.auto = state.time === "Live";
    state.style = state.sky.style;
    days.forEach((d, i) =>
      d.setAttribute("aria-pressed", String(i === +previous)),
    );
    ui.root.classList.toggle("past", previous);
    $("#timeline").hidden = !previous;
    if (!previous) $("#clock").textContent = weather.clock(now);
    $("#date").textContent = previous
      ? weather.date(state.instant)
      : "Now at the mountain";
    for (const b of $$(".veil"))
      b.textContent = state.layers.weather ? "Hide weather" : "Show weather";
    report.render(w, data, live, readAt);
    shared?.follow(previous ? state.day : weather.day(now));
    $("#astro").textContent = ["sun", "moon"]
      .map(
        (k, i) =>
          (i ? "Moon" : "Sun") +
          " " +
          Math.round(state.sky[k].alt) +
          "° high / " +
          Math.round(state.sky[k].az) +
          "° azimuth",
      )
      .join(" · ");
    update(refresh);
  }

  // Layers a view turned on go back to how the visitor had them.
  const borrowed = new Set();
  function borrow(view) {
    for (const key of borrowed) state.layers[key] = false;
    borrowed.clear();
    for (const key of view.layers ?? []) {
      if (!state.layers[key]) borrowed.add(key);
      state.layers[key] = true;
    }
  }
  function camera(i) {
    close();
    for (const b of $("#areas .chips").children)
      b.removeAttribute("aria-pressed");
    const view = cameras[i];
    state.view = i;
    borrow(view);
    engine.camera(i);
    read(...(view.readout ?? view.target));
    update();
  }
  for (const s of switches)
    s.onchange = () => {
      const { layer } = s.dataset;
      choose(layer, s.checked);
      if (layer === "weather") return conditions();
      update();
    };
  $("#zin").onclick = () => engine.zoom(0.75);
  $("#zout").onclick = () => engine.zoom(4 / 3);
  $("#north").onclick = () => engine.north();
  $("#home").onclick = () => engine.camera(state.view);
  function update(refresh = false) {
    const { layers } = state;
    remeasure();
    if (!state.offered) layers.backcountry = false;
    const offmap = state.shows("routes") && !backcountry.hidden;
    // Without a groomed run to show, the spotlight would only dim the map.
    const lit = { ...state, spotlight: true },
      combed = pack.trails.filter((f) => marked(f, state) && onMap(f, lit)),
      { previous } = state;
    state.spotlight = layers.groomed && !!combed.length;
    askForecast();
    if (village) {
      if (open && layers.village) village.ask();
      const note = $("#villageNote");
      // Writing the same again can make a screen reader repeat it.
      if (note.textContent !== village.message)
        note.textContent = village.message;
      note.hidden = !village.message || (village.ready && !layers.village);
    }
    danger.show(
      layers.backcountry && !state.previous
        ? forecastAt(forecast, new Date())
        : null,
    );
    for (const el of $$("#terrain .unrated")) el.hidden = !danger.card.hidden;
    for (const el of $$("#terrain .rated")) el.hidden = danger.card.hidden;
    bar.hidden = !(layers.backcountry && (computed || !danger.card.hidden));
    $("#areas").hidden = !areas.length || !bar.hidden;
    const on = (key) =>
      parts.some(([part]) => part === key) ? state.shows(key) : layers[key];
    for (const b of chips)
      b.setAttribute("aria-pressed", String(on(b.dataset.layer)));
    for (const el of $$("#terrain [data-for]")) el.hidden = !on(el.dataset.for);
    $("#key").hidden = !layers.trails && !offmap;
    for (const el of $("#key").children) el.hidden = !layers.trails;
    if (!combed.length) $("#ribbed").hidden = true;
    $("#ribbed span").textContent = combed.some(
      (f) => ops.grooming(f, previous) === "reported",
    )
      ? "Groomed " + details.groomedWhen()
      : "Typically groomed (OpenStreetMap)";
    if (!state.spotlight) $("#faint").hidden = true;
    // Without any status there are no closed runs to show.
    const closures = ops.known(previous) || standing;
    if (
      !(layers.closed && closures) &&
      !pack.trails.some((f) => ops.resting(f, previous)) &&
      !(state.spotlight && combed.some((f) => ops.closed(f, previous)))
    )
      $("#fade").hidden = true;
    $("#offmap").hidden = !offmap;
    if (!refresh) details.clear();
    if (!gl) $("#cursor").style.display = "none";
    views.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === state.view)),
    );
    for (const s of switches) {
      s.checked = on(s.dataset.layer);
      if (s.dataset.layer === "closed") s.parentElement.hidden = !closures;
      if (s.dataset.layer === "groomed")
        s.parentElement.hidden = !combed.length;
      if (s.dataset.layer === "treeline")
        s.parentElement.hidden = state.treeline === null;
    }
    backcountry.setAttribute("aria-pressed", String(layers.backcountry));
    $("#warnings").hidden = !layers.steepness;
    if (last && engine) read(...last);
    $("#camera span").textContent = cameras[state.view].name;
    engine?.update();
    precipitation();
  }
  // The avalanche forecast is only asked for once Backcountry opens.
  let forecast = null,
    asked = 0;
  async function askForecast() {
    if (!options.avalanche || !state.layers.backcountry) return;
    if (Date.now() - asked < REFRESH) return;
    asked = Date.now();
    const use = (next) => {
      forecast = next;
      if (!signal.aborted) update(true);
    };
    try {
      use(
        await fetchForecast(mountain, {
          signal,
          fetch: options.fetch,
          // The bands on the card stay if the rating did not change.
          onRating(next) {
            const shown = forecastAt(forecast, new Date());
            if (shown?.level !== next.level) use(next);
          },
        }),
      );
    } catch {
      // The last forecast stays until it expires. Look again in two minutes.
      asked += 120000 - REFRESH;
    }
  }
  let last;
  /** A peak brings its own altitude, which the grid can miss by a little. */
  function read(x, z, altitude = elevation(x, z)) {
    last = [x, z, altitude];
    $("output").innerHTML =
      '<div class="metric">' +
      icon("peak") +
      "<span>Elevation</span><strong>" +
      feet(altitude) +
      '</strong></div><div class="metric">' +
      icon("angle") +
      "<span>Slope</span><strong>" +
      pack.slope[cell(x, z)] +
      "°</strong></div>" +
      (computed && state.layers.backcountry
        ? '<div class="metric">' +
          icon("route") +
          "<span>Way out</span><strong>" +
          (pack.flags[cell(x, z)] & 8
            ? "Cliff"
            : wayOut[pack.navigation.at(x, z).zone]) +
          "</strong></div>"
        : "");
  }

  // Snow and rain
  const snow = $("#snow"),
    ctx = snow.getContext("2d"),
    rand = random(222),
    flakes = Array.from({ length: 380 }, () => [rand(), rand(), 0.25 + rand()]);
  let animation,
    falling = "";
  function precipitation() {
    const wind = Math.round((state.weather.summit?.wind ?? 0) / 10);
    const kind = [state.sky.precipitation, wind, size(), ui.still()].join();
    if (kind === falling) return;
    falling = kind;
    cancelAnimationFrame(animation);
    // Flakes are soft and never rest, so two pixels are as good as three.
    const ratio = ui.ratio(2),
      w = ui.width(),
      h = ui.height();
    snow.width = Math.round(w * ratio);
    snow.height = Math.round(h * ratio);
    ctx.scale(ratio, ratio);
    const rain = state.sky.precipitation === "rain";
    snow.hidden = !state.sky.precipitation;
    if (snow.hidden) return;
    const speed =
      state.weatherChoice === "Live" && state.weather.summit
        ? Math.min(205, 32 + wind * 40)
        : 95;
    function frame(time) {
      const t = time / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = rain ? "#cde9ff58" : "#fffbfb96";
      ctx.lineCap = "round";
      for (
        let j = 0;
        j < (w * h) / (rain ? 3400 : 1900) && j < flakes.length;
        j++
      ) {
        const [a, b, r] = flakes[j],
          x = (w * a + t * r * speed + 16 * Math.sin(t * r + a * 5) + w) % w,
          y = (h * b + t * r * (rain ? 555 : 62)) % h;
        ctx.beginPath();
        ctx.lineWidth = rain ? 0.85 : r * 1.6;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (r * speed) / 32, y + r * (rain ? 19 : 1.6));
        ctx.stroke();
      }
      if (!ui.still()) animation = requestAnimationFrame(frame);
    }
    frame(0);
  }

  // A size observer also reports the size it starts with. Do not draw it twice.
  // A browser zoom, or a move to another screen, changes only the pixels.
  const size = () => [ui.width(), ui.height(), ui.ratio()].join("x");
  let drawn = size();
  cleanups.push(() => cancelAnimationFrame(animation));
  borrow(cameras[0]);
  offerDays();
  conditions();
  const [water] = await Promise.all([preparing.water, document.fonts.ready]);
  signal.throwIfAborted();
  // Now the heights are known.
  buildLabels();
  // As its own argument, or the page would hold on to all that the GPU has.
  const ground = (async (preparing) => {
    const land = await preparing,
      forest = treeline(pack);
    report.heights(forest);
    if (forest.found === "line") {
      state.treeline = forest.elevation_m;
      $('#options input[data-layer="treeline"]').before(
        " · ≈" + feet(forest.elevation_m),
      );
    }
    update(true);
    if (gl) {
      land.lines = await land.lines;
      // The context can have gone in the meantime.
      if (gl.isContextLost()) await idle(gl, signal);
    }
    signal.throwIfAborted();
    return land;
  })(preparing);
  // The map may fail before it comes to this.
  ground.catch(() => {});
  if (gl) await idle(gl, signal);
  engine = gl
    ? await world(canvas, gl, state, place, pack, ui, water, ground, options)
    : software(canvas, state, place, pack, ui, await ground);
  cleanups.push(() => engine.dispose());
  read(...(cameras[0].readout ?? cameras[0].target));
  await engine.start?.();
  signal.throwIfAborted();
  load.remove();
  for (const el of behind) el.inert = false;
  open = true;
  if (village && state.layers.village) village.ask();
  function resize() {
    if (!ui.width() || !ui.height() || drawn === size()) return;
    drawn = size();
    report.fit();
    remeasure();
    engine.resize();
    precipitation();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(ui.frame);
  cleanups.push(() => observer.disconnect());
  // A move to a screen with other pixels can leave the size as it was.
  (function watchPixels() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      "change",
      () => {
        resize();
        watchPixels();
      },
      { once: true, signal },
    );
  })();

  if (options.group) {
    friends = people({
      group: options.group,
      pack,
      ui,
      details,
      close,
      redraw() {
        remeasure();
        engine.redraw();
      },
    });
    if (options.group.state().phase === "invited") close("people");
  }

  if (options.community) {
    shared = communityPanel({
      community: options.community,
      pack,
      ui,
      details,
      close,
      today: () => weather.day(new Date()),
      yesterday: () =>
        weather.day(weather.instant(weather.day(new Date()), -720)),
    });
    shared.follow(state.previous ? state.day : weather.day(new Date()));
  }

  let lastStatus, lastHow;
  function showStatus(status, how) {
    lastStatus = status;
    lastHow = how;
    const was = ops.fetchedAt,
      now = ops.use(status, new Date(), weather.day, weather.minutes);
    report.answered(
      status === undefined ? "unreachable" : status ? "old" : "none",
      !!how?.saved,
    );
    if (ops.fetchedAt !== was) statusHelp();
    offerDays();
    conditions(true);
    details.refresh();
    return now;
  }
  const timers = [
    setInterval(() => {
      if (ops.expired(new Date(), weather.day)) showStatus(lastStatus, lastHow);
      else if (state.auto && !state.previous) {
        const { version } = ops;
        conditions(true);
        // A lift may have closed in the meantime.
        if (ops.version !== version) details.refresh();
      }
    }, 60000),
  ];
  if (options.liveWeather && mountain.weather) {
    const refresh = async () => {
      try {
        // A device that knows it is offline would only fill its log with errors.
        if (navigator.onLine === false) throw new Error("No connection");
        data = await weather.fetchWeather({
          signal,
          fetch: options.fetch,
          feed: options.weatherFeed,
        });
        live = true;
        readAt = Date.now();
        options.onWeather?.(data);
        offerDays();
      } catch {
        // Keep the last good report and stop calling it live.
        live = false;
      }
      if (!signal.aborted) conditions(true);
    };
    refresh();
    timers.push(setInterval(refresh, REFRESH));
    for (const event of ["online", "offline"])
      window.addEventListener(
        event,
        () => {
          // Ask for the avalanche forecast again too.
          asked = 0;
          refresh();
        },
        { signal },
      );
  }
  cleanups.push(() => timers.forEach(clearInterval));
  return {
    select(id) {
      const f = pack.find(id);
      return f ? details.open(f) : !!shared?.focus(id);
    },
    camera(view) {
      const i =
        typeof view === "number"
          ? view
          : cameras.findIndex((c) => c.name === view);
      if (cameras[i]) camera(i);
      return !!cameras[i];
    },
    operations: showStatus,
    set({ time, weather: choice, previous, minutes, layers }) {
      if (times.includes(time)) state.time = time;
      if (weathers.includes(choice)) state.weatherChoice = choice;
      if (previous !== undefined) state.previous = previous;
      if (Number.isFinite(minutes)) state.minutes = minutes;
      for (const [key, on] of Object.entries(layers ?? {}))
        if (key in state.layers) state.layers[key] = on;
      conditions();
    },
  };
}
