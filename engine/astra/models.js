// The lift kit. Retain the moving joints on close models.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { compact } from "../compact.js";
import { swap } from "../shader.js";
import { batch } from "./parts.js";
import {
  tower,
  terminal,
  terminalSign,
  lattice,
  vintageStation,
  landing,
} from "./line.js";
import { chair, singleChair } from "./chair.js";
import { gondola } from "./gondola.js";

const BUBBLE = "#0873ee",
  CABIN = "#3574a1";

const assets = new Map();
// One vertex-colored material per model keeps both draw calls and night illumination bounded.
function flatten(model) {
  const meshes = batch(model, []).children;
  if (!meshes.length) return null;
  const parts = meshes.map(({ geometry, material }) => {
    const color = material.color.clone();
    // Alpha is spare in the opaque pass. Negative values mark glass.
    const glass = material.transparent || material.roughness < 0.2;
    const finish = glass
      ? -(material.opacity ?? 1)
      : (material.metalness ?? 0.16);
    if (material.emissive)
      color.add(
        material.emissive.clone().multiplyScalar(material.emissiveIntensity),
      );
    const n = geometry.attributes.position.count;
    const shades = new T.BufferAttribute(new Float32Array(n * 4), 4);
    for (let j = 0; j < n; j++)
      shades.setXYZW(j, color.r, color.g, color.b, finish);
    return geometry.setAttribute("color", shades);
  });
  return compact(mergeGeometries(parts));
}

// Curved panels reflect a sky band, dark horizon and snow without a cube map.
export function liftMaterial() {
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = swap(
      s.fragmentShader,
      "#include <opaque_fragment>",
      `
 vec3 eye=normalize(vViewPosition);
 vec3 reflected=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
 float rim=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
 float sky=smoothstep(-.07,.32,reflected.y);
 float snowBounce=1.-smoothstep(-.55,-.08,reflected.y);
 float sunGlint=pow(max(0.,dot(reflected,normalize(vec3(.48,.65,-.59)))),45.);
 vec3 shine=vec3(.31,.59,.89)*sky+vec3(.52,.61,.73)*snowBounce+vec3(1.,.84,.63)*sunGlint;
 if(vColor.a<0.){
   outgoingLight=outgoingLight*.72+(shine*(.38+rim)+rim*vec3(.5,.73,.93))*ambientLightColor*.48;
 }else{
   outgoingLight+=vColor.a*(shine*.46+rim*.32)*ambientLightColor*.5;
 }
 #include <opaque_fragment>`,
    );
  };
  return mat;
}

function proxy(kind, color, close) {
  const g = new T.Group();
  const iron = 0x242539,
    silver = 0x7c8998,
    snow = 0xe9f6ff;
  function part(color, x, y, z, w, h, d, geo = new T.BoxGeometry()) {
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color,
        metalness: color === silver ? 0.62 : 0.15,
        roughness: color === 0x204566 ? 0.14 : 0.45,
      }),
    );
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    g.add(mesh);
  }
  if (["tbar", "platter", "jbar"].includes(kind)) {
    part(silver, 0, -0.07, 0, 0.86, 0.23, 0.25);
    part(iron, 0, -0.36, 0, 0.36, 0.42, 0.45);
    part(silver, 0, -2.97, 0, 0.29, 1.57, 0.29);
  }
  if (kind.startsWith("terminal")) {
    const style = kind.split("-")[1];
    part(iron, -2.5, 0.95, 0, 17, 1.25, 10.6);
    const roof = new T.CylinderGeometry(
      1,
      1,
      1,
      8,
      1,
      false,
      0,
      Math.PI,
    ).rotateZ(Math.PI / 2);
    part(
      style === "dome"
        ? (color ?? 0x1597ff)
        : style === "flat"
          ? 0x374760
          : silver,
      -2.5,
      1.56,
      0,
      17,
      style === "dome" ? 2.83 : 2.3,
      5.3,
      roof,
    );
    part(0x204566, -2.5, 1.48, 0, 17.12, 0.76, 10.72);
    part(silver, 0, 0, 0, 3, 0.38, 3, new T.CylinderGeometry(1, 1, 1, 12));
    for (const side of [-1, 1])
      part(silver, -2.5, -4, side * 4.7, 16, 0.22, 0.25);
    part(snow, -2.55, -4.55, 0, 16.8, 0.45, 11.14);
    for (const x of [-8.5, 2.5]) part(iron, x, -8, 0, 1.65, 16, 1.65);
  } else if (kind === "tower") {
    part(silver, 0, -4, 0, 0.46, 8, 0.46, new T.CylinderGeometry(0.8, 1, 1, 6));
    part(silver, 0, 1.44, 0, 0.19, 0.2, 6.5);
    for (const s of [-1, 1]) {
      part(silver, 0, 0.48, s * 2.65, 0.18, 2.2, 0.18);
      for (const x of [-1.55, 0, 1.55])
        part(iron, x, -0.51, s * 3, 0.6, 0.64, 0.63);
    }
    part(silver, 0, -0.4, 0, 0.74, 0.52, 6.35);
    for (const s of [-1, 1]) part(iron, 0, -0.27, s * 3, 4.5, 0.59, 0.48);
  } else if (kind === "tbar") {
    part(iron, 0, -2, 0, 0.23, 4, 0.23);
    part(0xe8572b, 0, -4, 0, 0.23, 0.24, 2.3);
  } else if (kind === "jbar") {
    part(iron, 0, -2, 0, 0.23, 4, 0.23);
    part(0xe8572b, 0, -4, 0.52, 0.23, 0.24, 1.22);
  } else if (kind === "platter") {
    part(iron, 0, -2, 0, 0.23, 4, 0.23);
    part(0xd22b34, 0, -4, 0, 1, 0.15, 1);
  } else if (kind === "cabriolet") {
    // A standing basket with a hand rail, held by a hanger on each side.
    const side = color ?? 0xca3931;
    part(iron, 0, -0.39, 0, 0.24, 0.8, 0.18);
    part(silver, 0, -0.79, 0, 0.15, 0.15, 2.38);
    part(iron, 0, -3.55, 0, 2.52, 0.19, 2.24);
    for (const d of [-1, 1]) {
      part(iron, 0, -2.1, d * 1.12, 0.13, 2.72, 0.13);
      part(side, 0, -3.12, d * 1.08, 2.52, 0.81, 0.11);
      part(side, d * 1.21, -3.12, 0, 0.11, 0.81, 2.12);
      part(silver, 0, -2.42, d * 1.08, 2.52, 0.09, 0.09);
      part(silver, d * 1.21, -2.42, 0, 0.09, 0.09, 2.12);
      if (!close) continue;
      part(snow, 0, -2.92, d * 1.145, 2.49, 0.092, 0.018);
      for (const x of [-1.2, -0.6, 0.6, 1.2])
        part(iron, x, -2.59, d * 1.08, 0.045, 0.34, 0.045);
      for (const z of [-0.9, -0.45, 0, 0.45, 0.9])
        part(iron, d * 1.21, -2.59, z, 0.045, 0.34, 0.045);
    }
  } else if (kind === "gondola" || kind === "tram") {
    part(iron, 0, -0.65, 0, 0.29, 1.4, 0.29);
    const cabin = () =>
      new T.CylinderGeometry(1, 0.96, 1, 8, 1, false, Math.PI / 8);
    part(color ?? CABIN, 0, -3.13, 0, 1.23, 1.12, 1.11, cabin());
    part(0x204566, 0, -2.08, 0, 1.23, 1.13, 1.11, cabin());
    part(iron, 0, -0.07, 0, 1.28, 0.23, 0.28);
    for (const s of [-1, 1]) {
      part(iron, 0, -2.08, s * 1.02, 0.1, 1.18, 0.1);
      part(silver, s * 0.57, -3.38, 1.19, 0.72, 0.5, 0.33);
    }
    part(silver, 0, -1.4, 0, 2.25, 0.36, 2.03);
    part(snow, 0, -2.7, 0, 2.35, 0.15, 2.13);
  } else {
    const bubble = kind.startsWith("bubble"),
      width = Number(kind.split("-")[1]) * 0.545 + 0.25;
    part(iron, 0, -0.58, 0, 0.19, 1.16, 0.19);
    part(silver, 0, -1.12, 0, 0.17, 0.18, width);
    for (const s of [-1, 1])
      part(iron, -0.12, -2, s * (width - 0.15) * 0.5, 0.17, 1.72, 0.17);
    part(iron, 0, -2.72, 0, 0.9, 0.3, width);
    part(iron, -0.31, -2.31, 0, 0.32, 0.86, width);
    part(silver, 0.47, -2.19, 0, 0.12, 0.12, width);
    part(color ?? 0xb93226, -0.28, -2.06, 0, 0.37, 0.16, width);
    if (bubble)
      part(
        color ?? BUBBLE,
        0.04,
        -2.14,
        0,
        0.85,
        0.89,
        width,
        new T.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2),
      );
  }
  return g;
}
function build(kind, close, look) {
  const [family, detail] = kind.split(/-(.*)/);
  if (family === "landing") return landing(detail);
  if (family === "terminal") return terminal(detail, look.sign, look.color);
  if (family === "terminalsign") return terminalSign(look.sign, look.color);
  if (family === "tower") return tower(2);
  if (family === "lattice") return lattice(close);
  if (["vault", "truss", "unload"].includes(family))
    return vintageStation(family, close, look.sign);
  if (["gondola", "tram"].includes(family)) return gondola(look);
  if (family === "bubble") return chair(+detail, true, look.color);
  if (kind === "chair-1") return singleChair(close);
  return chair(+detail, false, look.color);
}
// These are light enough to need no detailed kit.
const plain = (kind) => /^(platter|tbar|jbar|cabriolet)$/.test(kind);
/** Kinds that look the same at any distance, so they need no second model. */
export const constant = (kind) => /^(platter|tbar|jbar)$/.test(kind);
const vintage = (kind) => /^(lattice|vault|truss|unload|chair-1)$/.test(kind);

/**
 * What to draw up close. A terminal's body is large and every terminal with the
 * same roof shares it, so only the lettering belongs to one station.
 */
export function details(kind, look) {
  if (!kind.startsWith("terminal")) return [{ kind, look }];
  const { sign, color } = look;
  return [
    { kind, look: {} },
    { kind: "terminalsign", look: { sign, color } },
  ];
}
/**
 * Merged, vertex-colored geometry, or null for a sign without letters. `look`
 * holds sign, color, brand and accent.
 */
export function geometry(kind, close, look = {}) {
  const key = [
    kind,
    close,
    look.color,
    ...(close ? [look.sign, look.brand, look.accent] : []),
  ].join("|");
  if (!assets.has(key)) {
    const model =
      plain(kind) || (!close && !vintage(kind))
        ? proxy(kind, look.color, close)
        : build(kind, close, look);
    const joints = [];
    if (close)
      for (const pivot of [...model.children]) {
        if (
          ![
            "Bar",
            "Hood",
            "Bullwheel",
            "Grip assembly",
            "Left door",
            "Right door",
          ].includes(pivot.name)
        )
          continue;
        model.remove(pivot);
        joints.push({
          name: pivot.name,
          origin: pivot.position,
          shape: flatten(pivot),
        });
      }
    const shape = flatten(model);
    if (shape) shape.userData.joints = joints;
    assets.set(key, shape);
  }
  return assets.get(key);
}
/** Release every cached model, for example when the map is removed. */
export function disposeModels() {
  for (const geo of assets.values()) {
    for (const j of geo?.userData.joints ?? []) j.shape.dispose();
    geo?.dispose();
  }
  assets.clear();
}

// Both faces share a tiny stencil. The two instance color channels carry the
// tens and units, so a cabin keeps its number when another leaves close view.
export function numberPlates(kind) {
  const tower = kind === "tower";
  const sides = [-1, 1].map((s) => {
    const panel = new T.PlaneGeometry(tower ? 0.62 : 0.34, tower ? 0.42 : 0.19);
    return tower
      ? panel.rotateY(s < 0 ? Math.PI : 0).translate(0, -1.36, s * 0.49)
      : panel.rotateY((s * Math.PI) / 2).translate(s * 1.066, -3.46, -s * 0.64);
  });
  const material = new T.MeshBasicMaterial();
  material.onBeforeCompile = (s) => {
    const varying = "varying vec2 panelUV;\n";
    s.vertexShader =
      varying +
      swap(
        s.vertexShader,
        "#include <begin_vertex>",
        "#include <begin_vertex>\npanelUV=uv;",
      );
    s.fragmentShader =
      varying +
      swap(
        s.fragmentShader,
        "#include <opaque_fragment>",
        `
   // Five rows of three bits per digit, starting at the bottom left.
   const int digits[10]=int[10](0x7b6f,0x2692,0x79cf,0x79e7,0x5be4,0x73e7,0x73ef,0x7924,0x7bef,0x7be7);
   ivec2 cell=ivec2(floor(vec2(fract(panelUV.x*2.)*5.,panelUV.y*7.)))-1;
   outgoingLight=vec3(.026,.038,.05);
   if(cell.x>=0&&cell.x<3&&cell.y>=0&&cell.y<5){
     int glyph=int(round(panelUV.x<.5?vColor.r:vColor.g));
     if((digits[glyph] & (1<<(cell.x+3*cell.y)))!=0)outgoingLight=vec3(1.8,1.53,.87);
   }
   #include <opaque_fragment>`,
      );
  };
  return { shape: mergeGeometries(sides), material };
}
