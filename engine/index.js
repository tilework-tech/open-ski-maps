import "./fonts.css";
import css from "./style.css?inline";
import { preparer } from "./background.js";
import { conditions as weatherFor } from "./conditions.js";
import { hud } from "./hud.js";
import { icon, weatherIcons } from "./icons.js";
import { inspection } from "./inspect.js";
import { EXAGGERATION, loadPack, outlinePack, readFiles } from "./pack.js";
import { random } from "./random.js";
import { grades, routeGroup, routeStyles } from "./routes.js";
import { paint } from "./sky.js";
import { software } from "./software.js";
import { maskFormat } from "./terrain.js";
import { createUi } from "./ui.js";
import { world } from "./world.js";

export { loadPack };

const times = [
  "Live",
  "Morning",
  "Midday",
  "Golden Hour",
  "Alpenglow",
  "Night",
];
const weathers = ["Live", "Clear", "Overcast", "Snow", "Rain", "Fog"];
const palette = [0, 1, 1, 0, 2, 3];
const layerNames = {
  trails: "Trails",
  closed: "All trail lines (incl. closed)",
  lifts: "Lifts",
  trees: "Tree Cover",
  steepness: "Steepness Warning",
  places: "Lodges/POIs",
  water: "Rivers",
  weather: "Weather",
};
const defaults = {
  trails: true,
  closed: false,
  lifts: true,
  trees: true,
  steepness: false,
  places: true,
  water: true,
  weather: true,
  backcountry: false,
  tracks: false,
};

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
            : canvas.getContext("webgl2", { alpha: false, antialias: false });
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
      const raw = await files,
        { pack, fill } = outlinePack(raw),
        preparing = prepare(raw, gl && { mask: maskFormat(gl) }).then(
          ({ grids, land }) => {
            fill(grids);
            return land;
          },
        );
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
    /** Pin a trail, lift, lodge, place or off-map feature by its pack ID. */
    select: (id) => map?.select(id) ?? false,
    /** Fly to a camera view by index or name. */
    camera: (view) => map?.camera(view) ?? false,
    /** Change { time, weather, previous, layers: { name: boolean } }. */
    set: (change) => map?.set(change),
    /**
     * Show live lift and trail status, in the form of operations.sample.json with
     * `fetchedAt`. Null, or status that is malformed or old, brings the sample back.
     * Returns whether the map shows live status.
     */
    operations: (live) => map?.operations(live) ?? false,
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
    live = false;
  const sky = weather.atmosphere(new Date(), data.today);
  const state = {
    ops,
    // The first sky is painted before the controls run, so start it right.
    style: sky.style,
    auto: true,
    previous: false,
    time: "Live",
    weatherChoice: "Live",
    weather: data.today,
    sky,
    view: 0,
    layers: { ...defaults, ...options.layers },
  };
  // The page's canvas has its graphics context already.
  for (const { name, value } of $("#map").attributes)
    canvas.setAttribute(name, value);
  $("#map").replaceWith(canvas);
  let engine;

  // Controls
  const looks = $("#looks"),
    chips = times.map((name) => {
      const b = document.createElement("button");
      b.setAttribute("aria-label", name);
      b.innerHTML =
        '<canvas width="440" height="210"></canvas><i data-icon="check"></i>';
      b.append(name);
      b.onclick = () => {
        close();
        state.time = name;
        conditions();
      };
      looks.append(b);
      return b;
    });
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
  $("#key").innerHTML =
    Object.values(grades)
      .map(
        (g) =>
          `<span><b style="color:${g.ink}">${g.symbol}</b> ${g.label}</span>`,
      )
      .join("") +
    '<span id="fade">Faded = Closed</span>' +
    `<span id="offmap"><i style="--ink:${routeStyles.backcountry.color}"></i>Backcountry</span>`;
  const row = (key, name) =>
    `<label>${name}<input data-layer="${key}" type="checkbox" role="switch"></label>`;
  // Layers with nothing to show would only raise false hopes.
  const routes = Object.entries(routeStyles).filter(([key]) =>
    pack.offmap.some((f) => routeGroup(f) === key),
  );
  $("#options").innerHTML =
    (routes.length
      ? "<small>Off-Map &amp; Backcountry</small>" +
        routes.map(([key, s]) => row(key, s.name)).join("") +
        "<p>Some cuts cross private land or are closed. Check access before travel.</p>"
      : "") +
    '<small class="routeTitle">Map layers</small>' +
    Object.entries(layerNames)
      .map(([key, name]) => row(key, name))
      .join("") +
    '<button id="placeNote" data-icon="drop">Drop map note</button>';
  const switches = $$("#options input[data-layer]");
  for (const [key, s] of routes) {
    const sample = document.createElement("i"),
      label = $(`input[data-layer="${key}"]`).parentElement;
    sample.style.borderColor = s.color;
    label.className = "routeOpt " + key;
    label.prepend(sample);
  }
  const backcountry = $("#backcountry");
  backcountry.hidden = !routes.some(([key]) => key === "backcountry");
  backcountry.onclick = () => {
    state.layers.backcountry = !state.layers.backcountry;
    update();
    if (!$("#search").hidden) details.refreshSearch();
  };
  for (const el of $$("[data-icon]"))
    el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon));
  function statusHelp() {
    const lines = "Mint lift lines are open and dashed ones are closed.";
    $("#statusHelp").textContent = !ops.known
      ? "Lift and trail status is not available."
      : ops.live
        ? `Lift and trail status comes from ${ops.source} and can change at any time. ${lines} What the source leaves out is drawn as open, and its card says that the status is not reported.`
        : ops.illustrative
          ? "Trail and lift status, wait times and queue sizes are illustrative. " +
            lines
          : lines;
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

  const details = inspection({
    state,
    pack,
    ui,
    weather,
    reveal(shut) {
      state.layers.trails = true;
      if (shut) state.layers.closed = true;
      update(true);
    },
    enable(f) {
      state.layers[routeGroup(f)] = true;
      update();
    },
    read,
    close,
    engine: () => engine,
    openLink: options.openLink,
    gl,
  });
  // Credits are links too, so they follow the host's rule for leaving the page.
  function leave(a) {
    if (options.openLink)
      a.onclick = (e) => {
        e.preventDefault();
        options.openLink(a.href);
      };
  }
  $$("#credits a").forEach(leave);
  for (const { name, point } of areas) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => {
      close();
      details.clear();
      for (const other of $("#areas").children)
        other.setAttribute("aria-pressed", String(other === b));
      engine.focus(...point, false);
      read(...point);
    };
    $("#areas").append(b);
  }
  $("#areas").hidden = !areas.length;

  // Labels
  const patrol = pack.places.filter((p) => p.kind === "patrol" && p.lodge),
    peaks = pack.places.filter((p) => p.kind === "peak"),
    spots = [
      ...peaks,
      ...pack.lodges,
      ...pack.places.filter((p) => !patrol.includes(p) && !peaks.includes(p)),
    ],
    stages = pack.lifts
      .filter((l) => l.label)
      .map((lift) => {
        const [x, z] = lift.path[Math.floor(lift.path.length / 2)];
        return {
          id: lift.id,
          lift,
          name: lift.label,
          x,
          z,
          y: 0,
        };
      }),
    markers = [...spots, ...stages];
  const pins = markers.map((l) => {
    if (l.lift) {
      const button = document.createElement("button");
      button.className = "label stage";
      button.textContent = l.name;
      button.onclick = (e) => details.show(l.lift, ...ui.local(e), true);
      button.onpointerenter = (e) => {
        if (e.pointerType === "mouse") details.hover(l.lift, e);
      };
      button.onpointerleave = details.leave;
      $("#labels").append(button);
      return button;
    }
    const el = details.link(l, true);
    el.className = "label " + (l.kind === "peak" ? "peak" : "");
    el.innerHTML = icon({ peak: "peak", patrol: "plus" }[l.kind] ?? "lodge");
    el.append(l.name);
    const aid = patrol.find((p) => p.lodge === l.id);
    if (!aid) {
      $("#labels").append(el);
      return el;
    }
    const group = document.createElement("div");
    group.className = "label base";
    el.className = "";
    const firstAid = details.link(aid, true);
    firstAid.id = "aid";
    firstAid.setAttribute("aria-label", aid.name);
    firstAid.innerHTML =
      '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>';
    group.append(el, firstAid);
    $("#labels").append(group);
    return group;
  });
  // Measuring the page forces a layout, so keep each size until something
  // resizes or the controls change.
  const report = $("#conditions"),
    warnings = $("#warnings"),
    needle = $("#north svg"),
    styles = pins.map(() => ({ visibility: "", transform: "" }));
  // Which labels go first when they compete for space. The highest peaks win,
  // once the terrain tells how high they are.
  let priority = markers.map((_, i) => i);
  function rankPeaks() {
    const high = priority
      .slice(0, peaks.length)
      .sort((a, b) => markers[b].y - markers[a].y);
    priority = [...high, ...priority.slice(peaks.length)];
    $("#labels").prepend(...high.map((i) => pins[i]));
  }
  let boxes;
  function remeasure() {
    boxes = null;
  }
  // Cards hide panels on phones, and late fonts resize labels.
  const resized = new ResizeObserver(() => {
    remeasure();
    engine?.redraw?.();
  });
  for (const el of [report, warnings, ...pins]) resized.observe(el);
  cleanups.push(() => resized.disconnect());
  function sizeOf(el) {
    let size = boxes.sizes.get(el);
    if (!size) boxes.sizes.set(el, (size = [el.offsetWidth, el.offsetHeight]));
    return size;
  }
  function restyle(i, name, value) {
    if (styles[i][name] === value) return;
    pins[i].style[name] = styles[i][name] = value;
  }
  function place({ project, projectLine }, yaw, paths, range) {
    if (!boxes) {
      const panel = ui.box(report);
      warnings.style.top = panel.bottom + 8 + "px";
      boxes = {
        panel,
        controls: state.layers.backcountry
          ? [panel, ui.box($("#key")), ui.box($("#tools")), ui.box($("#areas"))]
          : [],
        alert: ui.box(warnings),
        w: ui.width(),
        h: ui.height(),
        sizes: new Map(),
      };
      pins.forEach(sizeOf);
    }
    const { panel, alert, w, h } = boxes;
    details.project(projectLine, paths, range, w, h);
    const occupied = details.markers(project, sizeOf, w, h, boxes.controls);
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
      const skip =
        behind ||
        (range < 240 && !l.lift) ||
        (l.lift
          ? !favorites.includes(l.id) || !state.layers.lifts
          : !state.layers.places) ||
        top < (w < 600 ? 66 : 88) ||
        (top < panel.bottom + 5 && x - wid / 2 < panel.right + 5) ||
        (top < alert.bottom + 4 && x - wid / 2 < alert.right + 4) ||
        x < wid / 2 + 6 ||
        x > w - wid / 2 - 6 ||
        y > h - (w < 880 ? 165 : 168) ||
        (x > w - 78 && y > h * 0.3 && y < h * 0.7) ||
        occupied.some(
          ([u, v, b]) =>
            Math.abs(x - u) < (wid + b) / 2 + (w < 700 ? 3 : 12) &&
            Math.abs(y - v) < (l.lift && w < 700 ? 34 : l.lift ? 39 : 62),
        ) ||
        occupied.length >= (w < 620 ? 6 : 9);
      restyle(i, "visibility", skip ? "hidden" : "visible");
      if (!skip) {
        restyle(
          i,
          "transform",
          "translate(" +
            Math.round(x - wid / 2) +
            "px," +
            Math.round(top) +
            "px)",
        );
        occupied.push([x, y, wid]);
      }
    }
  }

  // Panels
  const menus = {
    camera: "cameras",
    layers: "options",
    info: "notes",
    find: "search",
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
    canvas.focus({ preventScroll: true });
  });
  const weatherButtons = weathers.map((name, i) => {
    const b = document.createElement("button");
    b.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      weatherIcons[i] +
      '"/></svg>' +
      name;
    if (!i) b.setAttribute("aria-label", "Live weather");
    b.onclick = () => {
      close();
      state.weatherChoice = name;
      state.layers.weather = true;
      conditions();
    };
    $("#weatherChoices").append(b);
    return b;
  });

  // Conditions
  const days = [...$("#days").children],
    lights = pack.trails.filter((t) => t.lit);
  $("#days").hidden = !data.previous && !ops.hasPrevious;
  days.forEach(
    (button, i) =>
      (button.onclick = () => {
        close();
        state.previous = !!i;
        state.time = state.weatherChoice = "Live";
        conditions();
      }),
  );
  function band(name, b) {
    return (
      '<div class="band"><span>' +
      name +
      "</span><strong>" +
      (state.previous ? b.low + "–" + b.high : b.temp) +
      "°F</strong><span>" +
      b.wind +
      " mph</span><span>" +
      b.snow +
      "″</span></div>"
    );
  }
  function nightSkiing() {
    if (state.style !== 3) return "";
    if (lights.length) {
      const open = lights.filter((t) => !ops.closed(t, state.previous)).length;
      return open
        ? "Night skiing: " + open + (open > 1 ? " lit trails" : " lit trail")
        : "Night skiing · lit trails closed";
    }
    return mountain.nightSkiing.available
      ? "Night skiing · lit trails are not mapped"
      : "";
  }
  /** Where live status comes from and when it was read, as text and a link. */
  function credit(line) {
    if (state.previous) {
      line.textContent = "No lift or trail status for this day";
      return;
    }
    const name = document.createElement(ops.sourceUrl ? "a" : "span");
    name.textContent = ops.source;
    if (ops.sourceUrl) {
      Object.assign(name, {
        href: ops.sourceUrl,
        target: "_blank",
        rel: "noopener noreferrer",
      });
      leave(name);
    }
    const day = new Date(ops.reportedOn + "T12:00:00Z");
    line.append(
      name,
      (isNaN(day)
        ? " · undated report"
        : " · report of " +
          day.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })) +
        " · checked " +
        weather.label(ops.fetchedAt),
    );
  }
  function conditions(refresh = false) {
    const w = (state.weather = (state.previous && data.previous) || data.today);
    state.sky = weather.atmosphere(
      state.previous ? w.time : new Date(),
      w,
      state.time,
      state.weatherChoice,
      state.layers.weather,
    );
    state.auto = state.time === "Live";
    state.style = state.sky.style;
    $("#wxTitle").textContent = state.layers.weather
      ? "Weather"
      : "Weather · Off";
    weatherButtons.forEach((b, i) =>
      b.setAttribute(
        "aria-pressed",
        String(state.layers.weather && state.weatherChoice === weathers[i]),
      ),
    );
    days.forEach((d, i) =>
      d.setAttribute("aria-pressed", String(i === +state.previous)),
    );
    paint(
      chips[0].querySelector("canvas"),
      palette[times.indexOf(state.sky.solar)],
      { time: state.sky.solar },
    );
    const night = nightSkiing();
    $("#conditions").innerHTML =
      '<div class="stamp">' +
      (w.summit
        ? (live && !state.previous ? "Live" : "Snapshot") +
          " · " +
          weather.label(w.time)
        : "No weather report") +
      '</div><div class="skyname">' +
      state.sky.time +
      " <em>" +
      (state.layers.weather ? state.sky.weather : "Weather off") +
      "</em></div>" +
      (w.summit
        ? band("Summit", w.summit) +
          band("Base", w.base) +
          '<div class="wxnote">' +
          (state.previous
            ? "Range · noon wind · daily snow"
            : "Estimated · wind · 24h snow") +
          "</div>"
        : "") +
      (night ? '<div class="availability">' + night + "</div>" : "") +
      (ops.known && !(ops.live && state.previous)
        ? '<div class="sample"><span>' +
          (ops.illustrative ? "Sample lifts" : "Lifts") +
          "</span> <b>● Open</b> <b>⊖ Closed</b></div>"
        : "") +
      (state.previous && ops.illustrative
        ? '<div class="previousNote">Illustrative trail and lift status</div>'
        : "") +
      (ops.live ? '<div class="statusSource"></div>' : "");
    if (ops.live) credit($("#conditions .statusSource"));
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
  chips.forEach((b, i) =>
    paint(b.querySelector("canvas"), palette[i], { time: times[i] }),
  );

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
    for (const b of $("#areas").children) b.removeAttribute("aria-pressed");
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
      state.layers[layer] = s.checked;
      borrowed.delete(layer);
      if (layer === "weather") return conditions();
      if (layer === "closed" && s.checked) state.layers.trails = true;
      update();
    };
  $("#zin").onclick = () => engine.zoom(0.75);
  $("#zout").onclick = () => engine.zoom(4 / 3);
  $("#north").onclick = () => engine.north();
  $("#home").onclick = () => engine.camera(state.view);
  function update(refresh = false) {
    const { layers } = state;
    remeasure();
    const offmap = layers.backcountry && !backcountry.hidden;
    $("#key").hidden = !layers.trails && !offmap;
    for (const el of $("#key").children) el.hidden = !layers.trails;
    if (!layers.closed) $("#fade").hidden = true;
    $("#offmap").hidden = !offmap;
    if (!refresh) details.clear();
    const sample = $("#conditions .sample");
    if (sample) sample.hidden = !layers.lifts;
    $("#cursor").style.display = "none";
    chips.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(times[i] === state.time)),
    );
    views.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === state.view)),
    );
    for (const s of switches) {
      s.checked = layers[s.dataset.layer];
      // Without any status there are no closed runs to show.
      if (s.dataset.layer === "closed") s.parentElement.hidden = !ops.known;
    }
    backcountry.setAttribute("aria-pressed", String(layers.backcountry));
    $("#warnings").hidden = !layers.steepness;
    $("#camera span").textContent = cameras[state.view].name;
    engine?.update();
    precipitation();
  }
  function read(x, z) {
    const feet = Math.round(elevation(x, z) * 3.28084);
    $("output").innerHTML =
      '<div class="metric">' +
      icon("peak") +
      "<span>Elevation</span><strong>" +
      feet.toLocaleString("en-US") +
      ' ft</strong></div><div class="metric">' +
      icon("angle") +
      "<span>Slope</span><strong>" +
      pack.slope[cell(x, z)] +
      "°</strong></div>";
  }

  // Snow and rain
  const snow = $("#snow"),
    ctx = snow.getContext("2d"),
    rand = random(222),
    flakes = Array.from({ length: 980 }, () => [rand(), rand(), 0.25 + rand()]);
  let animation;
  function precipitation() {
    cancelAnimationFrame(animation);
    snow.width = ui.width();
    snow.height = ui.height();
    const rain = state.sky.precipitation === "rain";
    snow.hidden = !state.sky.precipitation;
    if (snow.hidden) return;
    const speed =
      state.weatherChoice === "Live" && state.weather.summit
        ? Math.min(205, 32 + state.weather.summit.wind * 4)
        : 95;
    function frame(time) {
      const t = time / 1000,
        w = snow.width,
        h = snow.height;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = rain ? "#cde9ff70" : "#fffbfbad";
      ctx.lineCap = "round";
      for (
        let j = 0;
        j < (w * h) / (rain ? 1850 : 850) && j < flakes.length;
        j++
      ) {
        const [a, b, r] = flakes[j],
          x = (w * a + t * r * speed + 16 * Math.sin(t * r + a * 5) + w) % w,
          y = (h * b + t * r * (rain ? 555 : 62)) % h;
        ctx.beginPath();
        ctx.lineWidth = rain ? 0.95 : r * 1.8;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (r * speed) / 32, y + r * (rain ? 19 : 1.6));
        ctx.stroke();
      }
      if (!ui.still()) animation = requestAnimationFrame(frame);
    }
    frame(0);
  }

  // A size observer also reports the size it starts with. Do not draw it twice.
  const size = () => ui.width() + "x" + ui.height();
  let drawn = size();
  cleanups.push(() => cancelAnimationFrame(animation));
  borrow(cameras[0]);
  conditions();
  const [land] = await Promise.all([preparing, document.fonts.ready]);
  signal.throwIfAborted();
  // Now the terrain is known. The highest peaks get their labels first.
  for (const stage of stages) stage.y = pack.height(stage.x, stage.z) + 22;
  rankPeaks();
  if (gl) await idle(gl, signal);
  engine = (gl ? world : software)(
    canvas,
    gl ?? state,
    ...(gl ? [state] : []),
    place,
    pack,
    ui,
    land,
  );
  cleanups.push(() => engine.dispose());
  read(...(cameras[0].readout ?? cameras[0].target));
  await engine.start?.();
  signal.throwIfAborted();
  load.remove();
  for (const el of behind) el.inert = false;
  const observer = new ResizeObserver(() => {
    if (!ui.width() || !ui.height() || drawn === size()) return;
    drawn = size();
    remeasure();
    engine.resize();
    precipitation();
  });
  observer.observe(ui.frame);
  cleanups.push(() => observer.disconnect());

  const timers = [
    setInterval(() => {
      if (state.auto && !state.previous) conditions(true);
    }, 60000),
  ];
  if (options.liveWeather && mountain.weather) {
    const refresh = async () => {
      try {
        data = await weather.fetchWeather({
          signal,
          fetch: options.fetch,
          feed: options.weatherFeed,
        });
        live = true;
        $("#days").hidden = false;
      } catch {
        // Keep the last good report and stop calling it live.
        live = false;
      }
      if (!signal.aborted) conditions(true);
    };
    refresh();
    timers.push(setInterval(refresh, 900000));
  }
  cleanups.push(() => timers.forEach(clearInterval));
  return {
    select(id) {
      const f = pack.find(id);
      if (f) details.open(f);
      return !!f;
    },
    camera(view) {
      const i =
        typeof view === "number"
          ? view
          : cameras.findIndex((c) => c.name === view);
      if (cameras[i]) camera(i);
      return !!cameras[i];
    },
    operations(status) {
      const grooming = ops.groomingList(false),
        before = ops.fetchedAt,
        now = ops.use(status, new Date(), weather.day);
      if (ops.fetchedAt !== before || ops.groomingList(false) !== grooming) {
        statusHelp();
        $("#days").hidden = !data.previous && !ops.hasPrevious;
        if ($("#days").hidden) state.previous = false;
        conditions(true);
        details.refresh();
      }
      return now;
    },
    set({ time, weather: choice, previous, layers }) {
      if (times.includes(time)) state.time = time;
      if (weathers.includes(choice)) state.weatherChoice = choice;
      if (previous !== undefined) state.previous = previous;
      for (const [key, on] of Object.entries(layers ?? {}))
        if (key in state.layers) state.layers[key] = on;
      conditions();
    },
  };
}
