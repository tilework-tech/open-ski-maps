import * as T from "three";

const rubber = 0x192031,
  iron = 0x3c495f,
  steel = 0x8094a7,
  chrome = 0xc6d8e0,
  red = 0xe83b24,
  shadow = 0x9d2125,
  orange = 0xffa424,
  lamp = 0xfff5ce;

/** The middle of the amber lens on the mast. */
export const BEACON = [0, 3.95, 0];
// Nothing else has the color of the lens. The shader of the fleet lights it.
const lens = 0xff00ff;

// Metres, +X forward. Share vertices around a bend, split at the seams
// between panels. The last coordinate is the amount of light reaching a corner.
export function machine() {
  const positions = [],
    colors = [],
    indices = [],
    paint = new T.Color();
  function vertex(color, [x, y, z, light = 1]) {
    positions.push(x, y, z);
    paint.setHex(color).multiplyScalar(light);
    colors.push(
      Math.round(paint.r * 255),
      Math.round(paint.g * 255),
      Math.round(paint.b * 255),
      255,
    );
    return positions.length / 3 - 1;
  }
  function cap(row) {
    for (let i = 2; i < row.length; i++)
      indices.push(row[0], row[i - 1], row[i]);
  }
  function panel(color, ...points) {
    cap(points.map((p) => vertex(color, p)));
  }
  function join(a, b, closed = true) {
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % a.length;
      indices.push(a[i], a[j], b[j], a[i], b[j], b[i]);
    }
  }
  function shell(color, rows, ends = true) {
    let prev;
    for (const row of rows) {
      const next = row.map((p) => vertex(color, p));
      if (prev) join(prev, next);
      else if (ends) cap([...next].reverse());
      prev = next;
    }
    if (ends) cap(prev);
  }
  function both(draw) {
    const start = positions.length,
      first = indices.length;
    draw();
    const end = positions.length,
      offset = (end - start) / 3,
      stop = indices.length;
    for (let i = start; i < end; i += 3)
      positions.push(positions[i], positions[i + 1], -positions[i + 2]);
    colors.push(...colors.slice((start / 3) * 4));
    for (let i = first; i < stop; i += 3)
      indices.push(
        indices[i] + offset,
        indices[i + 2] + offset,
        indices[i + 1] + offset,
      );
  }
  // A folded sheet drawn from its side profile, from left to right.
  function sheet(color, profile, left, right, shift = 0) {
    const row = (z, dx) =>
      profile.map(([x, y, light]) => vertex(color, [x + dx, y, z, light]));
    join(row(left, 0), row(right, shift), false);
  }
  const circle = (n, point) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((i + 0.5) * 2 * Math.PI) / n;
      return point(Math.cos(a), Math.sin(a));
    });
  function rod(color, a, b, r, n = 5, tip = r) {
    const axis = new T.Vector3()
      .subVectors(new T.Vector3(...b), new T.Vector3(...a))
      .normalize();
    const u = new T.Vector3(
      0,
      Math.abs(axis.z) > 0.9 ? 1 : 0,
      Math.abs(axis.z) > 0.9 ? 0 : 1,
    )
      .cross(axis)
      .normalize();
    const v = new T.Vector3().crossVectors(axis, u);
    const ring = (p, radius) =>
      circle(n, (c, s) =>
        new T.Vector3(...p)
          .addScaledVector(u, c * radius)
          .addScaledVector(v, s * radius)
          .toArray(),
      );
    shell(color, [ring(a, r), ring(b, tip)]);
  }
  // Horizontal sections with chamfered corners.
  function deck(y, back, front, w, cut, light = 1) {
    return [
      [front, w - cut],
      [front, -w + cut],
      [front - cut, -w],
      [back + cut, -w],
      [back, -w + cut],
      [back, w - cut],
      [back + cut, w],
      [front - cut, w],
    ].map(([x, z]) => [x, y, z, light]);
  }
  function ram(a, b) {
    const end = a.map((x, i) => x + 0.61 * (b[i] - x));
    rod(chrome, end, b, 0.052, 6);
    rod(iron, a, end, 0.095, 6);
    rod(
      red,
      end,
      end.map((x, i) => x + 0.06 * (a[i] - x)),
      0.105,
      6,
    );
  }
  // Sill, wraparound bumper, engine cover and roof all break at the same shoulders.
  shell(rubber, [
    deck(0.57, -2.3, 2.35, 1, 0.23),
    deck(1.26, -2.6, 2.52, 1.38, 0.23),
  ]);
  shell(red, [
    deck(1.25, -2.6, 2.49, 1.31, 0.2, 0.45),
    deck(1.42, -2.69, 2.57, 1.43, 0.25),
    deck(1.61, -2.69, 2.55, 1.43, 0.25),
  ]);
  shell(red, [
    deck(1.57, -2.57, 0, 1.28, 0.15, 0.56),
    deck(1.98, -2.45, 0, 1.25, 0.18),
    deck(2.18, -2.11, 0, 1.12, 0.18),
  ]);
  shell(red, [
    deck(1.58, -0.37, 2.45, 1.43, 0.25, 0.6),
    deck(1.96, -0.32, 2.44, 1.46, 0.3),
    deck(2.11, -0.31, 2.33, 1.39, 0.29),
  ]);
  sheet(
    rubber,
    [
      [2.55, 1.56],
      [2.49, 1.88],
      [2.41, 2],
    ],
    -0.72,
    0.72,
  );
  for (let i = 0; i < 3; i++)
    rod(
      iron,
      [2.56 - 0.019 * i, 1.65 + 0.087 * i, -0.62],
      [2.56 - 0.019 * i, 1.65 + 0.087 * i, 0.62],
      0.024,
      4,
    );
  // Recessed glass. A dark dashboard, sky reflected above the horizon
  // and a shaded strip under the brow give the cab depth even at night.
  const low = deck(2.05, -0.3, 2.39, 1.4, 0.32),
    high = deck(3.27, -0.18, 1.87, 1.26, 0.23);
  shell(rubber, [low, high]);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    function pane(s, t) {
      return [0, 1, 2].map(
        (k) =>
          1.009 *
          ((1 - t) * (low[i][k] * (1 - s) + low[j][k] * s) +
            t * (high[i][k] * (1 - s) + high[j][k] * s)),
      );
    }
    const margin =
      0.038 / Math.hypot(low[i][0] - low[j][0], low[i][2] - low[j][2]);
    const glass = (a, b) => {
      let last;
      for (const [t, color] of [
        [0.04, 0x132134],
        [0.18, 0x1e344a],
        [0.53, 0x28506c],
        [0.57, 0x629aba],
        [0.89, 0x41799a],
        [0.96, 0x21384e],
      ]) {
        const line = [vertex(color, pane(a, t)), vertex(color, pane(b, t))];
        if (last) join(last, line, false);
        last = line;
      }
    };
    if (i === 2 || i === 6) {
      const post = i === 2 ? 0.38 : 0.62;
      glass(margin, post - margin);
      glass(post + margin, 1 - margin);
    } else glass(margin, 1 - margin);
  }
  rod(rubber, [2.4, 2.09, 0], [1.89, 3.26, 0], 0.034, 4);
  shell(rubber, [
    deck(3.22, -0.28, 2, 1.37, 0.25),
    deck(3.36, -0.4, 2.17, 1.51, 0.28),
  ]);
  shell(red, [
    deck(3.34, -0.41, 2.17, 1.51, 0.28, 0.72),
    deck(3.46, -0.4, 2.13, 1.48, 0.29),
    deck(3.57, -0.21, 1.9, 1.28, 0.32),
  ]);
  sheet(
    rubber,
    [
      [2.18, 3.28],
      [2.2, 3.45],
      [2.09, 3.52],
      [1.9, 3.55],
    ],
    -1.19,
    1.19,
  );
  for (let i = -4; i <= 4; i++)
    sheet(
      lamp,
      [
        [2.204, 3.33],
        [2.219, 3.43],
      ],
      i * 0.25 - 0.105,
      i * 0.25 + 0.105,
    );
  shell(shadow, [
    deck(3.563, 0.37, 1.46, 0.82, 0.14),
    deck(3.586, 0.38, 1.45, 0.81, 0.14),
  ]);
  shell(red, [
    deck(3.585, 0.403, 1.431, 0.78, 0.13),
    deck(3.625, 0.45, 1.38, 0.72, 0.12),
  ]);
  rod(iron, [0, 3.49, 0], [0, 3.82, 0], 0.135, 8, 0.09);
  rod(rubber, [0, 3.75, 0], [0, 3.83, 0], 0.236, 10);
  rod(orange, [0, 4.07, 0], [0, 4.115, 0], 0.17, 10, 0.12);
  sheet(
    rubber,
    [
      [-2.525, 1.85],
      [-2.6, 1.625],
    ],
    -0.62,
    0.62,
  );
  for (let i = 0; i < 3; i++)
    rod(
      steel,
      [-2.605 + 0.021 * i, 1.66 + 0.071 * i, -0.57],
      [-2.605 + 0.021 * i, 1.66 + 0.071 * i, 0.57],
      0.019,
      4,
    );
  rod(iron, [-0.68, 2, 0.92], [-0.68, 2.84, 0.92], 0.106, 8);
  rod(steel, [-0.68, 2.79, 0.92], [-0.81, 3.03, 0.92], 0.106, 8);
  both(() => {
    // Door jamb, wiper, wing mirror and arm.
    rod(red, [-0.22, 2, 1.35], [-0.12, 3.27, 1.24], 0.086);
    rod(rubber, [2.31, 2.13, 0.89], [2.43, 2.13, 0.89], 0.051);
    rod(iron, [2.43, 2.13, 0.89], [2.1, 2.88, 0.28], 0.024, 4);
    rod(rubber, [2.33, 2.38, 0.33], [2.076, 2.968, 0.269], 0.022, 4);
    rod(iron, [1.67, 3.14, 1.25], [1.86, 3.07, 1.81], 0.048);
    rod(rubber, [1.86, 3.09, 1.81], [1.88, 2.64, 1.81], 0.124, 6, 0.105);
    panel(
      steel,
      [1.76, 2.7, 1.73],
      [1.76, 2.7, 1.89],
      [1.74, 3.02, 1.89],
      [1.74, 3.02, 1.73],
    );
    sheet(
      rubber,
      [
        [2.48, 1.74],
        [2.52, 1.98],
        [2.38, 2.08],
      ],
      0.74,
      1.25,
    );
    for (const z of [0.79, 1.02])
      sheet(
        lamp,
        [
          [2.515, 1.87],
          [2.53, 1.981],
          [2.48, 2.014],
        ],
        z,
        z + 0.19,
      );
    panel(
      shadow,
      [0.68, 1.65, 1.465],
      [1.96, 1.65, 1.465],
      [1.96, 1.71, 1.465],
      [0.68, 1.71, 1.465],
    );
    rod(rubber, [0.63, 1.957, 1.47], [0.87, 1.957, 1.47], 0.035, 4);
    panel(
      chrome,
      [1.4, 1.78, 1.465],
      [2.13, 1.78, 1.465],
      [2.13, 1.87, 1.465],
      [1.58, 1.87, 1.465],
    );
    for (let i = 0; i < 6; i++) {
      const x = -2.17 + i * 0.195;
      panel(
        rubber,
        [x, 1.66, 1.302],
        [x + 0.11, 1.66, 1.302],
        [x + 0.22, 1.98, 1.26],
        [x + 0.11, 1.98, 1.26],
      );
    }
    rod(steel, [-2.3, 2.3, 1.11], [-0.57, 2.3, 1.11], 0.044);
    for (const x of [-2.27, -0.6])
      rod(iron, [x, 1.94, 1.11], [x, 2.32, 1.11], 0.045);
    sheet(
      rubber,
      [
        [-2.61, 1.84],
        [-2.68, 1.55],
      ],
      0.66,
      1.13,
    );
    sheet(
      0xff3642,
      [
        [-2.65, 1.77],
        [-2.68, 1.66],
      ],
      0.72,
      1.08,
    );
    sheet(
      lamp,
      [
        [-0.39, 3.39],
        [-0.4, 3.31],
      ],
      0.78,
      1.05,
    );
    track();
    blade();
    tiller();
  });

  function track() {
    const path = [
      [-1.56, 0.09],
      [1.56, 0.09],
      [2.31, 0.29],
      [2.54, 0.47],
      [2.61, 0.73],
      [2.53, 1],
      [2.32, 1.16],
      [2.12, 1.19],
      [-2.12, 1.19],
      [-2.32, 1.16],
      [-2.53, 1],
      [-2.61, 0.73],
      [-2.54, 0.47],
      [-2.31, 0.29],
    ];
    const belt = (z, inset, light) =>
      path.map(([x, y]) => [
        x * (1 - 0.045 * inset),
        y + (0.64 - y) * 0.21 * inset,
        z,
        light,
      ]);
    shell(
      rubber,
      [
        belt(1, 0, 0.5),
        belt(2.31, 0, 1),
        belt(2.31, 1, 0.75),
        belt(2.12, 1, 0.35),
      ],
      false,
    );
    cap(belt(2.08, 0, 0.38).map((p) => vertex(rubber, p)));
    // Advance along the belt by distance. The bent aluminium bars project
    // just beyond the rubber, including on the return and under the wheels.
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i],
        [end, top] = path[(i + 1) % path.length],
        length = Math.hypot(end - x, top - y);
      const dx = (end - x) / length,
        dy = (top - y) / length,
        count = Math.round(length / 0.32);
      for (let j = 0; j < count; j++) {
        const at = ((j + 0.5) * length) / count;
        const row = (z) =>
          [
            [-0.072, -0.01, 0.49],
            [0.015, 0.083, 1],
            [0.061, -0.01, 0.65],
          ].map(([d, h, l]) => {
            const t = at + d + 0.055 * (z - 1.65);
            return vertex(steel, [
              x + t * dx + h * dy,
              y + t * dy - h * dx,
              z,
              l,
            ]);
          });
        const end = row(2.37);
        join(row(0.96), end, false);
        cap(end);
      }
    }
    for (const x of [-2.15, -1.41, -0.47, 0.47, 1.41, 2.15]) {
      const end = Math.abs(x) > 2,
        y = end ? 0.735 : 0.584,
        r = end ? 0.332 : 0.391;
      const rim = (radius, z, color, light) =>
        circle(10, (c, s) =>
          vertex(color, [x + c * radius, y + s * radius, z, light]),
        );
      const tire = rim(r, 2.26, rubber, 0.8),
        edge = rim(r * 0.91, 2.32, iron, 1),
        hub = rim(r * 0.64, 2.32, iron, 0.55),
        boss = rim(r * 0.31, 2.38, iron, 1);
      const face = rim(r * 0.63, 2.328, end ? red : steel, 0.93);
      join(face, boss);
      cap(rim(r * 0.285, 2.39, chrome, 1));
      join(tire, edge);
      join(edge, hub);
      join(hub, face);
      cap(boss);
      if (!end) rod(iron, [x, y, 2.37], [x - 0.3, 0.982, 2.22], 0.063, 4);
    }
    sheet(
      iron,
      [
        [2.51, 1.18],
        [2.22, 1.37],
        [-2.2, 1.37],
        [-2.53, 1.18],
      ],
      1.17,
      2.17,
    );
    panel(
      red,
      [-2.23, 1.3, 2.17],
      [2.24, 1.3, 2.17],
      [2.22, 1.39, 2.17],
      [-2.2, 1.39, 2.17],
    );
  }
  function blade() {
    // The wings fold forward about the pins at the ends of the moldboard.
    const curve = [
      [4, 0.15, 0.45],
      [3.73, 0.44, 0.68],
      [3.62, 0.81, 0.94],
      [3.64, 1.14, 1],
      [3.81, 1.51, 0.86],
    ];
    for (const wing of [false, true]) {
      const a = wing ? 2.36 : 0,
        b = wing ? 3.53 : 2.36,
        dx = wing ? 0.55 : 0;
      sheet(red, curve, a, b, dx);
      sheet(shadow, curve.map(([x, y]) => [x - 0.105, y]).reverse(), a, b, dx);
      sheet(
        red,
        [
          [3.81, 1.51],
          [3.68, 1.53],
          [3.58, 1.42],
        ],
        a,
        b,
        dx,
      );
      sheet(
        chrome,
        [
          [4.14, 0.03, 0.6],
          [4.12, 0.1],
          [3.93, 0.26],
        ],
        a,
        b,
        dx,
      );
      sheet(
        iron,
        [
          [3.87, 0.24],
          [4.06, 0.03],
        ],
        a,
        b,
        dx,
      );
    }
    // Cover the hinge and rivet the replaceable teeth to the wear strip.
    rod(shadow, [3.98, 0.19, 2.36], [3.655, 0.8, 2.36], 0.041);
    rod(shadow, [3.655, 0.8, 2.36], [3.835, 1.51, 2.36], 0.041);
    for (let i = 0; i < 9; i++) {
      const z = (i + 0.5) * 0.39,
        x = 4.062 + (Math.max(0, z - 2.36) * 0.55) / 1.17;
      panel(
        iron,
        [x + 0.026, 0.136, z + 0.03],
        [x + 0.026, 0.136, z - 0.03],
        [x - 0.026, 0.18, z - 0.03],
        [x - 0.026, 0.18, z + 0.03],
      );
    }
    for (const z of [0.79, 1.58, 2.36]) {
      rod(iron, [3.78, 0.21, z], [3.45, 0.86, z], 0.072, 4);
      rod(iron, [3.45, 0.82, z], [3.6, 1.51, z], 0.072, 4);
    }
    rod(iron, [3.72, 1.87, 0], [3.72, 1.87, 2.38], 0.048, 4);
    rod(steel, [3.72, 1.69, 0], [3.72, 1.69, 2.38], 0.025, 4);
    for (let i = 0; i <= 5; i++)
      rod(
        iron,
        [3.72, 1.48, 0.47 * i + 0.025],
        [3.72, 1.9, 0.47 * i + 0.025],
        0.039,
        4,
      );
    rod(iron, [4.51, 0.14, 3.53], [4.12, 0.82, 3.53], 0.072);
    rod(red, [4.12, 0.82, 3.53], [4.32, 1.51, 3.53], 0.073);
    const lip = curve.map(([x, y]) => [x + 0.55, y, 3.53]);
    for (let i = 1; i < lip.length; i++) {
      const a = lip[i - 1],
        b = lip[i];
      panel(red, a, b, [b[0] - 0.105, b[1], b[2]], [a[0] - 0.105, a[1], a[2]]);
    }
    rod(orange, [4.32, 1.5, 3.53], [4.32, 1.71, 3.53], 0.059);
    rod(iron, [2.07, 0.81, 0.79], [3.52, 0.59, 1.17], 0.184, 4, 0.135);
    rod(iron, [3.48, 0.67, 0], [3.48, 0.67, 1.59], 0.12);
    ram([2.34, 1.33, 0.72], [3.53, 0.82, 0.79]);
    ram([3.29, 0.74, 1.58], [3.71, 0.94, 3.02]);
    rod(iron, [3.705, 0.79, 3.02], [3.735, 1.09, 3.02], 0.092);
  }
  function tiller() {
    rod(iron, [-2.27, 0.81, 0.78], [-3.92, 0.67, 1.63], 0.166, 4);
    rod(iron, [-2.86, 0.77, 0], [-2.86, 0.77, 1.16], 0.132);
    ram([-2.56, 1.37, 0.74], [-3.95, 0.95, 0.78]);
    rod(iron, [-3.98, 1.065, 0.72], [-3.98, 1.065, 2.97], 0.075, 5);
    rod(rubber, [-4.07, 0.41, 0], [-4.07, 0.41, 3.06], 0.39, 10);
    sheet(
      orange,
      [
        [-3.51, 0.32, 0.47],
        [-3.52, 0.69, 0.83],
        [-3.74, 0.99],
        [-4.08, 1.1],
        [-4.39, 1.01],
        [-4.62, 0.77, 0.85],
        [-4.64, 0.49, 0.63],
      ],
      0,
      3,
    );
    for (const z of [0.8, 2.12, 2.96]) {
      rod(iron, [-3.56, 0.72, z], [-3.89, 1.15, z], 0.068, 4);
      rod(iron, [-3.89, 1.15, z], [-4.45, 1.066, z], 0.068, 4);
      rod(iron, [-4.45, 1.066, z], [-4.68, 0.73, z], 0.068, 4);
    }
    rod(red, [-4.08, 0.54, 3], [-4.08, 0.54, 3.14], 0.525, 9);
    rod(iron, [-4.08, 0.49, 3.14], [-4.08, 0.49, 3.21], 0.21, 8);
    panel(
      red,
      [-5.1, 0.08, 3.29],
      [-4.25, 0.15, 3.1],
      [-4.25, 0.9, 3.1],
      [-4.9, 0.55, 3.23],
    );
    rod(steel, [-4.51, 0.34, 3.14], [-4.51, 0.85, 3.14], 0.052);
    sheet(
      iron,
      [
        [-4.31, 0.54],
        [-4.76, 0.3],
        [-5.13, 0.08],
        [-5.32, 0.04],
      ],
      0,
      3.13,
    );
    for (let i = 0; i < 16; i++) {
      const z = 0.195 * i + 0.03;
      sheet(
        rubber,
        [
          [-4.5, 0.55],
          [-4.79, 0.37],
          [-5.19, 0.1],
          [-5.33, 0.048],
        ],
        z,
        z + 0.112,
      );
    }
  }
  shell(
    lens,
    [
      [-0.12, 0.205],
      [0.12, 0.17],
    ].map(([up, r]) => circle(10, (c, s) => [c * r, BEACON[1] + up, -s * r])),
    false,
  );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Uint8BufferAttribute(colors, 4, true));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const packed = new T.Int8BufferAttribute(
    new Int8Array(normals.count * 4),
    4,
    true,
  );
  for (let i = 0; i < normals.count; i++)
    packed.setXYZ(i, normals.getX(i), normals.getY(i), normals.getZ(i));
  geometry.setAttribute("normal", packed);
  // Local coordinates stay within six metres. Half floats resolve the
  // smallest trim here, with four components to keep Metal aligned.
  const local = new T.Float16BufferAttribute(
    new Uint16Array(normals.count * 4),
    4,
  );
  for (let i = 0; i < normals.count; i++)
    local.setXYZW(
      i,
      positions[3 * i],
      positions[3 * i + 1],
      positions[3 * i + 2],
      1,
    );
  geometry.setAttribute("position", local);
  return geometry;
}
