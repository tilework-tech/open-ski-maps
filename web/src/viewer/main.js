import css from "./style.css?inline";
import template from "./hud.html?raw";
import { activate, release, scene } from "./data";
import { grades, routeIndex, routeStyles } from "./routes";
import { atmosphere, fetchWeather } from "./conditions";
import { inspection } from "./inspect";
import { aid, lighting } from "./data";
import { world } from "./world";
import { software } from "./software";
import { paint } from "./sky";
import {
  cover,
  osm,
  labels,
  cell,
  elevation,
  slope,
  height,
  random,
} from "./data";
export async function mountSkiMap(
  container,
  pack,
  { signal, live: options, back, switchTo, nori },
) {
  const $ = (s) => container.querySelector(s);
  container.innerHTML = template;
  const style = document.createElement("style");
  style.textContent = css;
  container.prepend(style);
  const { entry, snapshot } = pack;
  const menu = $(".switcher select");
  for (const m of options)
    menu.add(new Option(m.name + " · " + m.state, m.slug));
  menu.add(new Option("All Mountains…", ""));
  menu.value = entry.slug;
  menu.onchange = () => (menu.value ? switchTo(menu.value) : back());
  $("#back").onclick = back;
  $("#map").setAttribute(
    "aria-label",
    entry.name + " terrain. Drag to orbit, scroll to zoom.",
  );
  $("#notes h2").textContent = entry.name + ", " + entry.state;
  $("#load").textContent = "Drawing " + entry.name + "…";
  const timers = [];
  let animation;
  signal.addEventListener("abort", () => {
    timers.forEach(clearInterval);
    cancelAnimationFrame(animation);
    document.body.classList.remove("dropping");
    container.replaceChildren();
    release();
  });
  activate(pack);
  $("#credits").textContent = scene.credits ?? "";
  $("#patrolHint").hidden = !aid;

  const icons = {
    drop: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0zM12 6v8m-4-4h8",
    find: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
    play: "M6 4l13 8-13 8z",
    pause: "M8 5v14M16 5v14",
    camera: "M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
    down: "m5 9 7 7 7-7",
    route:
      "M8 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM8 18h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h9M21 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
    layers: "m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    home: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    info: "M12 16v-4h-1m1-4h.01M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
    check: "m4 12 5 5 11-11",
    peak: "m2 20 8-15 5 9 3-5 5 11zM7 11l3 2 3-2",
    angle: "M22 19H2L19 4M13 19q0-5-4-6",
    lodge: "M2 11 12 3l10 8M5 9v12h14V9m-9 12v-7h4v7",
    focus:
      "M3 3h5M3 3v5M21 3h-5M21 3v5M3 21h5M3 21v-5M21 21h-5M21 21v-5M12 8v8M8 12h8",
  };
  const icon = (name) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
    icons[name] +
    '"/></svg>';
  let data = snapshot,
    live = false;
  const weathers = ["Auto", "Clear", "Overcast", "Snow", "Rain", "Fog"];
  const styles = [
      "Live",
      "Morning",
      "Midday",
      "Golden Hour",
      "Alpenglow",
      "Night",
    ],
    cameras = scene.cameras ?? ["Overview"],
    layers = [
      "Trails",
      "Lifts",
      "Tree Cover",
      "Steepness Warning",
      "Lodges/POIs",
      "Rivers",
      "Weather",
      "All trail lines (incl. closed)",
      ...Object.values(routeStyles).map((s) => s.name),
    ];
  const state = {
    style: 3,
    auto: true,
    previous: false,
    selection: 0,
    weatherChoice: 0,
    signal,
    scene,
    paused: matchMedia("(prefers-reduced-motion: reduce)").matches,
    weather: data.today,
    sky: atmosphere(new Date(), data.today),
    view: 0,
    layers: [true, true, true, false, true, true, true, false, false, false],
  };
  const map = $("#map"),
    gl = map.getContext("webgl2", { alpha: false, antialias: false });
  let engine;
  const looks = $("#looks");
  looks.innerHTML = styles
    .map(
      (s) =>
        '<button aria-label="' +
        s +
        '"><canvas width="440" height="210"></canvas><i data-icon="check"></i>' +
        s +
        "</button>",
    )
    .join("");
  $("#cameras").innerHTML = "<small>Camera views</small>";
  cameras.forEach((name, i) => {
    const b = document.createElement("button");
    b.dataset.icon =
      ["peak", "camera", "angle", "focus", "camera"][i] ?? "camera";
    b.textContent = name;
    $("#cameras").append(b);
  });
  $("#key").innerHTML =
    Object.values(grades)
      .map(
        (g) =>
          `<span><b style="color:${g.ink}">${g.symbol}</b> ${g.label}</span>`,
      )
      .join("") + '<span id="fade" hidden>Faded = Closed</span>';
  const backcountryIndex = 8;
  const layerRow = (i) =>
    `<label>${layers[i]}<input data-layer="${i}" type="checkbox" role="switch"></label>`;
  $("#options").innerHTML =
    "<small>Off-Map &amp; Backcountry</small>" +
    layerRow(backcountryIndex) +
    layerRow(9) +
    "<p>Some cuts cross private land or are closed. Check access before travel.</p>" +
    '<small class="routeTitle">Map layers</small>' +
    [0, 7, 1, 2, 3, 4, 5, 6].map(layerRow).join("") +
    '<button id="placeNote" data-icon="drop">Drop map note</button>';
  const switches = layers.map((_, i) =>
    document.querySelector(`#options input[data-layer="${i}"]`),
  );
  Object.entries(routeStyles).forEach(([key, s], i) => {
    const sample = document.createElement("i"),
      label = switches[backcountryIndex + i].parentElement;
    sample.style.borderColor = s.color;
    label.className = "routeOpt " + key;
    label.prepend(sample);
  });
  const backcountry = $("#backcountry");
  backcountry.onclick = () => {
    state.layers[backcountryIndex] = !state.layers[backcountryIndex];
    update();
    if (!$("#search").hidden) details.refreshSearch();
  };
  for (const el of document.querySelectorAll("[data-icon]"))
    el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon));
  const details = inspection({
    state,
    reveal(shut) {
      state.layers[0] = true;
      if (shut) state.layers[7] = true;
      update(true);
    },
    enable(f) {
      state.layers[routeIndex(f)] = true;
      update();
    },
    icon,
    read,
    close,
    engine: () => engine,
    nori,
    labels,
    aid,
    gl,
  });
  for (const [name, index] of scene.areas ?? []) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => {
      close();
      details.clear();
      const { x, z } = labels[index];
      for (const other of $("#areas").children)
        other.setAttribute("aria-pressed", String(other === b));
      if (scene.guide?.[labels[index].name]) {
        details.show(labels[index], 0, 0, true);
        return;
      }
      engine.focus(x, z, false);
      read(x, z);
    };
    $("#areas").append(b);
  }
  const stages = osm.lifts
    .filter((f) => scene.stagePrefix && f.name.startsWith(scene.stagePrefix))
    .map((lift) => {
      const [x, z] = lift.p[Math.floor(lift.p.length / 2)];
      return {
        lift,
        name: "Stage " + lift.name.at(-1),
        x,
        z,
        y: height(x, z) + 22,
      };
    });
  const markers = [...labels, ...stages];
  const pins = markers.map((l) => {
    if (l.lift) {
      const button = document.createElement("button");
      button.className = "label stage";
      button.textContent = l.name;
      button.onclick = (e) => details.show(l.lift, e.clientX, e.clientY, true);
      button.onpointerenter = (e) => {
        if (e.pointerType === "mouse") details.hover(l.lift, e);
      };
      button.onpointerleave = details.leave;
      $("#labels").append(button);
      return button;
    }
    const el = details.link(l, true);
    el.className = "label " + (l.peak ? "peak" : "");
    el.innerHTML = icon(l.peak ? "peak" : "lodge");
    el.append(l.name);
    if (aid && l.name === scene.aidAt) {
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
    }
    $("#labels").append(el);
    return el;
  });
  function place(project, yaw, paths, range) {
    details.project(project, paths, range);
    const weather = $("#conditions").getBoundingClientRect();
    $("#warnings").style.top = weather.bottom + 8 + "px";
    const alert = $("#warnings").getBoundingClientRect();
    const legend = $("#key").getBoundingClientRect();
    const showLights = state.style === 3 && osm.trails.some((t) => t.lit);
    const occupied = details.markers(project),
      w = innerWidth,
      h = innerHeight;
    $("#north svg").style.transform = "rotate(" + yaw + "rad)";
    const order = markers.map((_, i) => i);
    if (state.view === 4) {
      const priority = scene.priority ?? [];
      order.sort(
        (a, b) =>
          (priority.includes(a) ? priority.indexOf(a) : 10) -
          (priority.includes(b) ? priority.indexOf(b) : 10),
      );
    }
    for (const i of order) {
      const p = pins[i],
        l = markers[i],
        [x, y, behind] = project(l),
        wid = p.offsetWidth,
        top = y - p.offsetHeight - (w < 700 && l.lift ? 15 : 25);
      const skip =
        behind ||
        (showLights && l.base && range > 600) ||
        (top < legend.bottom + 5 &&
          y > legend.top &&
          x + wid / 2 > legend.left &&
          x - wid / 2 < legend.right) ||
        (range < 240 && !l.lift) ||
        (l.lift ? state.view !== 4 || !state.layers[1] : !state.layers[4]) ||
        top < (w < 600 ? 66 : 88) ||
        (top < weather.bottom + 5 && x - wid / 2 < weather.right + 5) ||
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
      p.style.visibility = skip ? "hidden" : "visible";
      if (!skip) {
        p.style.transform =
          "translate(" +
          Math.round(x - wid / 2) +
          "px," +
          Math.round(top) +
          "px)";
        occupied.push([x, y, wid]);
      }
    }
  }
  function close(except) {
    for (const [id, panel] of [
      ["camera", "cameras"],
      ["layers", "options"],
      ["info", "notes"],
      ["find", "search"],
    ]) {
      const el = $("#" + panel);
      el.hidden = id !== except || !el.hidden;
      $("#" + id).setAttribute("aria-expanded", String(!el.hidden));
    }
  }
  for (const id of ["camera", "layers", "info", "find"])
    $("#" + id).onclick = () => {
      details.clear();
      close(id);
      if (id === "find" && !$("#search").hidden) details.find();
    };
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && !$("#editor").open) {
        close();
        details.clear();
      }
    },
    { signal },
  );
  $(".close").onclick = () => close();
  map.addEventListener("pointerdown", () => close());
  const buttons = [...looks.children],
    views = [...document.querySelectorAll("#cameras button")];
  const order = [0, 1, 1, 0, 2, 3];
  const weatherIcons = [
    "M3 12a9 9 0 0 1 17-4M21 3v6h-6M21 12a9 9 0 0 1-17 4M3 21v-6h6",
    "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4",
    "M6 18a4 4 0 0 1 0-8 6 6 0 0 1 12 1 3.5 3.5 0 0 1 0 7Z",
    "M12 2v20m-9-5L21 7M3 7l18 10M9 4l3 3 3-3M9 20l3-3 3 3M3 11l4-1-1-4m15 5-4-1 1-4M3 13l4 1-1 4m15-5-4 1 1 4",
    "M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 0 1 1 7M8 16l-2 4m7-4-2 5m7-5-2 4",
    "M5 6h15M2 10h14M7 14h15M3 18h15",
  ];
  const weatherButtons = weathers.map((name, i) => {
    const b = document.createElement("button");
    b.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' +
      weatherIcons[i] +
      '"/></svg>' +
      name;
    if (!i) b.setAttribute("aria-label", "Automatic weather");
    b.onclick = () => {
      close();
      state.weatherChoice = i;
      state.layers[6] = true;
      conditions();
    };
    $("#weatherChoices").append(b);
    return b;
  });
  const days = [...$("#days").children];
  const dateLabel = (t) =>
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "America/New_York",
    }).format(new Date(t));
  function conditions(refresh = false) {
    const w = (state.weather = state.previous ? data.previous : data.today);
    state.sky = atmosphere(
      state.previous ? w.time : new Date(),
      w,
      styles[state.selection],
      weathers[state.weatherChoice] === "Auto"
        ? "Live"
        : weathers[state.weatherChoice],
      state.layers[6],
    );
    state.auto = !state.selection;
    state.style = state.sky.style;
    $("#wxTitle").textContent = state.layers[6] ? "Weather" : "Weather · Off";
    weatherButtons.forEach((b, i) =>
      b.setAttribute(
        "aria-pressed",
        String(state.layers[6] && state.weatherChoice === i),
      ),
    );
    days.forEach((d, i) =>
      d.setAttribute("aria-pressed", String(i === +state.previous)),
    );
    paint(
      buttons[0].querySelector("canvas"),
      order[styles.indexOf(state.sky.solar)],
      true,
      { time: state.sky.solar },
    );
    const band = (name, b) =>
      '<div class="band"><span>' +
      name +
      "</span><strong>" +
      (state.previous ? b.low + "–" + b.high : b.temp) +
      "°F</strong><span>" +
      b.wind +
      " mph</span><span>" +
      b.snow +
      "″</span></div>";
    const lit = new Set(
      osm.trails.filter((t) => t.lit).flatMap((t) => t.ways ?? [t.id]),
    ).size;
    $("#conditions").innerHTML =
      '<div class="stamp">' +
      (live && !state.previous ? "Live" : "Snapshot") +
      " · " +
      dateLabel(w.time) +
      ' ET</div><div class="skyname">' +
      state.sky.time +
      " <em>" +
      (state.layers[6] ? state.sky.weather : "Weather off") +
      "</em></div>" +
      band("Summit", w.summit) +
      band("Base", w.base) +
      '<div class="wxnote">' +
      (state.previous
        ? "Range · noon wind · daily snow"
        : "Modeled · wind · 24h snow") +
      "</div>" +
      (state.style === 3 && lit
        ? '<div class="availability" id="nightBadge">☾ &nbsp; Night skiing · ' +
          (lit + " mapped segments") +
          "</div>"
        : "") +
      '<div class="sample"><span>Sample lifts</span> <b>● Open</b> <b>⊖ Closed</b></div>' +
      (state.previous
        ? '<div class="previousNote">Illustrative trail and lift status</div>'
        : "");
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
  buttons.forEach((b, i) => {
    paint(b.querySelector("canvas"), order[i], true, { time: styles[i] });
    b.onclick = () => {
      close();
      state.selection = i;
      conditions();
    };
  });
  days.forEach(
    (button, i) =>
      (button.onclick = () => {
        close();
        state.previous = !!i;
        state.selection = state.weatherChoice = 0;
        conditions();
      }),
  );
  function playback() {
    const btn = $("#play");
    btn.title = state.paused ? "Play lifts" : "Pause lifts";
    btn.setAttribute("aria-label", btn.title);
    btn.innerHTML = icon(state.paused ? "play" : "pause");
    engine?.updateLifts();
  }
  $("#play").onclick = () => {
    state.paused = !state.paused;
    playback();
  };
  playback();
  views.forEach(
    (b, i) =>
      (b.onclick = () => {
        close();
        for (const b of $("#areas").children) b.removeAttribute("aria-pressed");
        state.view = i;
        state.layers[3] = i === 2;
        engine.camera(i);
        read(...(scene.readings?.[i] ?? [0, 0]));
        update();
      }),
  );
  switches.forEach(
    (s, i) =>
      (s.onchange = () => {
        state.layers[i] = s.checked;
        if (i === 6) return conditions();
        if (i === 7 && s.checked) state.layers[0] = true;
        update();
      }),
  );
  $("#zin").onclick = () => engine.zoom(0.75);
  $("#zout").onclick = () => engine.zoom(4 / 3);
  $("#north").onclick = () => engine.north();
  $("#home").onclick = () => engine.camera(state.view);
  function update(refresh = false) {
    $("#key").hidden = !state.layers[0];
    $("#fade").hidden = !state.layers[7];
    if (!refresh) details.clear();
    $("#conditions .sample").hidden = !state.layers[1];
    $("#play").hidden = !gl || !state.layers[1];
    $("#cursor").style.display = "none";
    buttons.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === state.selection)),
    );
    views.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === state.view)),
    );
    switches.forEach((s, i) => (s.checked = state.layers[i]));
    backcountry.setAttribute(
      "aria-pressed",
      String(state.layers[backcountryIndex]),
    );
    $("#warnings").hidden = !state.layers[3];
    $("#camera span").textContent = cameras[state.view];
    engine?.update();
    weather();
  }
  function read(x, z) {
    const k = cell(x, z),
      feet = Math.round(elevation(x, z) * 3.28084),
      pitch = (slope[k] / 3).toFixed(1);
    $("output").innerHTML =
      '<div class="metric">' +
      icon("peak") +
      "<span>Elevation</span><strong>" +
      feet.toLocaleString("en-US") +
      ' ft</strong></div><div class="metric">' +
      icon("angle") +
      "<span>Slope</span><strong>" +
      pitch +
      "°</strong></div>";
  }
  const snow = $("#snow"),
    ctx = snow.getContext("2d"),
    rand = random(222);
  const flakes = Array.from({ length: 980 }, () => [
    rand(),
    rand(),
    0.25 + rand(),
  ]);

  function weather() {
    cancelAnimationFrame(animation);
    snow.width = innerWidth;
    snow.height = innerHeight;
    const rain = state.sky.precipitation === "rain";
    snow.hidden = !state.sky.precipitation;
    if (snow.hidden) return;
    const speed = !state.weatherChoice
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
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        animation = requestAnimationFrame(frame);
    }
    frame(0);
  }
  async function startMap() {
    await Promise.all([
      cover.decode(),
      lighting.decode(),
      document.fonts.ready,
    ]);
    if (signal.aborted) return;
    conditions();
    engine = gl ? world(map, gl, state, place) : software(map, state, place);
    update();
    read(...(scene.readings?.[0] ?? [0, 0]));
    $("#load").remove();
    window.addEventListener(
      "resize",
      () => {
        engine.resize();
        weather();
      },
      { signal },
    );
  }
  await startMap();
  if (signal.aborted) return;
  if (
    import.meta.env.VITE_LIVE_WEATHER === "true" &&
    scene.weather &&
    window === window.top &&
    /^https?:$/.test(location.protocol)
  ) {
    async function refresh() {
      try {
        data = await fetchWeather();
        live = true;
      } catch {
        live = false;
      }
      if (!signal.aborted) conditions(true);
    }
    refresh();
    timers.push(setInterval(refresh, 900000));
  }
  timers.push(
    setInterval(() => {
      if (state.auto && !state.previous) conditions(true);
    }, 60000),
  );
}
