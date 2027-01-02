// Runs in the page before any engine code. It counts work at the WebGL and
// requestAnimationFrame boundary, so every build is measured the same way
// without exposing renderer internals.
export function installProbe() {
  const p = {
    draws: 0,
    triangles: 0,
    // Those of the cached picture: terrain, forest and buildings. What moves over
    // it goes straight to the canvas.
    cached: 0,
    uploaded: 0,
    programs: 0,
    textures: new Map(),
    buffers: new Map(),
    renderbuffers: new Map(),
    sampled: new Map(),
    frames: [],
    recording: false,
    canvases: [],
    long: [],
  };
  window.__probe = p;
  // Work that keeps the page from answering for more than 50 ms.
  new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries())
      p.long.push([startTime, duration]);
  }).observe({ type: "longtask", buffered: true });
  // Hold numbers, never GPU objects or contexts. A strong reference here would
  // keep every closed map alive and look like a leak in the engine.
  const ids = new WeakMap();
  let next = 0,
    context = new WeakRef({});
  const id = (o) => {
    if (o && !ids.has(o)) ids.set(o, ++next);
    return o && ids.get(o);
  };
  Object.defineProperty(p, "gl", {
    get: () => context.deref(),
    set(gl) {
      if (context.deref() !== gl) context = new WeakRef(gl);
    },
  });

  const proto = WebGL2RenderingContext.prototype;
  const wrap = (name, before) => {
    const original = proto[name];
    proto[name] = function (...args) {
      before.call(this, args);
      return original.apply(this, args);
    };
  };
  const primitives = (mode, count) =>
    mode === 4 ? count / 3 : mode === 5 || mode === 6 ? count - 2 : 0;
  const drew = (gl, mode, count, instances = 1) => {
    p.gl = gl;
    p.draws++;
    p.triangles += primitives(mode, count) * instances;
    if (offscreen.has(gl)) p.cached += primitives(mode, count) * instances;
  };
  // Contexts that now draw into a texture and not on their canvas.
  const offscreen = new WeakSet();
  wrap("bindFramebuffer", function ([, target]) {
    offscreen[target ? "add" : "delete"](this);
  });
  wrap("drawArrays", function ([mode, , count]) {
    drew(this, mode, count);
  });
  wrap("drawElements", function ([mode, count]) {
    drew(this, mode, count);
  });
  wrap("drawRangeElements", function ([mode, , , count]) {
    drew(this, mode, count);
  });
  wrap("drawArraysInstanced", function ([mode, , count, n]) {
    drew(this, mode, count, n);
  });
  wrap("drawElementsInstanced", function ([mode, count, , , n]) {
    drew(this, mode, count, n);
  });

  // Buffer sizes and the bytes sent to the GPU.
  const bindings = { 34962: 34964, 34963: 34965, 35345: 35368 };
  wrap("bufferData", function ([target, data]) {
    const size = typeof data === "number" ? data : (data?.byteLength ?? 0);
    const buffer = this.getParameter(bindings[target] ?? 34964);
    if (buffer) p.buffers.set(id(buffer), size);
    if (typeof data !== "number") p.uploaded += size;
  });
  wrap("bufferSubData", ([, , data, start = 0, length = 0]) => {
    p.uploaded += length
      ? length * data.BYTES_PER_ELEMENT
      : data.byteLength - start * (data.BYTES_PER_ELEMENT ?? 1);
  });
  wrap("deleteBuffer", ([b]) => p.buffers.delete(id(b)));

  const bytes = {
    0x8229: 1, 0x822b: 2, 0x8051: 3, 0x8058: 4, 0x8c43: 4, 0x8c41: 3,
    0x881a: 8, 0x8814: 16, 0x822d: 2, 0x8233: 2, 0x8234: 2, 0x822f: 4, 0x822e: 4, 0x8230: 8,
    0x8c3a: 4, 0x81a5: 2, 0x81a6: 4, 0x8cac: 4, 0x88f0: 4, 0x1908: 4,
    0x1907: 3, 0x8059: 4, 0x8057: 2, 0x8056: 2, 0x8d62: 2, 0x8d88: 8,
    0x83f3: 1, 0x8e8c: 1, 0x9278: 1, 0x9272: 1,
  }; // prettier-ignore
  const chain = (w, h, levels) => {
    let total = 0;
    for (let i = 0; i < levels; i++)
      total += Math.max(1, w >> i) * Math.max(1, h >> i);
    return total;
  };
  const texture = (gl, target) =>
    gl.getParameter(target === 3553 ? 32873 : 34068);
  wrap("texStorage2D", function ([target, levels, format, w, h]) {
    const t = texture(this, target);
    if (t) p.textures.set(id(t), chain(w, h, levels) * (bytes[format] ?? 4));
  });
  wrap("texStorage3D", function ([target, levels, format, w, h, layers]) {
    const t = this.getParameter(target === 35866 ? 35869 : 32874);
    if (t)
      p.textures.set(
        id(t),
        chain(w, h, levels) * layers * (bytes[format] ?? 4),
      );
  });
  wrap("texImage2D", function (a) {
    const t = texture(this, a[0]);
    if (!t || a[1] !== 0) return;
    const source = a.length < 9 ? a[5] : null;
    const w = source ? source.width : a[3],
      h = source ? source.height : a[4];
    p.textures.set(id(t), w * h * (bytes[a[2]] ?? 4));
  });
  wrap("deleteTexture", ([t]) => p.textures.delete(id(t)));
  wrap("renderbufferStorage", function ([, format, w, h]) {
    p.renderbuffers.set(
      id(this.getParameter(36007)),
      w * h * (bytes[format] ?? 4),
    );
  });
  // Smooth edges keep several samples of every pixel. The canvas has its own,
  // which no call here shows.
  wrap("renderbufferStorageMultisample", function ([, n, format, w, h]) {
    p[n ? "sampled" : "renderbuffers"].set(
      id(this.getParameter(36007)),
      w * h * (bytes[format] ?? 4) * Math.max(1, n),
    );
  });
  wrap("deleteRenderbuffer", ([b]) => {
    p.renderbuffers.delete(id(b));
    p.sampled.delete(id(b));
  });
  wrap("linkProgram", () => p.programs++);

  // Batch every callback of one displayed frame into a single record.
  const native = window.requestAnimationFrame.bind(window);
  let current = null;
  window.requestAnimationFrame = (callback) =>
    native((t) => {
      if (!current || current.t !== t) {
        const last = current;
        current = { t, js: 0, draws: 0, triangles: 0, uploaded: 0 };
        if (p.recording) {
          if (last) current.interval = t - last.t;
          p.frames.push(current);
        }
      }
      const frame = current,
        draws = p.draws,
        triangles = p.triangles,
        uploaded = p.uploaded,
        start = performance.now();
      try {
        callback(t);
      } finally {
        frame.js += performance.now() - start;
        frame.draws += p.draws - draws;
        frame.triangles += p.triangles - triangles;
        frame.uploaded += p.uploaded - uploaded;
      }
    });
  p.native = native;
  // Canvases that script draws on hold their pixels in main memory. One with a
  // graphics context does not.
  const onGpu = new WeakSet(),
    getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    if (kind !== "2d") onGpu.add(this);
    return getContext.call(this, kind, ...rest);
  };
  const create = document.createElement.bind(document);
  document.createElement = (name, ...rest) => {
    const el = create(name, ...rest);
    if (name === "canvas") p.canvases.push(new WeakRef(el));
    return el;
  };
  p.memory = () => {
    const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
    return {
      canvasBytes: p.canvases.reduce((total, ref) => {
        const c = ref.deref();
        return total + (c && !onGpu.has(c) ? c.width * c.height * 4 : 0);
      }, 0),
      textures: p.textures.size,
      textureBytes: sum(p.textures) + sum(p.renderbuffers),
      sampleBytes: sum(p.sampled),
      buffers: p.buffers.size,
      bufferBytes: sum(p.buffers),
      programs: p.programs,
    };
  };

  // Synthetic drags below have no active pointer for the browser to capture.
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};

  // Move the pointer once per displayed frame, so each build does equal work.
  p.drag = async (frames, dx, dy = 0) => {
    const el = window.bench.root().querySelector("#map"),
      x0 = innerWidth / 2,
      y0 = innerHeight / 2;
    let x = x0,
      y = y0;
    const fire = (type, buttons) =>
      el.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: "mouse",
          isPrimary: true,
          bubbles: true,
          composed: true,
          button: type === "pointermove" ? -1 : 0,
          buttons,
          clientX: x,
          clientY: y,
        }),
      );
    fire("pointerdown", 1);
    p.frames = [];
    p.recording = true;
    let left = frames;
    await new Promise((done) => {
      const step = () => {
        if (!left--) return done();
        x += dx;
        y = y0 + dy * Math.sin((1 - left / frames) * Math.PI * 2);
        fire("pointermove", 1);
        native(step);
      };
      native(step);
    });
    p.recording = false;
    fire("pointerup", 0);
    return p.frames;
  };
  p.watch = async (ms) => {
    p.frames = [];
    p.recording = true;
    await new Promise((r) => setTimeout(r, ms));
    p.recording = false;
    return p.frames;
  };
}

/**
 * The engine draws with less on devices that report little memory. What Chrome
 * reports can change between two pages on a shared computer, so fix it, in GB.
 */
export function pinMemory(size) {
  Object.defineProperty(Navigator.prototype, "deviceMemory", {
    get: () => size,
  });
}

/**
 * Software rendering goes without smooth edges. Say that there is a graphics
 * card, so that a computer without one can test them. A card also keeps up with the
 * screen, so each frame comes 16 ms after the last, however long it took. The clock
 * of the page goes along.
 */
export function claimCard() {
  const native = window.requestAnimationFrame.bind(window),
    clock = performance.now.bind(performance);
  let time = clock(), // What the page takes for the time of its last frame.
    began = time,
    last;
  performance.now = () => time + Math.min(15, clock() - began);
  window.requestAnimationFrame = (callback) =>
    native((now) => {
      if (now !== last) {
        last = now;
        time += 16;
        began = clock();
      }
      callback(time);
    });
  const { prototype } = WebGL2RenderingContext,
    { getParameter } = prototype;
  prototype.getParameter = function (name) {
    return name === 0x9246 ? "A graphics card" : getParameter.call(this, name);
  };
}

/**
 * Chrome draws the text of two bars that sit on half pixels in one of two ways,
 * by chance of when their fonts arrive. Hide those bars before comparing pixels.
 */
export function hideUnsteadyText() {
  const style = document.createElement("style");
  style.textContent = "#days, #key { visibility: hidden !important }";
  window.bench.root().append(style);
}

/**
 * Developer tools slow down the page and not its workers. This holds back each
 * answer of an inline worker as if the worker had been `rate` times slower.
 */
export function slowWorkers(rate) {
  const slow = `{
    const post = self.postMessage.bind(self);
    let asked;
    self.addEventListener("message", () => (asked = performance.now()));
    self.postMessage = (...args) =>
      setTimeout(post, ${rate - 1} * (performance.now() - asked), ...args);
  }\n`;
  const Native = window.Blob;
  window.Blob = class extends Native {
    constructor(parts, options) {
      super(
        /javascript/.test(options?.type) ? [slow, ...parts] : parts,
        options,
      );
    }
  };
}

/** Hide the texture formats of computers, so that a map takes the phones' one. */
export function phoneTextures() {
  const { prototype } = WebGL2RenderingContext,
    { getExtension } = prototype;
  prototype.getExtension = function (name) {
    if (name === "EXT_texture_compression_bptc") return null;
    const found = getExtension.call(this, name);
    if (name === "WEBGL_compressed_texture_etc" && !found)
      throw new Error("This browser cannot read the textures of phones");
    return found;
  };
}

/** Runs in the page. Hides every compressed texture format. */
export function plainTextures() {
  const { prototype } = WebGL2RenderingContext,
    { getExtension } = prototype;
  prototype.getExtension = function (name) {
    return /compress/.test(name) ? null : getExtension.call(this, name);
  };
}

/**
 * Trail lines are painted straight onto the picture of the map. This adds
 * `window.trailLines()`, which resolves to those lines alone, as a canvas would
 * hold them: RGBA rows from the top, and clear where nothing is painted. What
 * the ground, the forest or a building hides is missing, as on the map. On the
 * 2D relief it reads the canvas of the lines.
 *
 * `window.liftLines()` does the same for the status lines of lifts in the 3D map,
 * which lifts in front of them hide as well. Its `cables` are the corners of the
 * haul ropes on the same picture, as [x, y] in triangle order.
 */
export function watchLines() {
  const PASS = "Snow lines",
    LIFTS = "Lift lines",
    ALONE = 9; // A layer that nothing else uses.
  // Renderers that have run the pass, and those that have drawn lift lines.
  const painted = new WeakSet(),
    hasLifts = new WeakSet();
  let latest = null,
    passes = 0,
    wanted = false,
    parts = null, // Which models of the lifts to look at, and not their lines.
    found = null;
  /** Paint the lines alone on black and on white, which tells how dense they are. */
  function capture(renderer, draw, scene, camera) {
    const gl = renderer.getContext(),
      [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight],
      old = gl.getParameter(gl.COLOR_CLEAR_VALUE);
    const on = (level) => {
      const pixels = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(level, level, level, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      draw.call(renderer, scene, camera);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const black = on(0),
      white = on(1),
      data = new Uint8ClampedArray(w * h * 4);
    gl.clearColor(...old);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const from = ((h - 1 - y) * w + x) * 4,
          to = (y * w + x) * 4,
          alpha = 255 - white[from] + black[from];
        if (!alpha) continue;
        for (let k = 0; k < 3; k++)
          data[to + k] = (black[from + k] * 255) / alpha;
        data[to + 3] = alpha;
      }
    return { width: w, height: h, data };
  }
  const tools = (window.__THREE_DEVTOOLS__ ??= new EventTarget());
  tools.addEventListener("observe", ({ detail: renderer }) => {
    if (!renderer.isWebGLRenderer) return;
    latest = new WeakRef(renderer);
    const draw = renderer.render;
    renderer.render = function (scene, camera) {
      if (scene.name === PASS) {
        painted.add(this);
        passes++;
      }
      if (wanted === PASS && scene.name === PASS) {
        wanted = false;
        found = capture(this, draw, scene, camera);
      }
      // To see what the lines lie on.
      if (window.hideLines && scene.name === PASS) return;
      draw.call(this, scene, camera);
      if (wanted !== LIFTS && hasLifts.has(this)) return;
      const lifts = scene.getObjectByName(LIFTS);
      if (!lifts) return;
      hasLifts.add(this);
      if (wanted !== LIFTS) return;
      wanted = false;
      // All that hides them has left its depth by now.
      const shown = [];
      (parts ? lifts.parent : lifts).traverse((o) => {
        if (!parts || parts.test(o.name)) shown.push(o);
      });
      // Without the lights, the models would need other shaders.
      if (parts) scene.traverse((o) => o.isLight && shown.push(o));
      for (const o of shown) o.layers.enable(ALONE);
      const { mask } = camera.layers;
      camera.layers.set(ALONE);
      found = capture(this, draw, scene, camera);
      camera.layers.mask = mask;
      for (const o of shown) o.layers.disable(ALONE);
      found.cables = cables(scene, camera, found);
      found.camera = [camera.matrixWorldInverse, camera.projectionMatrix].map(
        (m) => m.toArray(),
      );
    };
  });
  /** Where the corners of the haul ropes are on a picture. */
  function cables(scene, camera, { width, height }) {
    const { attributes, index } = scene.getObjectByName("Haul ropes").geometry,
      { array, count } = attributes.position,
      [p, v] = [camera.projectionMatrix, camera.matrixWorldInverse].map(
        (m) => m.elements,
      ),
      by = (m, [x, y, z, w]) =>
        [0, 1, 2, 3].map(
          (i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w,
        );
    const projected = Array.from({ length: count }, (_, i) => {
      const [x, y, , w] = by(p, by(v, [...array.slice(i * 3, i * 3 + 3), 1]));
      return [(0.5 + x / w / 2) * width, (0.5 - y / w / 2) * height];
    });
    return index ? Array.from(index.array, (i) => projected[i]) : projected;
  }
  const frame = window.requestAnimationFrame.bind(window),
    frames = (n) =>
      new Promise((done) => {
        const step = () => (n-- ? frame(step) : done());
        step();
      });
  /**
   * The map draws again when the page loses the focus. A test that sets the clock
   * also gives the map frames of its own, so count what was drawn instead.
   */
  const redraw = async () => {
    const last = passes;
    window.dispatchEvent(new Event("blur"));
    for (let i = 0; i < 600 && passes === last; i++) await frames(1);
    await frames(1);
  };
  async function look(name) {
    found = null;
    wanted = name;
    await redraw();
    wanted = false;
    // Put back the picture that the capture painted over.
    if (found) await redraw();
    return found;
  }
  window.trailLines = async () => {
    const root = document.querySelector("#host").firstElementChild.shadowRoot,
      canvas = root.querySelector("#map");
    if (latest?.deref()?.domElement !== canvas) {
      const { width, height } = root.querySelector("#trace"),
        copy = new OffscreenCanvas(width, height).getContext("2d");
      copy.drawImage(root.querySelector("#trace"), 0, 0);
      return copy.getImageData(0, 0, width, height);
    }
    // Without this, a pass with another name would look like a map without lines.
    if (!painted.has(latest.deref()))
      throw new Error("This map never painted its trail lines");
    const lines = await look(PASS);
    if (!lines) throw new Error("The map did not draw its lines again");
    return lines;
  };
  /** The same picture of the models with a name like `kind`, such as "^tower". */
  window.liftParts = async (kind) => {
    parts = new RegExp(kind);
    try {
      return await window.liftLines();
    } finally {
      parts = null;
    }
  };
  window.liftLines = async () => {
    if (!hasLifts.has(latest.deref()))
      throw new Error("This map never painted its lift lines");
    // A map without its layer of lifts does not draw them at all.
    return (
      (await look(LIFTS)) ?? {
        width: 0,
        height: 0,
        data: new Uint8ClampedArray(),
        cables: [],
      }
    );
  };
}

/**
 * The middle of the dot of the visitor in a screenshot, in its pixels, and how
 * many of them it has. On the 3D map it is paint on the snow. The button for it,
 * near the right side, has the same blue.
 */
export function visitorDot({ data, width }) {
  let n = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < data.length; i += 4) {
    const across = (i / 4) % width;
    if (across > width * 0.8) continue;
    if ([31, 125, 255].some((v, k) => Math.abs(data[i + k] - v) > 8)) continue;
    n++;
    x += across;
    y += Math.floor(i / 4 / width);
  }
  return { n, x: x / n, y: y / n };
}

/** Chrome reports refused WebGL calls as warnings. Each is a missing picture. */
export const isError = (message) =>
  message.type() === "error" || /INVALID_|WebGL: too/.test(message.text());

// Pin the calendar only. performance.now() must keep running for timings.
export function pinDate(now) {
  const Native = Date;
  window.Date = class extends Native {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  };
}
