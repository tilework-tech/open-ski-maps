import * as T from "three";
import { EXAGGERATION } from "../pack.js";

// Elliptical cross sections sewn into one indexed mesh per moving part.
// Rings are [height, half width, half depth, colour above, forward offset, lateral offset].
const ink = 0x19213b,
  slate = 0x334565,
  shell = 0xea3922,
  sun = 0xff7934,
  cream = 0xffedbb,
  teal = 0x19bcbb,
  charcoal = 0x10152b,
  strap = 0x6a2440;
function sculpt(parent, material, build) {
  const xyz = [],
    rgb = [],
    index = [],
    paint = new T.Color();
  function loft(x, z, rings, n = 12) {
    for (let k = 1; k < rings.length; k++) {
      const base = xyz.length / 3;
      paint.setHex(rings[k - 1][3]);
      for (let j = k - 1; j <= k; j++) {
        const [y, w, d, , shift = 0, lateral = 0] = rings[j];
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.5) * Math.PI * 2) / n;
          xyz.push(
            x + lateral + w * Math.sin(a),
            y,
            z + shift + d * Math.cos(a),
          );
          rgb.push(paint.r, paint.g, paint.b);
        }
      }
      for (let i = 0; i < n; i++) {
        const a = base + i,
          b = base + ((i + 1) % n);
        index.push(a, b, b + n, a, b + n, a + n);
      }
    }
  }
  build(loft);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute(
    "color",
    new T.BufferAttribute(
      Uint8Array.from(rgb, (v) => Math.round(v * 255)),
      3,
      true,
    ),
  );
  g.setIndex(index);
  g.computeVertexNormals();
  const normals = g.attributes.normal.array;
  g.setAttribute(
    "normal",
    new T.BufferAttribute(
      Int8Array.from(normals, (v) => Math.round(127 * v)),
      3,
      true,
    ),
  );
  const mesh = new T.Mesh(g, material);
  parent.add(mesh);
  return mesh;
}
export function rider(parent, light) {
  const fabric = new T.MeshStandardMaterial({
    vertexColors: true,
    name: "Shell",
    roughness: 0.86,
  });
  fabric.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
      roughnessFactor -= .34*smoothstep(.24,.70,vColor.r);`,
      )
      .replace(
        "#include <opaque_fragment>",
        `
      float edge=1.-max(0.,dot(normal,normalize(vViewPosition)));
      outgoingLight+=vec3(.22,.36,.5)*edge*edge*edge;
      #include <opaque_fragment>`,
      );
  };
  const lens = new T.MeshStandardMaterial({
    vertexColors: true,
    name: "Visor",
    roughness: 0.11,
    metalness: 0.34,
    emissive: 0x061325,
  });
  const metal = new T.MeshStandardMaterial({
    name: "Steel",
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.78,
  });
  // Reflect an analytic snow horizon and sun without a cubemap or extra pass.
  const sky = { value: new T.Color() },
    key = { value: new T.Vector3() };
  lens.onBeforeCompile = (shader) => {
    shader.uniforms.horizon = sky;
    shader.uniforms.sunDir = key;
    shader.fragmentShader =
      "uniform vec3 horizon, sunDir;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
      vec3 eye=normalize(vViewPosition);
      vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
      float f=1.-clamp(dot(eye,normal),0.,1.);
      vec3 reflection=mix(vec3(.82,.94,1.),horizon,smoothstep(-.18,.04,ray.y));
      reflection+=vec3(3.,2.2,1.4)*pow(max(0.,dot(sunDir,ray)),96.);
      outgoingLight=mix(outgoingLight,reflection,.32+.67*f*f*f);
      #include <opaque_fragment>`,
      );
  };
  const root = new T.Group();
  parent.add(root);
  const part = (parent, make) => sculpt(parent, fabric, make);
  const torso = part(root, (loft) => {
    loft(0, 0, [
      [-0.08, 0, 0, ink],
      [-0.06, 0.23, 0.16, strap],
      [0.02, 0.24, 0.17, shell],
      [0.27, 0.21, 0.16, shell],
      [0.4, 0.265, 0.165, sun],
      [0.49, 0.27, 0.15, sun],
      [0.54, 0.16, 0.14, strap],
      [0.56, 0, 0],
    ]);
    // Hood, raised storm collar, day pack with lash tabs and piping.
    loft(0, -0.07, [
      [0.41, 0, 0, strap],
      [0.48, 0.23, 0.2, shell],
      [0.55, 0.2, 0.18, sun],
      [0.59, 0.13, 0.135, strap],
      [0.59, 0, 0],
    ]);
    loft(
      0,
      -0.177,
      [
        [0.035, 0, 0, ink],
        [0.07, 0.146, 0.085, ink],
        [0.13, 0.16, 0.105, slate],
        [0.31, 0.153, 0.112, teal],
        [0.331, 0.15, 0.11, ink],
        [0.4, 0.124, 0.088, slate],
        [0.44, 0, 0],
      ],
      8,
    );
    for (const d of [-1, 1]) {
      loft(
        d * 0.1,
        -0.26,
        [
          [0.079, 0.014, 0.01, charcoal],
          [0.325, 0.014, 0.022, cream],
          [0.35, 0.014, 0.016, charcoal],
          [0.375, 0.014, 0.01],
        ],
        6,
      );
      loft(
        d * 0.167,
        0,
        [
          [0.19, 0.023, 0.13, ink],
          [0.45, 0.035, 0.165, slate],
          [0.51, 0.03, 0.125],
        ],
        8,
      );
    }
    loft(
      0,
      -0.28,
      [
        [0.19, 0, 0.01, cream],
        [0.23, 0.04, 0.01, cream],
        [0.27, 0, 0.01],
      ],
      4,
    );
  });
  const helmet = part(torso, (loft) => {
    loft(
      0,
      0,
      [
        [-0.09, 0.07, 0.08, charcoal],
        [-0.02, 0.114, 0.14, slate],
        [0.046, 0.15, 0.168, charcoal],
        [0.07, 0.161, 0.18, cream],
        [0.109, 0.164, 0.181, ink],
        [0.14, 0.16, 0.18, slate],
        [0.19, 0.138, 0.158, slate],
        [0.223, 0.09, 0.118, teal],
        [0.24, 0, 0],
      ],
      16,
    );
    for (const d of [-1, 1]) {
      loft(
        0.142 * d,
        0,
        [
          [-0.02, 0.014, 0.05, ink],
          [0.04, 0.026, 0.072, charcoal],
          [0.08, 0.014, 0.055],
        ],
        8,
      );
    }
  });
  helmet.position.set(0, 0.594, 0.027);
  sculpt(helmet, lens, (loft) =>
    loft(
      0,
      0.124,
      [
        [0.002, 0, 0, 0x124771],
        [0.021, 0.134, 0.072, 0x167fab],
        [0.069, 0.157, 0.084, 0x59edfa],
        [0.098, 0.15, 0.079, cream],
        [0.109, 0, 0],
      ],
      16,
    ),
  );
  const arms = [],
    legs = [],
    skis = [];
  for (const d of [-1, 1]) {
    const arm = part(torso, (l) =>
      l(0, 0, [
        [-0.326, 0.074, 0.075, strap],
        [-0.28, 0.09, 0.086, shell],
        [-0.19, 0.096, 0.095, cream],
        [-0.148, 0.099, 0.099, sun],
        [0.015, 0.105, 0.108, sun],
        [0.082, 0.072, 0.082, shell],
        [0.1, 0, 0],
      ]),
    );
    arm.position.set(0.249 * d, 0.436, 0);
    const elbow = part(arm, (l) =>
      l(0, 0, [
        [-0.39, 0, 0, charcoal],
        [-0.36, 0.06, 0.067, ink],
        [-0.26, 0.066, 0.073, charcoal],
        [-0.23, 0.078, 0.077, strap],
        [-0.2, 0.079, 0.081, shell],
        [-0.03, 0.089, 0.09, shell],
        [0.04, 0.066, 0.07],
      ]),
    );
    elbow.position.y = -0.28;
    const pole = part(elbow, (l) =>
      l(
        0,
        0,
        [
          [-1.08, 0.006, 0.006, charcoal],
          [-1, 0.012, 0.012, ink],
          [-0.998, 0.055, 0.055, ink],
          [-0.977, 0.055, 0.055, teal],
          [-0.975, 0.011, 0.011, slate],
          [-0.29, 0.012, 0.012, teal],
          [-0.12, 0.012, 0.012, charcoal],
          [0.09, 0.022, 0.022],
        ],
        8,
      ),
    );
    pole.position.y = -0.315;
    arms.push({ arm, elbow, pole, d });
    const boot = part(root, (l) => {
      l(
        0,
        0,
        [
          [0.025, 0.09, 0.175, charcoal],
          [0.065, 0.09, 0.175, teal],
          [0.096, 0.091, 0.174, ink],
          [0.14, 0.083, 0.12, cream, -0.023],
          [0.176, 0.084, 0.105, ink, -0.03],
          [0.22, 0.081, 0.086],
        ],
        8,
      );
    });
    // Heel cup and toe piece follow the binding angles on either deck.
    sculpt(boot, metal, (l) => {
      for (const z of [-0.144, 0.144])
        l(
          0,
          z,
          [
            [0.02, 0.079, 0.051, 0x809bb8],
            [0.064, 0.098, 0.054, 0xe8fbff],
            [0.093, 0.09, 0.046, 0x8aaac7],
            [0.097, 0, 0],
          ],
          8,
        );
    });
    const shin = part(boot, (l) =>
      l(0, 0, [
        [0, 0.102, 0.11, charcoal],
        [0.084, 0.106, 0.117, slate],
        [0.25, 0.101, 0.105, ink],
        [0.35, 0.106, 0.108, slate],
        [0.4, 0.06, 0.076],
      ]),
    );
    shin.position.y = 0.178;
    const thigh = part(shin, (l) =>
      l(0, 0, [
        [-0.052, 0, 0, ink],
        [-0.02, 0.104, 0.1, slate],
        [0.16, 0.115, 0.117, ink],
        [0.38, 0.125, 0.132, ink],
        [0.42, 0, 0],
      ]),
    );
    thigh.position.y = 0.346;
    legs.push({ d, boot, shin, thigh });
    skis.push(blade(root, fabric, metal, false, d));
  }
  const deck = blade(root, fabric, metal, true, 0);
  const up = new T.Vector3(),
    forward = new T.Vector3(),
    side = new T.Vector3(),
    basis = new T.Matrix4();
  return (s, input, first, style) => {
    root.visible = !first;
    if (first) return;
    key.value.copy(light.position).normalize();
    sky.value.setHex(
      style === 3 ? 0x172854 : style === 1 ? 0x238cdc : 0xe78556,
    );
    const lean = s.lean,
      crouch = Math.min(
        1,
        (input.tuck ? 0.74 : 0.08) +
          Math.abs(lean) * 0.29 +
          s.impact * 0.65 +
          (s.air ? 0.66 : 0),
      );
    const c = Math.cos(s.heading),
      a = -Math.sin(s.heading);
    up.set(-s.gx * EXAGGERATION, 1, -s.gz * EXAGGERATION).normalize();
    forward
      .set(
        a,
        s.air
          ? (s.vy * EXAGGERATION) / Math.max(5, Math.hypot(s.vx, s.vz))
          : EXAGGERATION * (a * s.gx + c * s.gz),
        c,
      )
      .normalize();
    side.crossVectors(up, forward).normalize();
    up.crossVectors(forward, side);
    root.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, forward));
    root.rotateY(s.spin - (input.brake ? 0.72 : 0));
    root.rotateX(s.crash * Math.PI * 2);
    root.position.set(s.x, s.y * EXAGGERATION + 0.036 + s.crash * 0.32, s.z);
    const bend = 0.45 + crouch * 0.57;
    torso.position.set(-lean * 0.135, 0.177 + 0.735 * Math.cos(bend), -0.066);
    torso.rotation.set(
      0.24 + crouch * 0.62,
      s.board ? 1.03 : lean * 0.16,
      lean * 0.39,
    );
    helmet.rotation.set(
      -0.22 - crouch * 0.49,
      s.board ? -0.95 : -lean * 0.2,
      -lean * 0.15,
    );
    deck.visible = s.board;
    for (let i = 0; i < 2; i++) {
      const { boot, shin, thigh, d } = legs[i];
      boot.position.set(s.board ? 0 : d * 0.174, 0, s.board ? d * 0.246 : 0);
      boot.rotation.y = s.board ? 1.37 - d * 0.24 : 0;
      shin.rotation.set(bend, 0, s.board ? -0.51 * d : 0.14 * d + lean * 0.16);
      thigh.rotation.set(-2 * bend, 0, s.board ? -0.1 * d : 0);
      skis[i].visible = !s.board;
      skis[i].rotation.z = lean * 0.25;
      const { arm, elbow, pole } = arms[i];
      arm.rotation.set(
        0.39 + crouch * 0.39,
        0,
        d * (s.board ? 0.99 : 0.39) + lean * 0.28,
      );
      elbow.rotation.x = s.air && input.tuck ? -0.17 : -1.37 + crouch * 0.28;
      pole.visible = !s.board;
      pole.rotation.set(1.64 - crouch * 0.22, 0, -d * 0.24);
    }
  };
}

// Build a sidecut with a curled tip, a dark running edge and a painted top sheet.
function blade(parent, material, metal, board, sign) {
  const mesh = sculpt(parent, material, (l) => {
    const w = board ? 0.153 : 0.066;
    l(
      0,
      0,
      [
        [-0.88, 0, 0, ink, 0.12],
        [-0.81, w, 0.02, teal, 0.05],
        [-0.69, w, 0.021, ink, 0.015],
        [-0.41, w * 0.93, 0.021, cream, 0],
        [-0.37, w * 0.9, 0.021, ink, 0],
        [0, w * 0.83, 0.021, ink, 0],
        [0.51, w * 0.96, 0.022, teal, 0.01],
        [0.67, w, 0.022, cream, 0.025],
        [0.71, w, 0.022, shell, 0.038],
        [0.82, w, 0.02, sun, 0.083],
        [0.89, 0, 0.01, 0, 0.147],
      ],
      8,
    );
  });
  // Polished steel strips follow both sides of the waist and curl at the tip.
  sculpt(mesh, metal, (l) => {
    const w = board ? 0.153 : 0.066;
    for (const d of [-1, 1]) {
      const edge = [];
      for (const [y, width, rise] of [
        [-0.81, 1, 0.05],
        [-0.69, 1, 0.015],
        [0, 0.83, 0],
        [0.51, 0.96, 0.01],
        [0.71, 1, 0.038],
        [0.82, 1, 0.083],
      ]) {
        edge.push([y, 0.009, 0.012, 0xc6d9eb, rise, d * w * width * 0.93]);
      }
      l(0, 0, edge, 5);
    }
  });
  mesh.position.x = sign * 0.174;
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}
