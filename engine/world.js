import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { rehearsal } from "./prepare.js";
import { landscape, maskFormat } from "./terrain.js";
import { structures } from "./structures.js";
import { crossings, deckSurface } from "./bridges.js";
import { roads } from "./roads.js";
import { reflections } from "./water.js";
import { volumetrics } from "./volumetrics.js";
import { createSky } from "./sky.js";
import { skiers } from "./skiers.js";
import { descents } from "./descents.js";
import { snowcats } from "./snowcats.js";
import { parks } from "./parks.js";
import { createLifts } from "./lifts.js";
import { createRamps, rampGeometry } from "./ramps.js";
import { createCasters } from "./shades.js";
import { frameFeature } from "./navigation.js";
import { disposeModels } from "./astra/models.js";
import { EXAGGERATION, clamp } from "./pack.js";
import { drawnGround } from "./lines.js";
import { occluder } from "./occlusion.js";
import { createStakes } from "./markers3d.js";
import { remoteness } from "./ribbons.js";
import { snowLines } from "./snowlines.js";
import { createMarks } from "./snowmarks.js";
import { createPicture } from "./picture.js";
import { breather, pacer } from "./pace.js";

/** Let the browser answer the visitor between two long steps. */
const breathe = () =>
  new Promise((done) => {
    // Timers of a tab in the background would take a second.
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });
/** The ground is drawn sharp when the view rested for this long, in ms. */
const SETTLED = 100;
/** The ground that streamed in is lit when the view held still for so many frames. */
const LIT = 8;
/** After this many pictures with the same ground, a copy of it earns its memory. */
const KEPT = 3;
/** Whether the device has memory for smooth edges. Safari does not say. */
export const roomy = !(navigator.deviceMemory < 4);
/**
 * Whether the processor stands in for a graphics card. Every sample costs it a
 * whole pixel, and an orbit would take 70% longer.
 */
function onProcessor(gl) {
  const info = gl.getExtension("WEBGL_debug_renderer_info"),
    name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(name);
}

/**
 * The WebGL scene: terrain, forest, buildings, lifts and the camera.
 *
 * It starts once `pack` has its heights and its `water` has a shape. `landing` is
 * the promise of the rest from `prepare`, which takes long on a phone. Until then,
 * this builds all that stands on the ground and has the GPU compile the shaders.
 */
export async function world(
  canvas,
  context,
  state,
  place,
  pack,
  ui,
  water,
  landing,
  { fetch } = {},
) {
  const { radius, height } = pack,
    { cameras, name, brand } = pack.mountain,
    { signal } = ui;
  // Everything is framed from the side the opening view looks from.
  const [heroX, , heroZ] = cameras[0].eye,
    hero = new T.Vector3(heroX, 0, heroZ).normalize();
  // Soft light comes from high above the left shoulder of that view, so slopes
  // that face it show their shape and shadows stay short.
  const softLight = new T.Vector3(heroX - heroZ, 0, heroZ + heroX)
    .normalize()
    .setY(1.25)
    .multiplyScalar(5000);
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: false,
    antialias: roomy,
  });
  // Reading compile logs blocks the main thread until the GPU catches up.
  renderer.debug.checkShaderErrors = !!import.meta.env?.DEV;
  // The first texture would ask for this, and wait for a GPU that is busy by then.
  renderer.capabilities.getMaxAnisotropy();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(36, 1, 4, 34000),
    orbit = new OrbitControls(cam, canvas);
  orbit.minDistance = 42;
  orbit.maxDistance = 16500;
  orbit.maxPolarAngle = Math.PI * 0.485;
  orbit.screenSpacePanning = false;
  orbit.rotateSpeed = 0.54;
  const light = new T.DirectionalLight(0xffffff, Math.PI * 1.23);
  const shadowSize = 2048,
    sunDepth = new T.DepthTexture(shadowSize, shadowSize, T.UnsignedShortType);
  // Lets the GPU blend the edges of shadows between texels.
  sunDepth.compareFunction = T.LessEqualCompare;
  sunDepth.minFilter = sunDepth.magFilter = T.LinearFilter;
  light.shadow.mapSize.setScalar(shadowSize);
  // Shadows are read from the depth texture.
  light.shadow.map = new T.WebGLRenderTarget(shadowSize, shadowSize, {
    format: T.RedFormat,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
    depthTexture: sunDepth,
  });
  /**
   * three.js insists on a color target beside the depth, 4 MB that nothing
   * reads. Take it off the framebuffer and leave a single texel, because
   * materials without shadows still name it.
   */
  function depthOnly() {
    const target = light.shadow.map,
      gl = context;
    renderer.initRenderTarget(target);
    const color = renderer.properties.get(target.texture),
      { state } = renderer;
    state.bindFramebuffer(
      gl.FRAMEBUFFER,
      renderer.properties.get(target).__webglFramebuffer,
    );
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      null,
      0,
    );
    state.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(color.__webglTexture);
    color.__webglTexture = gl.createTexture();
    state.bindTexture(gl.TEXTURE_2D, color.__webglTexture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, 1, 1);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    state.unbindTexture();
  }
  depthOnly();
  // A context that is lost and comes back while the map is built forgets all of it.
  let forgot = false;
  const forget = () => {
    forgot = true;
    // It has to be asked for its texture formats again.
    maskFormat(context);
    depthOnly();
  };
  canvas.addEventListener("webglcontextrestored", forget, { signal });
  // Models are shared by all lifts, also by those of a map that leaves now.
  signal.addEventListener("abort", disposeModels, { once: true });
  const carryOn = async () => {
    await breathe();
    signal.throwIfAborted();
  };
  light.castShadow = true;
  Object.assign(light.shadow.camera, {
    left: -3150,
    right: 3150,
    bottom: -3150,
    top: 3150,
    near: 5,
    far: 15000,
  });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias = 2.3;
  light.shadow.bias = -0.00023;
  scene.add(light, new T.AmbientLight(0xffdfec, 1.45));
  const means = {
    renderer,
    roomy,
    signal,
    fetch,
    still: ui.still,
    wake: () => (dirty = true),
    add(object) {
      scene.add(object);
      renderer.setRenderTarget(rt);
      renderer.compile(object, cam, scene);
      renderer.setRenderTarget(null);
    },
  };
  let land, lines, streets, ramps; // They wait for the workers.
  const sky = createSky(scene, renderer.capabilities.maxTextureSize),
    lightAir = volumetrics(scene, pack, light),
    updateProps = structures(scene, pack);
  await carryOn();
  // Skiers cross streams on bridges, so these belong to the snow.
  const spans = crossings(pack, water),
    snow = deckSurface(spans, drawnGround(pack), []);
  let fine; // Streamed ground, if the pack has any.
  /** The surface under what moves, which follows streamed ground close up. */
  const surface = (x, z) => (fine ? snow(x, z) + fine.rise(x, z) : snow(x, z)),
    transport = new T.Scene(),
    slopes = descents(pack, snow, state),
    lifts = createLifts(
      transport,
      pack.lifts,
      height,
      {
        brand: name,
        accent: brand?.accent,
      },
      {
        snow,
        surface,
        exits: slopes.exits,
        around: pack,
      },
    );
  // Lifts are drawn after the ground, apart from their ramps and shadows.
  const casters = createCasters(scene, renderer),
    liftShadows = new T.Group();
  casters.group.add(liftShadows);
  await carryOn();
  const keyLight = new T.DirectionalLight(0xffffff, 2.1),
    ambient = new T.AmbientLight(0xffeed9, 1.9);
  transport.add(keyLight, ambient);
  const cats = snowcats(transport, surface),
    riders = skiers(transport, pack, surface, state, { slopes, lifts }),
    updateParks = parks(scene, pack, snow, {
      casters: casters.group,
      relight: () => (renderer.shadowMap.needsUpdate = true),
    });
  /** Show the status and the chosen feature on lines, lifts and stakes. */
  function highlight() {
    lines.update(state);
    if (stakes.choose(state.highlight)) relabel = true;
    repaint = true;
    lifts.update({
      visible: state.layers.lifts,
      night: state.style === 3,
      highlight: state.highlight,
      closed: (f) => !pack.ops.running(f, state.previous),
      shut: (f) => pack.ops.closed(f, state.previous),
      hour: state.sky.localHour,
      reported: (f) => pack.ops.reported(f, state.previous),
      wait: (f) => pack.ops.wait(f, state.previous),
    });
  }
  // Clear air uses zero density. Removing the fog would compile every shader
  // again when the weather changes.
  scene.fog = transport.fog = new T.FogExp2(0xffffff, 0);
  const card = !onProcessor(context),
    hdr = renderer.extensions.has("EXT_color_buffer_float");
  /** The most samples per pixel that the device has for a format. */
  const offered = (format) =>
    Math.max(
      0,
      ...(context.getInternalformatParameter(
        context.RENDERBUFFER,
        format,
        context.SAMPLES,
      ) ?? []),
    );
  // Light beyond white in 4 bytes, where floats with alpha take 8. The samples, the
  // memory of tiles and the way to the canvas halve with it. One write
  // moves no tone by more than one of 255 steps. Faint light that adds up from many
  // writes, such as the shafts at golden hour, loses a little more.
  const small =
    hdr && offered(context.R11F_G11F_B10F) >= offered(context.RGBA16F);
  /**
   * Samples per pixel that smooth the edges of the ground and what stands on
   * it. Small pixels need fewer, and phones have less memory for them. The
   * canvas smooths the lifts, which are drawn on it directly.
   */
  function samples() {
    if (!roomy || !card) return 0;
    const { R11F_G11F_B10F, RGBA16F, RGBA8 } = context;
    return Math.min(
      ui.ratio() < 1.5 ? 4 : 2,
      offered(small ? R11F_G11F_B10F : hdr ? RGBA16F : RGBA8),
    );
  }
  const rt = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    ...(small
      ? { format: T.RGBFormat, type: T.UnsignedInt101111Type }
      : { type: hdr ? T.HalfFloatType : T.UnsignedByteType }),
    samples: samples(),
  });
  // Terrain hides what lies behind it. The answer for a point depends only on
  // where the eye is, so it lasts until the eye moves.
  const hides = occluder(pack),
    picture = createPicture(rt),
    mirror =
      roomy && !navigator.maxTouchPoints
        ? reflections(water, rt, picture.portion)
        : null,
    ground = { depth: rt.depthTexture, portion: picture.portion },
    stakes = createStakes({ surface, hides, ground }),
    marks = createMarks({ surface, ground, radius });
  /**
   * Put the picture together: the ground with what stands on it, the lines and
   * marks on the snow, and then the stakes and whatever moves over them. `resting`
   * says that only the last of these changed since the picture before.
   */
  function composite(resting = false) {
    const ratio = canvas.width / w;
    rested = resting && !ui.still() ? rested + 1 : 0;
    lifts.lines.look(canvas, ratio, ground);
    cats.look(canvas, ratio, ground);
    if (resting && picture.kept) picture.recall(renderer);
    else {
      picture.forget();
      picture.show(renderer);
      lines.look(cam.position, canvas, ratio, remoteness(orbit.getDistance()));
    }
    renderer.autoClear = false;
    if (!picture.kept) {
      if (mirror && state.layers.water && !state.layers.steepness)
        renderer.render(mirror, cam);
      if (!ride) {
        renderer.render(lines.scene, cam);
        if (marks.visible) renderer.render(marks.scene, cam);
      }
      // The copy takes memory, which only pays while something moves on.
      if (rested > KEPT && roomy && share === 1) picture.keep(renderer);
    }
    if (
      state.layers.lifts ||
      cats.visible ||
      riders.visible ||
      stakes.visible ||
      land.ripples.visible
    )
      renderer.render(transport, cam);
    renderer.autoClear = true;
    repaint = false;
  }
  let navigating = false,
    planted; // What the stakes that stand now are about.
  let w,
    h,
    focal, // Device pixels per map unit, one unit from the eye.
    dirty = true,
    relabel = false, // Whether labels have to make room for a stake.
    repaint = false, // Whether only lines or lifts look different now.
    flight = null,
    style = -1,
    shadowKey = "",
    graded = false, // Whether the ramps have their shape.
    near, // The streamed ground in view, and that in the shadow map.
    shadowNear,
    still = 0,
    rested = 0, // How many pictures in a row had the same ground.
    share = 1, // Of the width and the height that the ground has pixels for.
    movedAt = 0, // When the camera last moved between two pictures.
    began = false, // Whether that picture was the first of a movement.
    drawnAt = 0, // When the last picture of the ground came, if it just did.
    pushed = 0; // How far the ground has moved the eye from the focus.
  const ray = new T.Raycaster(),
    v = new T.Vector3(),
    pointer = new T.Vector2();
  const pace = pacer(),
    calm = breather(),
    seenFrom = new T.Matrix4(); // The camera of the last picture of the ground.
  const viewProjection = new T.Matrix4(),
    sight = new T.Frustum(),
    eye = new T.Vector3(Infinity, 0, 0);
  let look = 0;
  const spot = { x: 0, y: 0, z: 0 };
  function blocked({ place, ground }, i) {
    const { covers, eye: seen } = ground;
    if (seen[i] === look) return covers[i];
    spot.x = place[i * 3];
    spot.y = place[i * 3 + 1];
    spot.z = place[i * 3 + 2];
    seen[i] = look;
    return (covers[i] = hides(eye, spot) ? 1 : 0);
  }
  /** Find every point of a line on the screen, and whether something hides it. */
  function projectLine(line) {
    const { count, lies, place, screen, hidden, ground } = line,
      [a, b, c, d, e, f, g, h2, i, j, k, l, m, n, o, p] =
        viewProjection.elements;
    for (let q = 0; q < count; q++) {
      const x = place[q * 3],
        z = place[q * 3 + 2],
        // Lines on the ground follow it close up.
        y = place[q * 3 + 1] + (fine && lies ? fine.rise(x, z) : 0),
        near = 1 / (d * x + h2 * y + l * z + p),
        across = (a * x + e * y + i * z + m) * near,
        up = (b * x + f * y + j * z + n) * near,
        deep = (c * x + g * y + k * z + o) * near;
      screen[q * 2] = (0.5 + across / 2) * w;
      screen[q * 2 + 1] = (0.5 - up / 2) * h;
      hidden[q] =
        deep > 1 || deep < 0
          ? 1
          : ground && Math.abs(across) < 1.15 && Math.abs(up) < 1.15
            ? blocked(line, q)
            : 0;
    }
  }
  /**
   * Whether terrain stands between the eye and a map point, or rather a place
   * `over` it, because nobody looks at the soles of somebody's boots.
   */
  const covered = ({ x, y, z }, over = 10) => hides(eye, { x, y: y + over, z });
  /** Screen position of one map point, and whether it is out of the picture. */
  function project(l) {
    v.set(l.x, l.y + (l.offset ?? 20), l.z).applyMatrix4(viewProjection);
    return [(0.5 + v.x / 2) * w, (0.5 - v.y / 2) * h, v.z > 1 || v.z < 0];
  }
  /** Keep the eye above the ground, and note what it then sees. */
  function settle() {
    const { x, z } = cam.position,
      floor = height(x, z) + (fine?.rise(x, z) ?? 0) + 20;
    if (!ride && cam.position.y < floor) {
      const range = orbit.getDistance();
      cam.position.y = floor;
      pushed += orbit.getDistance() - range;
      cam.lookAt(orbit.target);
    }
    cam.updateMatrixWorld();
    sight.setFromProjectionMatrix(
      viewProjection.multiplyMatrices(
        cam.projectionMatrix,
        cam.matrixWorldInverse,
      ),
    );
  }
  /** Fit the stakes and the marks on the snow to the view. */
  function mark() {
    const size = { width: w, height: h },
      ratio = canvas.width / w;
    stakes.look(cam, size, focal / ratio, ratio);
    marks.look(
      cam,
      size,
      focal / ratio,
      ratio,
      cam.position.distanceTo(orbit.target),
      stakes.planted,
    );
  }
  /**
   * Draw the ground again. While the view moves, a slow device gets as many pixels
   * as it can keep up with. Lines, lifts and labels are always sharp.
   */
  function draw(t) {
    const moved = !seenFrom.equals(cam.matrixWorld);
    seenFrom.copy(cam.matrixWorld);
    if (moved) {
      if (drawnAt) pace.took(t - drawnAt, began);
      began = !drawnAt;
      movedAt = t;
    }
    drawnAt = moved ? t : 0;
    calm.begin();
    // A finger that pauses for a moment does not ask for a sharp picture yet.
    if (moved) sharpen(pace.share);
    else if (t - movedAt > SETTLED) sharpen(1);
    riders.tick(clock, cam, orbit.getDistance(), true);
    if (ride) cam.getWorldDirection(v);
    const pitch = ride ? -Math.asin(v.y) : Math.PI / 2 - orbit.getPolarAngle();
    const horizon =
      0.5 - (Math.tan(pitch) * 0.5) / Math.tan((cam.fov * Math.PI) / 360);
    const f = Math.max(0.28, horizon + 0.2);
    const span = Math.min(1, ((w / h / f) * 750) / 4350);
    const delta = Math.sin(
      (ride ? Math.atan2(-v.x, -v.z) : orbit.getAzimuthalAngle()) -
        Math.atan2(heroX, heroZ),
    );
    sky.aim(
      0.663 * (1 - span) +
        delta * (1 - span) * 0.3 -
        (w < 700 ? -0.035 : 0.062) * span,
      1 - 1 / f,
      span,
      1 / f,
    );
    updateParks(
      cam.position,
      orbit.getDistance(),
      state.previous,
      state.parkPins,
    );
    near = land.detail(cam, orbit.target, pushed);
    ride?.draw();
    mark();
    if (fine?.relight()) renderer.shadowMap.needsUpdate = true;
    if (renderer.shadowMap.needsUpdate) shadowNear = near;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    // Every frame gets its bloom, also while the map moves. Leaving it out of
    // some frames makes night lights flicker.
    picture.took(renderer, hdr && state.sky.light !== 1);
    composite();
    if (!ride) overlay();
  }
  /**
   * Once the view holds still, each frame draws the ground from an eye that stands
   * a part of a pixel off, and averages that with what was there, until every edge
   * is smooth. A device that is too slow for this leaves it. Returns whether the
   * picture got better.
   */
  function smooth(t) {
    if (!card || !hdr || !picture.wanting) return false;
    // Work in idle time would make these frames late.
    if (navigating || preparing) return false;
    // Streamed ground may still get its light, and a finger may only pause.
    if ((near !== shadowNear && still <= LIT) || t - movedAt < SETTLED)
      return false;
    // A device that cannot draw the ground in every frame would hold up the lifts.
    if (pace.share < 1 || share < 1 || !calm.takes(t)) return false;
    picture.smooth(renderer, cam, () => {
      renderer.setRenderTarget(rt);
      renderer.render(scene, cam);
    });
    return true;
  }
  function sharpen(next) {
    if (next === share) return;
    share = next;
    picture.fit(share);
    land.fit((share * canvas.width) / w, focal * share);
  }
  /** Put the labels over the scene. */
  function overlay() {
    viewProjection.multiplyMatrices(
      cam.projectionMatrix,
      cam.matrixWorldInverse,
    );
    if (!eye.equals(cam.position)) {
      eye.copy(cam.position);
      look++;
    }
    relabel = false;
    place(
      { project, projectLine, covered, stakes: stakes.boxes(project) },
      orbit.getAzimuthalAngle(),
      cam.position.distanceTo(orbit.target),
    );
  }
  let ride, pending;
  async function drop(point, board = false, button) {
    if (!started || pending || ride || disposed || ui.$("#editor").open) return;
    const token = (pending = {});
    if (button) button.disabled = true;
    try {
      const { start } = await import("./minigame/index.js");
      if (disposed || token !== pending) return;
      flight = null;
      keys.clear();
      const offset = pushed;
      pushed = 0;
      ride = start({
        scene,
        cam,
        orbit,
        pack,
        land,
        state,
        ui,
        snow,
        light,
        point,
        board,
        exit() {
          ride.dispose();
          ride = null;
          pushed = offset;
          dirty = true;
        },
      });
    } catch (error) {
      if (!disposed && token === pending) {
        if (button) button.textContent = "Retry drop";
        else console.warn("Could not load the downhill game", error);
      }
    } finally {
      if (token === pending) pending = null;
      if (button) button.disabled = false;
    }
  }
  function render(t) {
    if (ride) {
      ride.frame((t - lastFrame) * 0.001);
      dirty = true;
    }
    if (keys.size) {
      const dt = Math.min(0.05, (t - lastFrame) * 0.001);
      const direction = cam.getWorldDirection(new T.Vector3());
      direction.y = 0;
      direction.normalize();
      const step = direction
        .clone()
        .multiplyScalar(+keys.has("w") - keys.has("s"))
        .addScaledVector(
          direction.cross(cam.up),
          +keys.has("d") - keys.has("a"),
        );
      step.multiplyScalar(dt * orbit.getDistance() * 0.56);
      cam.position.add(step);
      orbit.target.add(step);
      follow();
      orbit.update();
      dirty = true;
    }
    // Vehicles, riders and ripples rest for visitors who prefer less motion.
    const rest = ui.still();
    if (!rest) clock += t - lastFrame;
    const rippled = land.flow(
      clock,
      orbit.target,
      rest || !state.layers.water ? Infinity : orbit.getDistance(),
      cam,
    );
    if (fine?.tick(t - lastFrame)) dirty = true;
    const pause = rest ? Infinity : t - lastFrame,
      grown = stakes.tick(pause),
      marked = marks.tick(pause) || grown;
    if (grown) marks.shade();
    lastFrame = t;
    if (flight) {
      const frac = clamp((t - flight.t) / 750),
        p = frac * frac * (3 - 2 * frac);
      orbit.target.lerpVectors(flight.a, flight.b, p);
      cam.position.lerpVectors(flight.c, flight.d, p);
      pushed = 0;
      cam.position.y = Math.max(
        cam.position.y,
        height(cam.position.x, cam.position.z) + 150 * Math.sin(p * Math.PI),
      );
      orbit.update();
      dirty = true;
      if (frac >= 1) flight = null;
    }
    if (dirty) settle();
    // At rest, small steps of what moves wait until they add up to a quarter of a
    // CSS pixel. Nobody sees less, also where that is more than one real pixel.
    const patience = dirty ? undefined : (focal * w) / canvas.width;
    const moved = cats.tick(clock, cam.position, patience, sight);
    const changed = lifts.tick(clock, cam, patience, sight) || moved;
    // Once the view holds still for a few frames, light the streamed ground that
    // now lies there. Shadows of the forest never depend on the view.
    still = dirty ? 0 : still + 1;
    const coarse = share < 1 && still > 1 && t - movedAt > SETTLED;
    if (coarse || still === LIT) {
      if (near !== shadowNear && (still === LIT || !navigating))
        dirty = renderer.shadowMap.needsUpdate = true;
      if (coarse) dirty = true;
    }
    if (dirty) {
      dirty = false;
      draw(t);
    } else {
      drawnAt = 0;
      const skied = riders.tick(clock, cam, orbit.getDistance(), false),
        smoother = smooth(t);
      // Apart from a rest that just began, nothing here draws the ground again.
      // That picture takes many times longer than all that moves over it.
      if (smoother || skied || changed || marked || rippled || repaint)
        composite(!smoother && !marked && !repaint);
      if (relabel) overlay();
    }
    frame = requestAnimationFrame(render);
  }
  /** Copy the picture on the screen to a canvas, before something changes it. */
  function copy(target) {
    if (context.isContextLost()) return;
    composite();
    target.width = canvas.width;
    target.height = canvas.height;
    target.getContext("2d").drawImage(canvas, 0, 0);
  }
  function update() {
    const a = state.sky,
      fogColor = [0xcb948a, 0xbccddd, 0xaa7aab, 0x27385f][a.light];
    scene.fog.color.setHex(fogColor);
    scene.fog.density = a.fogDensity || 0;
    land.update(state);
    if (started) plant();
    land.groom(state.previous);
    cats.update(land.grooming(state), a.light === 3);
    // What only stands there takes the light that it is drawn in.
    const shown = { ...state, style: a.light };
    updateProps(shown);
    highlight();
    light.position.set(
      ...[
        [-5800, 3900, -2350],
        [4500, 6700, -2250],
        [-5100, 2800, 1400],
        [-5800, 4100, -2350],
      ][a.light],
    );
    if (a.time === "Morning") light.position.set(5900, 2480, 3290);
    if (a.diffuse) light.position.copy(softLight);
    else if (state.auto) {
      const source = state.style === 3 ? state.sky.moon : state.sky.sun;
      const alt = (Math.max(14, source.alt) * Math.PI) / 180,
        az = (source.az * Math.PI) / 180;
      light.position
        .set(
          Math.sin(az) * Math.cos(alt),
          Math.sin(alt),
          -Math.cos(az) * Math.cos(alt),
        )
        .multiplyScalar(7200);
    }
    keyLight.position.copy(light.position);
    const night = a.light === 3;
    ambient.color.setHex(night ? 0x93afff : 0xffeed9);
    keyLight.color.setHex(night ? 0xaccaff : 0xffffff);
    // Soft light moves from the sun to the whole sky.
    ambient.intensity = a.diffuse ? 2.5 : 1.9;
    keyLight.intensity =
      (night ? 1.45 : a.diffuse ? 1.5 : 2.1) * (1 - a.cloudiness * 0.39);
    stakes.light(keyLight, ambient, transport.fog, night);
    light.intensity =
      Math.PI *
      (1 - a.cloudiness * 0.49) *
      (night && state.auto
        ? 0.83 + 0.34 * a.moon.illumination
        : a.diffuse
          ? 0.95
          : 1.23);
    const skyLight = scene.children.find((o) => o.isAmbientLight);
    skyLight.color.setHex(night ? 0x5371b0 : 0xffdfec);
    skyLight.intensity = a.diffuse ? 2.1 : 1.45;
    // The color of snow in the shade, in each light.
    const shade = {
      color: [0x6a5aa8, 0x1c6fce, 0x6a3f9c, 0x0c1a48][a.light],
      dark: (a.diffuse ? 0.3 : 0.52) * (1 - a.cloudiness * 0.65),
    };
    lifts.sun(light.position, shade);
    riders.tint(shade);
    ramps.visible = graded && state.layers.lifts;
    liftShadows.visible = state.layers.lifts;
    light.color.setHex(
      night
        ? 0xf0f6ff
        : a.time === "Morning" && !a.diffuse
          ? 0xffd9b8
          : 0xffffff,
    );
    land.light();
    lightAir(state);
    streets.update(shown);
    const key = [
      state.auto,
      light.position.x,
      a.light,
      state.layers.trees,
      state.layers.places,
      state.layers.lifts,
    ].join();
    if (shadowKey !== key) {
      renderer.shadowMap.needsUpdate = true;
      shadowKey = key;
    }
    // Soft light has the sky of a clear midday.
    const above = a.diffuse ? { ...a, time: "Midday" } : a,
      appearance = [above.time, a.weather, a.overhead, a.diffuse].join();
    if (appearance !== style) {
      sky.update(a.light, above);
      style = appearance;
    }
    dirty = true;
    prepare();
  }
  function move(target, pos, instant = false) {
    if (ride) return;
    if (instant || ui.still()) {
      flight = null;
      orbit.target.copy(target);
      cam.position.copy(pos);
      pushed = 0;
      orbit.update();
      dirty = true;
    } else
      flight = {
        a: orbit.target.clone(),
        b: target,
        c: cam.position.clone(),
        d: pos,
        t: performance.now(),
      };
  }
  function camera(i, instant = false) {
    const narrow = w / h < 0.86,
      view = cameras[i],
      own = (narrow && view.narrow) || {};
    const [x, z] = own.target ?? view.target,
      level = own.elevation_m ?? view.elevation_m,
      eye = own.eye ?? view.eye;
    const focus = new T.Vector3(
      x,
      level === undefined ? height(x, z) : (level - pack.datum) * EXAGGERATION,
      z,
    );
    const back = narrow ? (own.scale ?? 1.32) : Math.max(1, 1.48 / cam.aspect);
    move(
      focus,
      focus.clone().add(new T.Vector3(...eye).multiplyScalar(back)),
      instant,
    );
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    cam.aspect = w / h;
    cam.fov = w / h < 0.86 ? 53 : 36;
    cam.updateProjectionMatrix();
    const ratio = Math.min(
      ui.ratio(roomy ? 2 : 1.5),
      Math.sqrt(2150000 / (w * h)),
    );
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    rt.setSize(canvas.width, canvas.height);
    share = 1;
    picture.fit(share);
    picture.forget();
    picture.resize();
    sky.fit(canvas.height);
    focal = canvas.height / 2 / Math.tan((cam.fov * Math.PI) / 360);
    land?.fit(ratio, focal);
    dirty = true;
  }
  let frame,
    lastFrame = performance.now(),
    clock = 0,
    panAnchor;
  const keys = new Set();
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") pending = null;
    },
    { signal },
  );
  const key = (e) =>
    ({ arrowup: "w", arrowdown: "s", arrowleft: "a", arrowright: "d" })[
      e.key.toLowerCase()
    ] || e.key.toLowerCase();
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        !started ||
        ride ||
        ui.typing(e) ||
        !ui.listening() ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        !["w", "s", "a", "d"].includes(key(e))
      )
        return;
      e.preventDefault();
      flight = null;
      if (e.shiftKey && e.key.toLowerCase() === "s") {
        if (!e.repeat) drop();
        return;
      }
      keys.add(key(e));
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (e) => {
      keys.delete(key(e));
      dirty = true;
    },
    { signal },
  );
  window.addEventListener(
    "blur",
    () => {
      keys.clear();
      dirty = true;
    },
    { signal },
  );
  function follow() {
    const a = orbit.target;
    const x = clamp(a.x, 5 - radius, radius - 5),
      z = clamp(a.z, 5 - radius, radius - 5);
    const delta = new T.Vector3(x, height(x, z) + 9, z).sub(a);
    cam.position.add(delta);
    a.add(delta);
    cam.lookAt(a);
  }
  orbit.addEventListener("change", () => {
    if (
      navigating &&
      panAnchor &&
      // OrbitControls rounds the focus a little on every turn. That is no pan.
      Math.hypot(panAnchor.x - orbit.target.x, panAnchor.z - orbit.target.z) >
        0.001
    ) {
      follow();
      panAnchor.copy(orbit.target);
    }
    dirty = true;
  });
  orbit.addEventListener("start", () => {
    flight = null;
    navigating = true;
    panAnchor = orbit.target.clone();
  });
  orbit.addEventListener("end", () => {
    navigating = false;
    dirty = true;
    orbit.update();
  });
  function pivot(x, z) {
    const next = new T.Vector3(x, height(x, z) + 9, z);
    move(next, cam.position.clone().sub(orbit.target).add(next));
  }
  let lastTap;
  canvas.addEventListener("pointerup", (e) => {
    if (e.button !== 0) return;
    if (
      lastTap &&
      e.timeStamp - lastTap.timeStamp < 350 &&
      Math.hypot(e.clientX - lastTap.clientX, e.clientY - lastTap.clientY) < 16
    ) {
      const point = pick(...ui.local(e));
      if (point) pivot(...point);
      lastTap = null;
    } else lastTap = e;
  });
  function inset(active, shift = 0.115) {
    if (!active && !cam.view?.enabled) return;
    if (active && w / h < 0.86) cam.setViewOffset(w, h, 0, h * shift, w, h);
    else cam.clearViewOffset();
    dirty = true;
  }
  function jump(f, action, withCard = true) {
    inset(withCard);
    if (withCard && w / h >= 0.86)
      cam.setViewOffset(
        w,
        h,
        -Math.min(140, w * 0.12),
        action === "Full" ? h * 0.035 : 0,
        w,
        h,
      );
    move(...frameFeature(f, action, height, cam));
  }
  function lodge(f) {
    inset(true);
    const target = new T.Vector3(f.x, height(f.x, f.z) + 12, f.z);
    const offset = f.view
      ? new T.Vector3(...f.view)
      : hero.clone().multiplyScalar(294).setY(184);
    move(target, target.clone().add(offset));
  }
  function zoom(factor) {
    const offset = cam.position.clone().sub(orbit.target);
    offset.setLength(clamp(offset.length() * factor, 42, 16500));
    const end = offset.add(orbit.target);
    end.y = Math.max(end.y, height(end.x, end.z) + 20);
    move(orbit.target.clone(), end);
  }
  function north() {
    const diff = cam.position.clone().sub(orbit.target);
    move(
      orbit.target.clone(),
      orbit.target
        .clone()
        .add(new T.Vector3(0, diff.y, Math.hypot(diff.x, diff.z))),
    );
  }
  /** Meters along a ray to the ground, or Infinity without any `within` a distance. */
  function groundAlong(from, way, within = 22000) {
    const at = (t) => v.copy(from).addScaledVector(way, t);
    for (let t = 4; t <= within; t += 16) {
      at(t);
      if (Math.max(Math.abs(v.x), Math.abs(v.z)) > radius) continue;
      if (v.y > height(v.x, v.z)) continue;
      let low = t - 16,
        high = t;
      for (let k = 0; k < 8; k++) {
        const mid = (low + high) * 0.5;
        at(mid);
        if (v.y > height(v.x, v.z)) low = mid;
        else high = mid;
      }
      return high;
    }
    return Infinity;
  }
  function pick(x, y) {
    pointer.set((2 * x) / w - 1, 1 - (2 * y) / h);
    ray.setFromCamera(pointer, cam);
    const { origin, direction } = ray.ray,
      t = groundAlong(origin, direction);
    if (t === Infinity) return;
    v.copy(origin).addScaledVector(direction, t);
    return [v.x, v.z];
  }
  let disposed = false,
    started = false,
    preparing = false,
    marksReady = false,
    stakesReady = false,
    raised = false;
  const later = window.requestIdleCallback ?? ((f) => setTimeout(f, 200));
  /** Compile the shader of marks, so that the first tap does not wait for it. */
  function readyMarks() {
    if (!marksReady) renderer.compile(marks.scene, cam);
    marksReady = true;
  }
  /** Compile the shaders of stakes, before one is planted or rises. */
  function expectStake() {
    readyMarks();
    if (stakesReady) return;
    stakesReady = true;
    const [seen, found] = stakes.shells;
    renderer.compile(seen, cam, transport);
    // The window under a pointer is a texture, which takes another program.
    renderer.setRenderTarget(rt);
    renderer.compile(found, cam, transport);
    renderer.setRenderTarget(null);
  }
  /** Ask for the inputs of every program. Each answer is kept. */
  function readInputs() {
    for (const program of renderer.info.programs) {
      program.getUniforms();
      program.getAttributes();
    }
  }
  const compiling = () => renderer.info.programs.some((p) => !p.isReady());
  /**
   * Wait for every shader. Reading a program's inputs would hold up the page until
   * the GPU has caught up, so let it catch up first.
   */
  async function caughtUp() {
    const pause = () => new Promise((r) => setTimeout(r, 8)),
      gl = context;
    while (!disposed && compiling()) await pause();
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (
      !disposed &&
      !gl.isContextLost() &&
      gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED
    )
      await pause();
    if (!disposed) gl.deleteSync(fence);
  }
  /**
   * Plant the stakes that the map has now. They rise once their shaders are on
   * the GPU, so that neither the start of a map nor any picture waits for them.
   */
  async function plant() {
    if (disposed) return;
    if (planted !== state.stakes) {
      stakes.plant((planted = state.stakes));
      if (!stakes.planted.length) return;
      renderer.initTexture(stakes.texture);
      mark();
      repaint = relabel = true;
    }
    if (raised || !stakes.planted.length) return;
    raised = true;
    expectStake();
    await caughtUp();
    if (disposed) return;
    readInputs();
    transport.add(stakes.group);
    repaint = true;
  }
  /**
   * Shape the ramps of the lifts and add their shadows. From the opening view they
   * are a few pixels, so the start of a map does not wait for them.
   */
  function grade() {
    graded = true;
    ramps.geometry.dispose();
    ramps.geometry = rampGeometry(lifts.ways, snow);
    ramps.visible = state.layers.lifts;
    liftShadows.add(lifts.casters());
    dirty = renderer.shadowMap.needsUpdate = true;
  }
  /** Get close-up lifts and the ways down from them ready in idle time. */
  function prepare() {
    if (!started || preparing) return;
    preparing = true;
    later(function next() {
      if (disposed) return;
      readyMarks();
      plant();
      const busy = flight || navigating || keys.size;
      if (!graded && !busy) grade();
      preparing = busy || lifts.prepare();
      if (preparing) later(next);
    });
  }
  const quad = new T.PlaneGeometry(),
    [toCanvas, toTarget] = picture.shaders.map((materials) => {
      const passes = new T.Scene();
      for (const material of materials) passes.add(new T.Mesh(quad, material));
      return passes;
    });
  /** Have the GPU compile all that needs no ground. */
  function compile() {
    renderer.setRenderTarget(rt);
    renderer.compile(scene, cam);
    renderer.compile(toTarget, cam);
    renderer.setRenderTarget(null);
    renderer.compile(transport, cam);
    renderer.compile(toCanvas, cam);
    if (mirror) renderer.compile(mirror, cam);
  }
  /** The same for a ground that stands on a stage of its own. */
  function compileGround(stage, { spare, ripples }) {
    renderer.setRenderTarget(rt);
    for (const root of [stage, spare])
      if (root) renderer.compile(root, cam, scene);
    renderer.setRenderTarget(null);
    renderer.compile(ripples, cam, transport);
  }
  /** What the renderer and the page hold for this map. */
  function dispose() {
    disposed = true;
    ride?.dispose();
    cancelAnimationFrame(frame);
    orbit.dispose();
    for (const root of [scene, casters.group, lines?.scene, transport, mirror])
      root?.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
        o.shadow?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
    disposeModels();
    for (const item of [land, streets, rt, picture, sky, lines, stakes, marks])
      item?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  /**
   * The ground has the largest shaders, and its parts come last. Compile those of
   * a ground with nothing on it, which are the same. The renderer keeps them as
   * long as a material has them, so this one stays until the real one took over.
   */
  function rehearse() {
    const stage = new T.Scene(),
      stand = landscape(
        stage,
        pack,
        rehearsal(pack, maskFormat(context)),
        context,
        light,
        { ...means, add() {}, wake() {} },
      );
    // One road and one span have the shaders of all.
    const sample = roads(
      stage,
      { ...pack, roads: pack.roads.slice(0, 1) },
      { spans: spans.slice(0, 1), points: [] },
      light,
      stand.fine,
      orbit,
    );
    // Ramps get their shape later, and their shader now.
    stage.add(createRamps(stand.air));
    compileGround(stage, stand);
    return () => {
      for (const root of [stage, stand.ripples])
        root.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
        });
      stand.dispose();
      sample.dispose();
      stage.clear();
    };
  }
  try {
    // Targets get their size before the GPU hears of them.
    resize();
    compile();
    await carryOn();
    const rehearsed = rehearse();
    const prepared = await landing;
    const stage = new T.Scene();
    land = landscape(stage, pack, prepared, context, light, means);
    ({ fine } = land);
    // Ramps stand on the drawn ground, also where stations moved a little.
    fine?.keep(lifts.footings);
    const { points } = prepared.lines;
    streets = roads(stage, pack, { spans, points }, light, fine, orbit);
    lines = snowLines(pack, prepared.lines, fine);
    ramps = createRamps(land.air);
    stage.add(ramps);
    compileGround(stage, land);
    renderer.compile(lines.scene, cam);
    // A context that came back has none of the shaders from before.
    if (forgot) {
      compile();
      casters.attach();
    }
    scene.add(...stage.children);
    transport.add(land.ripples);
    // The GPU must not be asked to delete what it already forgot.
    if (!forgot) rehearsed();
  } catch (error) {
    dispose();
    throw error;
  }
  canvas.removeEventListener("webglcontextrestored", forget);
  resize();
  update();
  camera(0, true);
  /**
   * Wait for every shader and finish the first frame, so the map appears
   * complete when the loading cover goes. Close-up lifts follow in idle time.
   */
  async function start() {
    await caughtUp();
    if (disposed) return;
    // That waits for the GPU, so do it behind the cover and not when the weather
    // or a layer first needs a program.
    readInputs();
    // Draw now. Browsers hold animation frames back in a background tab, and
    // in another site's frame that is scrolled out of view.
    render(performance.now());
    started = true;
    if (updateProps.load)
      later(async () => {
        if (disposed) return;
        if ((await updateProps.load({ surface, signal, fetch })) && !disposed)
          dirty = renderer.shadowMap.needsUpdate = true;
      });
    if (state.stakes.some((s) => s.shows())) setTimeout(plant);
    prepare();
  }
  // The GPU forgets shadows and global settings when it drops the page.
  canvas.addEventListener(
    "webglcontextrestored",
    () => {
      land.restore();
      sky.restore();
      depthOnly();
      casters.attach();
      picture.forget();
      renderer.shadowMap.needsUpdate = true;
      update();
    },
    { signal },
  );
  function focus(x, z, near) {
    const a = new T.Vector3(x, height(x, z) + (near ? 24 : 12), z);
    move(
      a,
      a
        .clone()
        .add(
          near
            ? new T.Vector3(104, 43, -18)
            : hero.clone().multiplyScalar(781).setY(480),
        ),
    );
  }
  return {
    start,
    drop,
    /** Something over the map changed. Labels find new places, and the ground stays. */
    redraw: () => (relabel = true),
    /** Put the ring at a place, as [x, z], or take it away. */
    spot(place) {
      if (marks.choose(place)) repaint = true;
    },
    /** Show where the visitor is, or null. */
    visit(at) {
      marks.visit(at);
      repaint = true;
    },
    /** The feature whose stake shows within `reach` pixels of a place. */
    stake: (x, y, reach) => stakes.at(x, y, reach, project, renderer),
    expectStake,
    jump,
    lodge,
    inset,
    copy,
    update,
    camera,
    zoom,
    north,
    pick,
    /** The lift within `reach` pixels of a place. See `pick` in lift-pick.js. */
    lift: (x, y, reach) =>
      lifts.pick({
        camera: cam,
        x,
        y,
        width: w,
        height: h,
        reach,
        ground: groundAlong,
      }),
    resize,
    focus,
    highlight,
    dispose,
  };
}
