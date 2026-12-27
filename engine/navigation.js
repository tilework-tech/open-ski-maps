import * as T from "three";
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
  return [target, target.clone().add(offset)];
}
