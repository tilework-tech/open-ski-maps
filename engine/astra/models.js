// Chair bars and hoods pivot at every distance. Smaller hardware moves up close.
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

/**
 * Lets an instance dissolve into another model of the same thing. The first
 * number of the unused last row of its matrix is 0 for a whole instance. The one
 * that leaves has 1 less its share of the pixels there, and the one that takes
 * over has the same share below zero, so that together they fill every pixel once.
 */
export function dissolve(s) {
  s.vertexShader =
    "flat varying float gone;\n" +
    swap(
      s.vertexShader,
      "#include <project_vertex>",
      `
 gone=0.;
 vec4 mvPosition=vec4(transformed,1.);
 #ifdef USE_INSTANCING
 gone=instanceMatrix[0].w;
 mvPosition=vec4((instanceMatrix*mvPosition).xyz,1.);
 #endif
 mvPosition=modelViewMatrix*mvPosition;
 gl_Position=projectionMatrix*mvPosition;`,
    );
  s.fragmentShader =
    "flat varying float gone;\n" +
    swap(
      s.fragmentShader,
      "void main() {",
      `void main() {
 if(gone!=0.){
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(gone>0.?grain>=1.-gone:grain<-gone)discard;
 }`,
    );
}

// Curved panels reflect a sky band, dark horizon and snow without a cube map.
export function liftMaterial() {
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (s) => {
    dissolve(s);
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

function simple(kind, color, tier) {
  const g = new T.Group();
  const iron = 0x242539,
    silver = 0x7c8998,
    snow = 0xe9f6ff;
  function part(color, x, y, z, w, h, d) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(),
      new T.MeshStandardMaterial({
        color,
        metalness: color === silver ? 0.62 : 0.15,
        roughness: 0.45,
      }),
    );
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    g.add(mesh);
  }
  if (constant(kind)) {
    part(silver, 0, -0.07, 0, 0.86, 0.23, 0.25);
    part(iron, 0, -0.36, 0, 0.36, 0.42, 0.45);
    part(silver, 0, -2.97, 0, 0.29, 1.57, 0.29);
  }
  if (kind === "tbar") {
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
      part(snow, 0, -2.92, d * 1.145, 2.49, 0.092, 0.018);
      if (tier === "far") continue;
      if (d === 1) part(silver, 0, -0.14, 0, 1.14, 0.15, 0.19);
      part(silver, d * 1.24, -2.88, 0, 0.06, 0.85, 0.12);
      if (tier === "mid") continue;
      for (const x of [-1.2, -0.6, 0.6, 1.2])
        part(iron, x, -2.59, d * 1.08, 0.045, 0.34, 0.045);
      for (const z of [-0.9, -0.45, 0, 0.45, 0.9])
        part(iron, d * 1.21, -2.59, z, 0.045, 0.34, 0.045);
    }
  }
  return g;
}
function build(kind, tier, look) {
  const [family, detail] = kind.split(/-(.*)/);
  if (family === "landing") return landing(detail, tier);
  if (family === "terminal")
    return terminal(detail, look.sign, look.color, tier);
  if (family === "terminalsign") return terminalSign(look.sign, look.color);
  if (family === "tower") return tower(2, tier);
  if (family === "lattice") return lattice(tier);
  if (["vault", "truss", "unload"].includes(family))
    return vintageStation(family, tier, look.sign);
  if (["gondola", "tram"].includes(family))
    return gondola(look, tier, family === "tram");
  if (family === "bubble") return chair(+detail, true, look.color, tier);
  if (kind === "chair-1") return singleChair(tier);
  return chair(+detail, false, look.color, tier);
}
// These are light enough to need no detailed kit.
const plain = (kind) => /^(platter|tbar|jbar|cabriolet)$/.test(kind);
/** Kinds that look the same at any distance, so they need no second model. */
export const constant = (kind) => /^(platter|tbar|jbar)$/.test(kind);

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
 * holds sign, color, brand and accent. Tiers are "near", "mid" and "far".
 */
export function geometry(kind, tier, look = {}) {
  const close = tier === "near";
  const key = [
    kind,
    tier,
    look.color,
    ...(close ? [look.sign, look.brand, look.accent] : []),
  ].join("|");
  if (!assets.has(key)) {
    const model = plain(kind)
      ? simple(kind, look.color, tier)
      : build(kind, tier, look);
    const joints = [];
    if (close || kind.startsWith("bubble") || kind.startsWith("chair"))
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
    dissolve(s);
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
