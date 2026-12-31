import * as T from "three";
/** The least height of the eye above the ground, in meters. */
const CLEAR_OF_GROUND = 30;
export const distance = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
export function endpoints(f, height) {
  const a = f.path[0],
    b = f.path.at(-1);
  return height(...a) > height(...b) ? [a, b] : [b, a];
}
export function frameFeature(f, action, height, cam) {
  const [top, bottom] = endpoints(f, height);
  const vector = ([x, z]) => new T.Vector3(x, height(x, z), z);
  const up = vector(top).sub(vector(bottom));
  up.y = 0;
  up.normalize();
  if (!up.lengthSq()) up.x = 1;
  const across = new T.Vector3(-up.z, 0, up.x);
  const mobile = cam.aspect < 0.86;
  let target, offset;
  if (action === "Park") {
    const line = course(f.path, height);
    if (line) {
      const { x, z, dx, dz } = line.at(line.length / 2);
      target = vector([x, z]);
      const side = mobile ? 0.32 : 0.86;
      offset = new T.Vector3(
        dx + dz * side,
        0.52,
        dz - dx * side,
      ).multiplyScalar(mobile ? 92 : 115);
      return [target, target.clone().add(offset)];
    }
  }
  if (action === "Full") {
    const points = f.path.map(vector);
    const box = new T.Box3().setFromPoints(points);
    target = box.getCenter(new T.Vector3());
    const eye = mobile
      ? up.clone().negate().addScaledVector(across, 0.22)
      : across.clone().addScaledVector(up, -0.45);
    eye.y = 1.45;
    eye.normalize();
    const right = new T.Vector3().crossVectors(cam.up, eye).normalize();
    const vertical = new T.Vector3().crossVectors(eye, right);
    const tan = Math.tan((cam.fov * Math.PI) / 360);
    let distance = 180;
    for (const p of points) {
      const d = p.sub(target);
      distance = Math.max(
        distance,
        d.dot(eye) +
          Math.max(
            (Math.abs(d.dot(right)) + 32) /
              (tan * cam.aspect * (mobile ? 0.75 : 0.57)),
            (Math.abs(d.dot(vertical)) + 44) / (tan * (mobile ? 0.37 : 0.51)),
          ),
      );
    }
    offset = eye.multiplyScalar(distance);
  } else {
    const base = action === "Bottom";
    target = vector(base ? bottom : top);
    if (f.type === "lift") {
      const side = f.queue === "left" ? -1 : 1;
      const path = f.path;
      const start = base ? 0 : path.length - 1;
      const along = vector(path[start + (base ? 1 : -1)]).sub(
        vector(path[start]),
      );
      along.y = 0;
      along.normalize();
      const right = new T.Vector3(-along.z, 0, along.x);
      if (base)
        target.addScaledVector(along, -23).addScaledVector(right, 11 * side);
      target.y =
        height(target.x, target.z) + (base ? (f.clearance_m ? 15 : 8) : 16);
      offset = right
        .multiplyScalar(side * (mobile ? 105 : 85))
        .addScaledVector(along, base ? (mobile ? -97 : -78) : 77);
      offset.y = base ? (mobile ? 69 : 53) : 61;
    } else {
      offset = up
        .clone()
        .multiplyScalar(base ? -195 : 182)
        .addScaledVector(across, 54);
      offset.y = base ? 133 : 243;
    }
  }
  const eye = target.clone().add(offset);
  // In a narrow valley the far slope or a spur can stand in the way. Raise the
  // eye until the line to the target passes over the ground.
  if (action !== "Full")
    for (let t = 0.2; t < 1.01; t += 0.1) {
      const ground = height(target.x + offset.x * t, target.z + offset.z * t);
      eye.y = Math.max(
        eye.y,
        target.y + (ground - target.y) / t + CLEAR_OF_GROUND,
      );
    }
  return [target, eye];
}

/** Distance and downhill direction on a mapped line in the horizontal plane. */
export function course(path, height) {
  if (height(...path[0]) < height(...path.at(-1))) path = path.toReversed();
  const curve = new T.CurvePath();
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      [u, v] = path[i];
    if (x === u && z === v) continue;
    curve.add(new T.LineCurve(new T.Vector2(x, z), new T.Vector2(u, v)));
  }
  const length = curve.getLength();
  if (!(length > 0)) return null;
  return {
    length,
    at(d) {
      const point = (s) => curve.getPoint(T.MathUtils.clamp(s / length, 0, 1));
      const { x, y: z } = point(d);
      const { x: dx, y: dz } = point(d + 4)
        .sub(point(d - 4))
        .normalize();
      return { x, z, dx, dz };
    },
  };
}
