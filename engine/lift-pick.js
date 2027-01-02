// Which lift is under a pointer in the 3D map. It looks at the models themselves,
// where they are now, and only when a pointer asks.
import * as T from "three";
import { FADE } from "./ribbons.js";

/** In how many slices, from bottom to top, the box of a model follows its shape. */
const SLICES = 10;
/** Half the width of a haul rope and of a rope tow, in meters. */
const ROPE = 0.25,
  TOW = 0.35;
/** A piece of carpet, one meter long, as ropes.js draws it. */
const CARPET = { distant: { mesh: { geometry: new T.BoxGeometry(1, 2, 6) } } };
/** This many CSS pixels from the middle of a line still count as on it. */
const ON = 3;
/**
 * How many pixels off a pointer counts that is in a gap of a model, such as the air
 * between the legs of a station, or on a model that reaches less than LARGE pixels
 * from its middle. A run right under the pointer then wins.
 */
const LOOSE = 4,
  LARGE = 24;
/** The ground may hide this much of the way to a lift that stands on it, in meters. */
const GRACE = 8;

/** How far the parts of a chair turn to open, in radians. */
export const OPEN = { Bar: 1.85, Hood: 1.15 };

const corners = [new T.Vector3(), new T.Vector3(), new T.Vector3()],
  touched = new T.Vector3(),
  measured = new WeakMap();
/**
 * The triangles of a model, the boxes of its slices, and how far it reaches from
 * its origin. A tower gets narrow boxes along its mast and wide ones at its
 * crossarm.
 */
function measure(geometry) {
  if (measured.has(geometry)) return measured.get(geometry);
  const shapes = [[geometry, new T.Matrix4()]],
    whole = new T.Box3();
  // Bars and hoods move, so make room for them both open and closed.
  for (const { name, origin, shape } of geometry.userData.joints ?? [])
    for (const turn of new Set([0, OPEN[name] ?? 0]))
      shapes.push([
        shape,
        new T.Matrix4().makeRotationZ(turn).setPosition(origin),
      ]);
  for (const [{ attributes }, pose] of shapes)
    whole.union(
      new T.Box3()
        .setFromBufferAttribute(attributes.position)
        .applyMatrix4(pose),
    );
  const low = whole.min.y,
    step = (whole.max.y - low) / SLICES,
    slices = Array.from({ length: SLICES }, () => new T.Box3()),
    slice = (y) =>
      T.MathUtils.clamp(Math.floor((y - low) / step), 0, SLICES - 1);
  const p = new T.Vector3();
  /** Add an edge of a triangle to each slice that it passes. */
  function edge(a, b) {
    if (a.y > b.y) [a, b] = [b, a];
    for (let k = slice(a.y); k <= slice(b.y); k++)
      for (const y of [low + k * step, low + (k + 1) * step]) {
        const part = b.y > a.y ? (y - a.y) / (b.y - a.y) : +(y > a.y);
        slices[k].expandByPoint(
          p.lerpVectors(a, b, T.MathUtils.clamp(part, 0, 1)),
        );
      }
  }
  const triangles = new Float32Array(
    shapes.reduce((sum, [{ index }]) => sum + index.count * 3, 0),
  );
  let at = 0;
  for (const [{ attributes, index }, pose] of shapes)
    for (let i = 0; i < index.count; i += 3) {
      corners.forEach((c, j) =>
        c
          .fromBufferAttribute(attributes.position, index.array[i + j])
          .applyMatrix4(pose)
          .toArray(triangles, at + j * 3),
      );
      corners.forEach((c, j) => edge(c, corners[(j + 1) % 3]));
      at += 9;
    }
  const made = {
    triangles,
    boxes: slices.filter((box) => !box.isEmpty()),
    reach: Math.hypot(
      ...["x", "y", "z"].map((k) =>
        Math.max(Math.abs(whole.min[k]), Math.abs(whole.max[k])),
      ),
    ),
  };
  measured.set(geometry, made);
  return made;
}

/** How often the direction of a ray fits between its origin and a model. */
function surface(triangles, ray) {
  const [a, b, c] = corners,
    squared = ray.direction.lengthSq();
  let first = Infinity;
  for (let i = 0; i < triangles.length; i += 9) {
    a.fromArray(triangles, i);
    b.fromArray(triangles, i + 3);
    c.fromArray(triangles, i + 6);
    if (!ray.intersectTriangle(a, b, c, false, touched)) continue;
    first = Math.min(
      first,
      touched.sub(ray.origin).dot(ray.direction) / squared,
    );
  }
  return first;
}

/** The most detailed model of a part that is ready, which is the one seen close up. */
const shape = ({ near, distant }) =>
  measure((near?.[0]?.mesh ?? distant.mesh).geometry);

/** Where a model stands, as `put` in lifts.js draws it. */
const stand = (frame, { x, y, z }, cos, sin, wide, tall) =>
  frame.set(
    ...[cos * wide, 0, sin * wide, x],
    ...[0, tall, 0, y],
    ...[-sin * wide, 0, cos * wide, z],
    ...[0, 0, 0, 1],
  );

/**
 * Returns the `pick` of the lifts that `createLifts` has laid out. `support`,
 * `served`, `moving` and `cables` are its own lists, and `decks` the parts that
 * draw the landings at the base and the top. `ramps` gives the shape of each ramp.
 */
export function picker({
  group,
  paths,
  support,
  served,
  moving,
  cables,
  decks,
  ramps,
  scale,
}) {
  const frame = new T.Matrix4(),
    inverse = new T.Matrix4(),
    seen = new T.Matrix4(),
    caster = new T.Raycaster(),
    local = new T.Ray(),
    ahead = new T.Vector3(),
    middle = new T.Vector3(),
    point = new T.Vector3(),
    spot = new T.Vector3();
  let still; // What never moves, by lift, once a pointer asks for it.
  function settle() {
    still = paths.map((path) => ({
      path,
      ropes: [],
      solids: [],
      around: new T.Sphere().setFromPoints(path.points),
    }));
    const of = new Map(still.map((part) => [part.path, part]));
    const add = (path, model, matrix, loose = false) =>
      of.get(path).solids.push({
        model,
        loose,
        matrix,
        center: new T.Vector3().setFromMatrixPosition(matrix),
        size: matrix.getMaxScaleOnAxis(),
      });
    for (const { path, pool, p, cos, sin, sy } of support)
      add(path, pool, stand(new T.Matrix4(), p, cos, sin, scale, sy));
    for (const { path, pads } of served)
      for (const { top, floor, cos, sin } of pads) {
        const frame = stand(new T.Matrix4(), floor, cos, sin, scale, scale);
        add(path, { distant: decks[+top] }, frame);
      }
    for (const { path, geometry } of ramps()) {
      // Every model has its origin in it, which tells how large it looks.
      geometry.computeBoundingSphere();
      const { x, y, z } = geometry.boundingSphere.center;
      geometry.translate(-x, -y, -z);
      add(
        path,
        { distant: { mesh: { geometry } } },
        new T.Matrix4().makeTranslation(x, y, z),
        true, // Runs cross this snow, and their lines can lie on top of it.
      );
    }
    const along = new T.Vector3(),
      turn = new T.Quaternion();
    for (const { a, b, path } of cables) {
      const radius = path.carpet
        ? path.lift.surface === "rope"
          ? TOW
          : 0
        : ROPE;
      of.get(path).ropes.push({ a, b, radius });
      if (radius) continue;
      const length = along.subVectors(b, a).length();
      turn.setFromUnitVectors(ahead.set(1, 0, 0), along.normalize());
      add(
        path,
        CARPET,
        new T.Matrix4().compose(
          a.clone().lerp(b, 0.5),
          turn,
          new T.Vector3(length, 1, 1),
        ),
      );
    }
    for (const { solids, around } of still)
      for (const { model, center, size } of solids)
        around.radius = Math.max(
          around.radius,
          around.center.distanceTo(center) + shape(model).reach * size,
        );
  }

  /**
   * The lift under a pointer at (x, y), in CSS pixels of a picture that is `width`
   * by `height`, or null. `reach` is how many pixels off it may be.
   *
   * `apart` is how far off it is, for a choice between a lift and something else.
   * `direct` says whether the pointer is on the lift itself. `ground(from, way,
   * within)` gives the meters along a ray to the ground, or Infinity.
   */
  return function pick({ camera, x, y, width, height, reach, ground }) {
    if (!group.visible) return null;
    if (!still) settle();
    caster.setFromCamera(
      { x: (2 * x) / width - 1, y: 1 - (2 * y) / height },
      camera,
    );
    const { origin: eye, direction: way } = caster.ray,
      { near } = camera,
      // Pixels per meter, one meter from the eye.
      focal = (height / 2) * camera.projectionMatrix.elements[5],
      e = seen.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ).elements,
      land = ground(eye, way);
    camera.getWorldDirection(ahead);
    let best = null,
      range = Infinity;
    /** Keep a lift that is closer to the pointer, or as close and in front. */
    function offer({ lift }, apart, away, direct, place) {
      const known = best?.lift === lift && best.direct,
        better =
          !best || apart < best.apart || (apart === best.apart && away < range);
      // Something beside the pointer can be closer than a gap right under it.
      if (
        apart > reach ||
        !(better || (direct && best.lift === lift && !known))
      )
        return;
      // Beside the lift, the ground under the pointer is not what could hide it.
      const clear = place
        ? ground(eye, spot.subVectors(place, eye).normalize(), away)
        : land;
      if (clear + GRACE < away) return;
      if (better) {
        best = { lift, apart, direct };
        range = away;
      }
      best.direct ||= known || direct;
    }
    /** Whether a sphere comes close enough to the pointer to look at what it holds. */
    function within(center, radius) {
      const along = middle.subVectors(center, eye).dot(way);
      if (along + radius < near) return false;
      const aside = Math.sqrt(Math.max(0, middle.lengthSq() - along * along));
      // At the sides of a wide picture, a pixel covers a smaller angle.
      return (
        aside - radius < (2 * reach * (Math.max(along, 0) + radius)) / focal
      );
    }
    /** Whether the pointer is on a model, or else how far off its closest box is. */
    function solid(path, { triangles, boxes }, matrix, radius, loose) {
      local.copy(caster.ray);
      inverse.copy(matrix).invert();
      local.origin.applyMatrix4(inverse);
      // Not a unit vector, so that distances along it stay those of the map.
      const { x, y, z } = way,
        back = inverse.elements;
      local.direction.set(
        back[0] * x + back[4] * y + back[8] * z,
        back[1] * x + back[5] * y + back[9] * z,
        back[2] * x + back[6] * y + back[10] * z,
      );
      let enter = Infinity,
        inside = false;
      for (const box of boxes)
        if (box.containsPoint(local.origin)) inside = true;
        else if (local.intersectBox(box, point))
          enter = Math.min(enter, point.applyMatrix4(matrix).distanceTo(eye));
      if (inside || enter < Infinity) {
        const away = surface(triangles, local),
          on = (radius * focal) / away > LARGE,
          // Any run in reach wins over a ramp of snow.
          gap = loose ? reach : LOOSE;
        if (away < Infinity)
          return offer(path, on && !loose ? 0 : gap, away, true);
        if (enter < Infinity) return offer(path, gap, enter, true);
      }
      // The snow beside a ramp is just snow.
      if (loose) return;
      for (const box of boxes) {
        // An eye between the legs of a station is in its box, and not beside it.
        if (box.containsPoint(local.origin)) continue;
        // Step between the closest places on the ray and in the box.
        let t = Math.max(
          near,
          middle.setFromMatrixPosition(matrix).sub(eye).dot(way),
        );
        for (let i = 0; i < 8; i++) {
          local.at(t, point);
          box.clampPoint(point, point).applyMatrix4(matrix);
          t = Math.max(near, middle.subVectors(point, eye).dot(way));
        }
        const deep = middle.dot(ahead);
        if (deep < near) continue;
        const apart = (caster.ray.at(t, spot).distanceTo(point) * focal) / deep;
        offer(path, apart, middle.length(), false, point);
      }
    }
    /** A piece of a rope, measured on the picture from where the eye sees it. */
    function rope(path, a, b, radius, from = near) {
      let u = e[0] * a.x + e[4] * a.y + e[8] * a.z + e[12],
        v = e[1] * a.x + e[5] * a.y + e[9] * a.z + e[13],
        w = e[3] * a.x + e[7] * a.y + e[11] * a.z + e[15],
        p = e[0] * b.x + e[4] * b.y + e[8] * b.z + e[12],
        q = e[1] * b.x + e[5] * b.y + e[9] * b.z + e[13],
        r = e[3] * b.x + e[7] * b.y + e[11] * b.z + e[15];
      if (w < from && r < from) return;
      // Leave out what is behind the eye, where nothing has a place on the picture.
      let start = 0,
        end = 1;
      if (w < from) {
        start = (from - w) / (r - w);
        [u, v, w] = [u + (p - u) * start, v + (q - v) * start, from];
      } else if (r < from) {
        end = (from - w) / (r - w);
        [p, q, r] = [u + (p - u) * end, v + (q - v) * end, from];
      }
      u = ((1 + u / w) / 2) * width;
      v = ((1 - v / w) / 2) * height;
      const dx = ((1 + p / r) / 2) * width - u,
        dy = ((1 - q / r) / 2) * height - v,
        s = T.MathUtils.clamp(
          ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1),
          0,
          1,
        ),
        // Halfway on the picture is not halfway along the rope.
        part = (s * w) / ((1 - s) * r + s * w),
        deep = w + (r - w) * part,
        aside = Math.hypot(x - u - dx * s, y - v - dy * s),
        apart = Math.max(0, aside - (radius * focal) / deep);
      if (apart > reach) return;
      point.lerpVectors(a, b, start + (end - start) * part);
      offer(path, apart, point.distanceTo(eye), apart <= ON, point);
    }
    for (const { path, ropes, solids, around } of still) {
      if (!within(around.center, around.radius)) continue;
      for (const { model, matrix, center, size, loose } of solids) {
        const made = shape(model),
          radius = made.reach * size;
        if (within(center, radius)) solid(path, made, matrix, radius, loose);
      }
      for (const { a, b, radius } of ropes) rope(path, a, b, radius);
      // The status shows between the two cables, where it is far enough away.
      const { points } = path;
      for (let i = 1; i < points.length; i++)
        rope(path, points[i - 1], points[i], 0, FADE[0]);
    }
    for (const { path, models, segments, at, offset, size } of moving)
      models.forEach((model, i) => {
        const s = at(offset, i),
          { a, b, start, distance, cos, sin } = segments.findLast(
            (segment) => segment.start <= s,
          ),
          made = shape(model),
          wide = scale * size,
          radius = made.reach * wide;
        spot.lerpVectors(a, b, (s - start) / distance);
        if (within(spot, radius))
          solid(path, made, stand(frame, spot, cos, sin, wide, wide), radius);
      });
    return best;
  };
}
