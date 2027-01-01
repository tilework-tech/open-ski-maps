/**
 * Runs in the page of an open map. Adds `window.sweep(d, next)`, which shows what
 * a zoom from `d` to `next` meters changes by detail alone: the engine gets the
 * new view, but the picture keeps the camera of the old one. The page has to
 * collect its renderers in `window.renderers` and offer `window.nextFrames(n)`.
 *
 * `subject` is the middle of the view: "trees" for the woods beside the longest
 * lift, "lift" for its lower station, which hides the trees, or a place [x, z].
 */
export function lodRig(subject) {
  const { pack } = window.bench,
    { cameras } = pack.mountain,
    long = ({ path }) =>
      Math.hypot(path[0][0] - path.at(-1)[0], path[0][1] - path.at(-1)[1]),
    lift = pack.lifts
      .filter((f) => !f.retired && !/carpet|surface|tram/.test(f.archetype))
      .sort((a, b) => long(b) - long(a))[0],
    [a, b] = [lift.path[0], lift.path.at(-1)],
    side = [(a[1] - b[1]) / long(lift), (b[0] - a[0]) / long(lift)],
    target = Array.isArray(subject)
      ? subject
      : subject === "lift"
        ? a
        : [0, 1].map((i) => (a[i] + b[i]) / 2 + 130 * side[i]),
    [x, , z] = cameras[0].eye,
    turn = Math.hypot(x, z);
  if (subject === "lift") window.map.set({ layers: { trees: false } });

  const renderer = window.renderers.at(-1).deref(),
    gl = renderer.getContext(),
    draw = renderer.render;
  let held = null,
    latest = null,
    pixels = null;
  renderer.render = function (scene, camera) {
    if (camera.isPerspectiveCamera) {
      latest = camera;
      if (held) camera = held;
    }
    draw.call(this, scene, camera);
    // The lifts come last, straight onto the canvas.
    if (!scene.getObjectByName("Lifts")) return;
    const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    pixels = { w, h, data: new Uint8Array(w * h * 4) };
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels.data);
  };
  function aim(d) {
    Object.assign(cameras[0], {
      target,
      elevation_m: undefined,
      eye: [(0.82 * d * x) / turn, 0.57 * d, (0.82 * d * z) / turn],
      narrow: { scale: 1 },
    });
    window.map.camera(0);
  }
  const packed = ({ data }) => {
    let text = "";
    for (let i = 0; i < data.length; i += 32768)
      text += String.fromCharCode(...data.subarray(i, i + 32768));
    return btoa(text);
  };
  /**
   * `over` is the share of pixels, in percent, that change by more than 16 of
   * 255. `middle` is the same for the 150 m around the subject. `light` is how
   * much brighter the picture gets. `frames` is how long to wait for each.
   */
  window.sweep = async (d, next, { frames = 14, keep } = {}) => {
    held = null;
    aim(d);
    await window.nextFrames(frames);
    const before = pixels;
    held = latest.clone();
    held.updateMatrixWorld(true);
    aim(next);
    await window.nextFrames(frames);
    const after = pixels,
      { w, h } = before,
      half = Math.min(
        h / 2,
        (75 / d / Math.tan((latest.fov * Math.PI) / 360)) * (h / 2),
      );
    let over = 0,
      light = 0,
      near = 0,
      size = 0;
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i += 4) {
        const r = after.data[i] - before.data[i],
          g = after.data[i + 1] - before.data[i + 1],
          b = after.data[i + 2] - before.data[i + 2],
          far =
            r > 16 || g > 16 || b > 16 || r < -16 || g < -16 || b < -16 ? 1 : 0;
        light += r + g + b;
        over += far;
        if (Math.abs(x - w / 2) < half && Math.abs(y - h / 2) < half) {
          near += far;
          size++;
        }
      }
    return {
      over: (100 * over) / (w * h),
      middle: (100 * near) / size,
      light: light / (3 * w * h),
      ...(keep && { size: [w, h], pictures: [before, after].map(packed) }),
    };
  };
}
