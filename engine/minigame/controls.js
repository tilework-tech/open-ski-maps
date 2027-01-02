import css from "./ride.css?inline";

export function controls({ ui, exit }, s, reset) {
  const previous = ui.root.getRootNode().activeElement,
    hud = document.createElement("div"),
    style = document.createElement("style"),
    events = new AbortController(),
    { signal } = events;
  style.textContent = css;
  hud.id = "ride";
  hud.tabIndex = -1;
  hud.role = "region";
  hud.setAttribute("aria-label", "Downhill game");
  hud.innerHTML = `
    <div class="telemetry">
      <div class="surface"><i></i><strong></strong><small>SIM</small></div>
      <button class="speed" aria-label="Change units"><b data-speed>0</b> <span>mph</span></button>
      <div class="stats"><span>Drop <b data-drop>0</b> <em>ft</em></span><span>Slope <b data-angle></b>°</span><span><b data-heading></b>°</span></div>
    </div>
    <div class="switches">
      <button data-mode><span>Skis</span> <kbd>Tab</kbd></button>
      <button data-view><span>Chase</span> <kbd>V</kbd></button>
      <button data-reset>Reset <kbd>R</kbd></button>
      <button data-exit>Exit <kbd>Esc</kbd></button>
    </div>
    <div class="hint">A / D &nbsp; Carve &nbsp; · &nbsp; W &nbsp; Tuck / grab &nbsp; · &nbsp; S &nbsp; Brake &nbsp; · &nbsp; Space &nbsp; Jump</div>
    <div class="pads">
      <button data-key="a" aria-label="Carve left">‹</button>
      <button data-key="d" aria-label="Carve right">›</button>
      <button data-key="w">Tuck</button>
      <button data-key="s">Brake</button>
      <button data-key=" ">Jump</button>
    </div>`;
  ui.root.append(style, hud);
  hud.focus({ preventScroll: true });
  const $ = (q) => hud.querySelector(q),
    speed = $("[data-speed]"),
    drop = $("[data-drop]"),
    angle = $("[data-angle]"),
    heading = $("[data-heading]"),
    badge = $(".surface strong"),
    keys = new Set(),
    fingers = new Map(),
    aliases = { arrowup: "w", arrowdown: "s", arrowleft: "a", arrowright: "d" };
  let metric = false,
    elapsed = 0;
  const input = {
    first: false,
    turn: 0,
    tuck: false,
    brake: false,
    jump: false,
    update,
    dispose,
  };
  function mode(change) {
    if (change) s.board = !s.board;
    $("[data-mode] span").textContent = s.board ? "Snowboard" : "Skis";
  }
  function view() {
    input.first = !input.first;
    $("[data-view] span").textContent = input.first ? "First person" : "Chase";
  }
  mode(false);
  $("[data-mode]").onclick = () => mode(true);
  $("[data-reset]").onclick = reset;
  $("[data-exit]").onclick = exit;
  $("[data-view]").onclick = view;
  $(".speed").onclick = () => {
    metric = !metric;
    $(".speed span").textContent = metric ? "km/h" : "mph";
    $(".stats em").textContent = metric ? "m" : "ft";
  };
  function read() {
    const down = (k) => keys.has(k) || fingers.has(k);
    input.turn = +down("d") - down("a");
    input.tuck = down("w");
    input.brake = down("s");
    input.jump ||= down(" ");
  }
  function keyboard(e) {
    if (
      e.type === "keydown" &&
      (!ui.listening() || e.ctrlKey || e.metaKey || e.altKey)
    )
      return;
    const name = e.key.toLowerCase(),
      k = aliases[name] || name;
    if (e.type === "keyup" && !keys.has(k)) return;
    if (["t", "b", "f"].includes(k)) {
      e.stopImmediatePropagation();
      return;
    }
    if (!["w", "a", "s", "d", " ", "v", "tab", "r", "escape"].includes(k))
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === "keyup") keys.delete(k);
    else if (!e.repeat) {
      if (k === "escape") return exit();
      if (k === "tab") mode(true);
      if (k === "v") view();
      if (k === "r") reset();
      keys.add(k);
    }
    read();
  }
  for (const type of ["keydown", "keyup"])
    window.addEventListener(type, keyboard, { capture: true, signal });
  for (const pad of hud.querySelectorAll("[data-key]")) {
    const k = pad.dataset.key;
    pad.onpointerdown = (e) => {
      e.preventDefault();
      pad.setPointerCapture(e.pointerId);
      fingers.set(k, e.pointerId);
      read();
    };
    pad.onlostpointercapture =
      pad.onpointerup =
      pad.onpointercancel =
        (e) => {
          if (fingers.get(k) === e.pointerId) fingers.delete(k);
          read();
        };
  }
  window.addEventListener(
    "blur",
    () => {
      input.jump = false;
      keys.clear();
      fingers.clear();
      read();
    },
    { signal },
  );
  function write(el, value) {
    if (el.textContent !== String(value)) el.textContent = value;
  }
  function update(dt) {
    input.jump = false;
    elapsed -= dt;
    if (elapsed > 0) return;
    elapsed = 0.08;
    write(speed, Math.round(s.speed * (metric ? 3.6 : 2.237)));
    write(drop, Math.round(s.drop * (metric ? 1 : 3.281)));
    write(angle, Math.round(s.angle));
    write(
      heading,
      Math.round((180 + (((s.heading * 180) / Math.PI) % 360) + 360) % 360) %
        360,
    );
    write(
      badge,
      s.edge
        ? "Map edge · Reset"
        : s.crash
          ? "Tumble"
          : s.air
            ? "Airborne"
            : s.angle > 34
              ? "Steep Chute"
              : s.glade
                ? "Glades"
                : s.snow,
    );
  }
  function dispose() {
    events.abort();
    style.remove();
    hud.remove();
    if (!ui.signal.aborted)
      (previous?.isConnected ? previous : ui.$("#map")).focus({
        preventScroll: true,
      });
  }
  return input;
}
