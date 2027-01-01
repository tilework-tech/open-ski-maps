import * as T from "three";
import { prop } from "./astra/prop.js";
import { swap } from "./shader.js";

const timber = 0x452c2c,
  slate = 0x414455,
  snow = 0xe4eff9;
const siding = [0x975639, 0x804438, 0x745146, 0x526071];
const palette = new Map();
function rgb(hex) {
  if (!palette.has(hex))
    palette.set(
      hex,
      new T.Color(hex).toArray().map((c) => Math.round(255 * c)),
    );
  return palette.get(hex);
}

// Shared corners and flat fragment normals keep a whole village small.
// The spare color byte measures height above the masonry in half metres.
function village(group) {
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });
  material.onBeforeCompile = (s) => {
    s.fragmentShader = swap(
      s.fragmentShader,
      "#include <color_fragment>",
      `
   float h = vColor.a * 127.5 - 64.;
   float seam = max(.025, fwidth(h));
   vec3 stone = vec3(.116,.111,.137);
   float course = abs(fract(h * 1.4) - .5);
   float joint = (1.-smoothstep(.01, .02+seam, course)) * (1.-smoothstep(.02,.4,seam));
   diffuseColor.rgb *= mix(stone, vColor.rgb, smoothstep(-seam,seam,h)) * (1.-.13*joint);
   // Fascia shares vertices with both soffit and cap.
   if(h>=60.) diffuseColor.rgb=mix(vec3(.045,.031,.037),vec3(.78,.86,.94),smoothstep(61.7-seam,61.7+seam,h));
 `,
    );
  };
  // A village can have thousands of buildings. Fixed arrays hold as many corners
  // as 16 bits can number, and each mesh gets a copy of the part in use.
  const MOST = 1 << 16;
  let pos, color, indices;
  let points = 0,
    used = 0;
  function finish() {
    if (!used) return;
    const g = new T.BufferGeometry(),
      attribute = (array, size, whole) =>
        new T.BufferAttribute(array.slice(0, points * size), size, whole);
    g.setAttribute("position", attribute(pos, 3));
    g.setAttribute("color", attribute(color, 4, true));
    g.setIndex(new T.BufferAttribute(indices.slice(0, used), 1));
    const mesh = new T.Mesh(g, material);
    mesh.castShadow = true;
    group.add(mesh);
    points = used = 0;
  }
  function point(x, y, z, tint, h = 60) {
    pos[points * 3] = x;
    pos[points * 3 + 1] = y;
    pos[points * 3 + 2] = z;
    const [red, green, blue] = rgb(tint),
      at = points * 4;
    color[at] = red;
    color[at + 1] = green;
    color[at + 2] = blue;
    color[at + 3] = Math.max(0, Math.min(255, Math.round(128 + 2 * h)));
    return points++;
  }
  function triangle(a, b, c) {
    if (used + 3 > indices.length) {
      const more = new Uint16Array(indices.length * 2);
      more.set(indices);
      indices = more;
    }
    indices[used++] = a;
    indices[used++] = b;
    indices[used++] = c;
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  function build(path, high, height, detail) {
    pos ??= new Float32Array(3 * MOST);
    color ??= new Uint8Array(4 * MOST);
    indices ??= new Uint16Array(6 * MOST);
    // Four corners at each point of the outline and wherever the ridge cuts it, and
    // one where it cuts the roof.
    if (points + 10 * (path.length + 2) > MOST) finish();
    const outline = path.map(([x, z]) => new T.Vector2(x, -z));
    if (outline[0].equals(outline.at(-1))) outline.pop();
    if (T.ShapeUtils.isClockWise(outline)) outline.reverse();
    const ring = outline.map(({ x, y }, id) => ({ x, z: -y, id }));
    const edges = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length],
        u = b.x - a.x,
        v = b.z - a.z,
        w = Math.hypot(u, v);
      return { a, b, w, dx: u / (w || 1), dz: v / (w || 1) };
    });
    const front = edges.reduce((a, b) => (a.w > b.w ? a : b));
    let low = Infinity,
      top = -Infinity,
      sum = 0;
    for (const { a, b, w } of edges) {
      sum += height(a.x, a.z);
      const steps = Math.max(1, Math.ceil(w / 5));
      for (let i = 0; i < steps; i++) {
        const y = height(
          a.x + ((b.x - a.x) * i) / steps,
          a.z + ((b.z - a.z) * i) / steps,
        );
        low = Math.min(low, y);
        top = Math.max(top, y);
      }
    }
    const floor = Math.max(sum / ring.length, top - high * 0.56),
      plinth = floor + high * 0.16,
      eave = floor + high;
    const across = ({ x, z }) => z * front.dx - x * front.dz;
    const cross = ring.map(across),
      lo = Math.min(...cross),
      hi = Math.max(...cross),
      mid = (lo + hi) / 2;
    const pitch = Math.min(0.52, 18 / (hi - lo));
    const ridge = eave + (pitch * (hi - lo)) / 2;
    const wall =
      siding[Math.abs(Math.floor(front.a.x + front.a.z)) % siding.length];
    const wood = detail ? 0x965539 : wall;
    // Offset along the bisector. Limit the miter at acute corners and tiny notches.
    for (const [i, b] of edges.entries()) {
      const a = edges.at(i - 1),
        p = b.a;
      const reach = Math.min(detail ? 1.65 : 0.85, 0.4 * a.w, 0.4 * b.w);
      const scale = reach / Math.max(0.65, 1 + a.dx * b.dx + a.dz * b.dz);
      p.ox = p.x - (a.dz + b.dz) * scale;
      p.oz = p.z + (a.dx + b.dx) * scale;
      p.d = p.oz * front.dx - p.ox * front.dz - mid;
      outline[i].set(p.ox, -p.oz);
    }
    function corner(p) {
      const y = ridge - Math.abs(across(p) - mid) * pitch;
      const lip = ridge - Math.abs(p.d) * pitch;
      p.base = point(p.x, low - 6, p.z, wood, low - 6 - plinth);
      p.lintel = point(p.x, y - 0.6, p.z, wood, Math.min(59, y - 0.6 - plinth));
      p.soffit = point(p.ox, lip - 0.55, p.oz, timber);

      p.cap = point(p.ox, lip + 0.55, p.oz, snow, 63.5);
    }
    ring.forEach(corner);
    function join(a, b) {
      quad(a.base, b.base, b.lintel, a.lintel);
      quad(a.lintel, b.lintel, b.soffit, a.soffit);
      quad(a.soffit, b.soffit, b.cap, a.cap);
    }
    // Split the walls and every roof triangle on the same ridge, including
    // crossings inside concave outlines. Reuse intersections on shared edges.
    const cuts = new Map();
    function cut(a, b) {
      if (a.d < 0) [a, b] = [b, a];
      const key = a.id * ring.length + b.id;
      if (!cuts.has(key)) {
        const t = a.d / (a.d - b.d),
          lerp = (k) => a[k] + (b[k] - a[k]) * t;
        const p = {
          x: lerp("x"),
          z: lerp("z"),
          ox: lerp("ox"),
          oz: lerp("oz"),
          d: 0,
        };
        cuts.set(key, p);
      }
      return cuts.get(key);
    }
    const ends = [];
    for (const { a, b } of edges) {
      // Pair successive crossings, so a ridge never bridges a courtyard.
      if (detail && a.d < 0 !== b.d < 0) {
        const p = a.d === 0 ? a : b.d === 0 ? b : cut(a, b);
        ends.push(
          (p.ox - front.a.x) * front.dx + (p.oz - front.a.z) * front.dz,
        );
      }
      if (a.d * b.d < 0) {
        const p = cut(a, b);
        corner(p);
        join(a, p);
        join(p, b);
      } else join(a, b);
    }
    for (const tri of T.ShapeUtils.triangulateShape(outline, [])) {
      const face = tri.map((i) => ring[i]);
      if (face.every((v) => v.d >= 0) || face.every((v) => v.d <= 0)) {
        triangle(face[0].cap, face[1].cap, face[2].cap);
        continue;
      }
      for (const sign of [-1, 1]) {
        const poly = [];
        face.forEach((a, i) => {
          const b = face[(i + 1) % 3];
          if (a.d * sign >= 0) poly.push(a.cap);
          if (a.d * b.d < 0) {
            const p = cut(a, b);
            p.cap ??= point(p.ox, ridge + 0.55, p.oz, snow, 63.5);
            poly.push(p.cap);
          }
        });
        for (let j = 2; j < poly.length; j++)
          triangle(poly[0], poly[j - 1], poly[j]);
      }
    }
    return {
      edges,
      front,
      eave,
      plinth,
      floor,
      ridge,
      pitch,
      mid,
      across,
      ends: ends.sort((a, b) => a - b),
    };
  }
  return { build, finish };
}

// The frame shares its transform with the recessed pane. Local Z faces out.
function windowFrame() {
  const { part, finish } = prop();
  function bar(color, x, y, z, w, h, d) {
    const box = new T.BoxGeometry();
    // Keep the front and the long sides. The other faces are embedded
    // in masonry or covered by the adjoining bars.
    const normal = box.attributes.normal,
      indices = [];
    for (const i of box.index.array) {
      if (normal.getZ(i) > 0 || (w > h ? normal.getY(i) : normal.getX(i)))
        indices.push(i);
    }
    box.setIndex(indices);
    part(color, x, y, z, w, h, d, 0, box);
  }
  for (const side of [-1, 1]) {
    bar(timber, side * 0.5, 0, 0.78, 0.048, 1, 1.9);
    bar(side === 1 ? timber : 0xbd8152, 0, side * 0.5, 0.82, 1.08, 0.058, 2.2);
  }
  bar(slate, 0, 0, 0.67, 0.032, 1, 1.41);
  bar(slate, 0, 0.24, 0.67, 1, 0.031, 1.42);
  return finish();
}

function facades(group, height) {
  const frames = [],
    panes = [];
  const glass = new T.MeshBasicMaterial();
  glass.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying float reflection;\n" +
      swap(
        s.vertexShader,
        "#include <begin_vertex>",
        "#include <begin_vertex>\n reflection=position.y+.5;",
      );
    s.fragmentShader =
      "varying float reflection;\n" +
      swap(
        s.fragmentShader,
        "#include <color_fragment>",
        `
 #include <color_fragment>
 diffuseColor.rgb *= mix(vec3(.52,.58,.7), vec3(1.5,1.39,1.25), reflection);
 `,
      );
  };
  function decorate(
    { edges, front, eave, plinth, floor, ridge, pitch, mid, across, ends },
    lodge,
    detail,
  ) {
    const h = eave - plinth;
    for (const edge of edges) {
      const { a, dx, dz, w } = edge;
      if (w < 1.8) continue;
      const yaw = -Math.atan2(dz, dx);
      function part(t, y, out, width, high, depth, color) {
        const matrix = new T.Matrix4()
          .makeRotationY(yaw)
          .scale(new T.Vector3(width, high, depth))
          .setPosition(a.x + dx * t - dz * out, y, a.z + dz * t + dx * out);
        if (color) frames.push({ matrix, color });
        else panes.push(matrix);
      }
      if (!detail) {
        if (edge === front && w > 5)
          part(
            w / 2,
            plinth + h * 0.54,
            0.12,
            Math.min(7, w * 0.72),
            Math.min(h * 0.52, 4.8),
            0.22,
          );
        continue;
      }
      const entry = lodge && edge === front && w >= 10;
      const bays = Math.max(1, Math.round(w / 6));
      const width = w / bays;
      const rows = h > 13 ? 2 : 1,
        row = h / rows;
      part(w / 2, plinth, 0.17, w, 0.52, 0.66, slate);
      part(w / 2, eave - 1, 0.25, w, 0.74, 0.82, timber);
      if (rows > 1) part(w / 2, plinth + row, 0.25, w, 0.63, 0.88, timber);
      for (let i = 0; i <= bays; i++) {
        const t = i * width;
        const peak =
          ridge -
          Math.abs(across({ x: a.x + t * dx, z: a.z + t * dz }) - mid) * pitch -
          0.65;
        part(t, (peak + plinth) / 2, 0.24, 0.49, peak - plinth, 0.78, timber);
        if (i === bays || width < 3) continue;
        const center = t + width / 2;
        for (let j = 0; j < rows; j++) {
          if (entry && j === 0 && Math.abs(center - w / 2) < width * 0.5 + 2)
            continue;
          const wide = width * (lodge ? 0.81 : 0.67),
            tall = Math.min(6.7, row * 0.7);
          const y = plinth + (j + 0.48) * row;
          part(center, y, 0.1, wide, tall, 0.22);
        }
      }
      if (!entry) continue;
      const t = w / 2,
        deck = Math.min(19, w - 0.5);
      const porch = floor + 0.48;
      const awning = porch + Math.min(6.6, h * 0.61);
      part(t, porch - 0.42, 2.85, deck, 0.85, 6, 0x80503f);
      part(t, (porch + awning) / 2, 0.35, 4.8, awning - porch, 0.95, timber);
      part(t, (porch + awning) / 2, 0.88, 3.98, awning - porch - 0.7, 0.18);
      part(t, (porch + awning) / 2, 1, 0.19, awning - porch, 0.3, timber);
      part(t, awning, 2.84, 9, 0.55, 6, timber);
      part(t, awning + 0.5, 2.84, 9.35, 0.5, 6.38, snow);
      for (const side of [-1, 1]) {
        part(
          t + side * 3.7,
          (awning + porch) / 2,
          4.8,
          0.49,
          awning - porch,
          0.5,
          timber,
        );
        for (const offset of [3.7, deck / 2 - 0.36]) {
          const along = t + side * offset;
          const ground =
            height(a.x + dx * along - dz * 5.38, a.z + dz * along + dx * 5.38) -
            2;
          const top = porch + 1.8;
          if (ground < top)
            part(
              along,
              (ground + top) / 2,
              5.38,
              0.44,
              top - ground,
              0.45,
              timber,
            );
        }
        part(
          t + side * (deck / 4 + 1.75),
          porch + 1.73,
          5.38,
          deck / 2 - 3.5,
          0.22,
          0.4,
          0xbd8152,
        );
      }
      const center = mid - across(a);
      let span = 0,
        chimney;
      for (let i = 1; i < ends.length; i += 2) {
        const width = ends[i] - ends[i - 1];
        if (width < 1) continue;
        part(
          ends[i] - width / 2,
          ridge + 0.59,
          center,
          width,
          0.32,
          0.81,
          0xd6e5f2,
        );
        if (width > span) {
          span = width;
          chimney = ends[i] - width * 0.28;
        }
      }
      if (span > 7) {
        part(chimney, ridge + 1.3, center, 1.67, 4, 1.71, slate);
        part(chimney, ridge + 3.43, center, 2.2, 0.44, 2.2, timber);
        part(chimney, ridge + 3.77, center, 2.24, 0.26, 2.24, snow);
      }
    }
  }
  function finish() {
    for (const list of [frames, panes]) {
      if (!list.length) continue;
      const windows = list === panes;
      const mesh = new T.InstancedMesh(
        windows
          ? new T.PlaneGeometry().translate(0, 0, 0.5)
          : new T.BoxGeometry(),
        windows ? glass : new T.MeshLambertMaterial(),
        list.length,
      );
      list.forEach((v, i) => {
        mesh.setMatrixAt(i, windows ? v : v.matrix);
        mesh.setColorAt(
          i,
          windows
            ? new T.Color().setScalar(
                i % 7 === 0 ? 0.24 : i % 3 === 0 ? 0.62 : 1,
              )
            : new T.Color(v.color),
        );
      });
      mesh.castShadow = !windows;
      mesh.computeBoundingSphere();
      group.add(mesh);
      if (windows) {
        const trim = new T.InstancedMesh(
          windowFrame(),
          new T.MeshLambertMaterial({ vertexColors: true }),
          list.length,
        );
        trim.instanceMatrix = mesh.instanceMatrix;
        group.add(trim);
      }
    }
  }
  return { decorate, finish, glass };
}

function streetlights(scene, { roads, radius, height }) {
  const bulbs = [];
  for (const { path } of roads) {
    let next = 0;
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        dx = path[i][0] - x,
        dz = path[i][1] - z,
        d = Math.hypot(dx, dz);
      for (; next < d; next += 58) {
        const a = x + (dx * next) / d,
          b = z + (dz * next) / d;
        if (Math.max(Math.abs(a), Math.abs(b)) < radius - 20)
          bulbs.push(new T.Matrix4().makeTranslation(a, height(a, b) + 5, b));
      }
      next -= d;
    }
  }
  const material = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
  });
  material.color.setRGB(4, 1.87, 0.55);
  // Draw a warm point with a feathered rim. Let it cover a few pixels
  // at map scale, then ease down to a small bulb in a close view.
  material.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec2 bulb;\n" +
      swap(
        s.vertexShader,
        "#include <project_vertex>",
        `
      bulb=uv*2.-1.;
      vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
      mvPosition.xy+=position.xy*mix(.14,1.,smoothstep(80.,1550.,length(mvPosition.xyz)));
      gl_Position=projectionMatrix*mvPosition;
    `,
      );
    s.fragmentShader =
      "varying vec2 bulb;\n" +
      swap(
        s.fragmentShader,
        "#include <opaque_fragment>",
        `
      diffuseColor.a*=1.-smoothstep(.38,1.,length(bulb));
      #include <opaque_fragment>
    `,
      );
  };
  const lamp = new T.InstancedMesh(
    new T.PlaneGeometry(11.5, 11.5),
    material,
    bulbs.length,
  );
  bulbs.forEach((m, i) => lamp.setMatrixAt(i, m));
  // After water, which would paint over those in front of it.
  lamp.renderOrder = 6;
  scene.add(lamp);
  return lamp;
}

export function structures(scene, pack) {
  const group = new T.Group();
  scene.add(group);
  const shells = village(group),
    { decorate, finish, glass } = facades(group, pack.height);
  const labels = [
    ...pack.lodges,
    ...pack.places.filter((l) => l.kind !== "peak"),
  ];
  for (const { path, height_m = 12, name } of pack.buildings) {
    let x = 0,
      z = 0;
    for (const p of path) {
      x += p[0] / path.length;
      z += p[1] / path.length;
    }
    const within = (l, reach) =>
      (l.x - x) ** 2 + (l.z - z) ** 2 < reach * reach;
    const lodge = pack.lodges.some(
      (l) => (name && l.name === name) || within(l, 38),
    );
    const detail = lodge || labels.some((l) => within(l, 115));
    const building = shells.build(path, height_m, pack.height, detail);
    decorate(building, lodge, detail);
  }
  shells.finish();
  finish();
  const lamps = streetlights(scene, pack);
  return (state) => {
    group.visible = state.layers.places;
    lamps.visible = state.style === 3;
    glass.color.setRGB(
      ...(state.style === 3
        ? [2.7, 1.08, 0.3]
        : state.style === 1
          ? [0.082, 0.196, 0.295]
          : [1.66, 0.76, 0.25]),
    );
  };
}
