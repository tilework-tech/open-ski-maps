import * as T from "three";
import { REST } from "./bc7.js";
import { BARE, FOREST, GAP, LEAN, LINE } from "./eac.js";
import { EXAGGERATION } from "./pack.js";
import { corduroy, groomedGLSL, ribsGLSL, ribsParsGLSL } from "./grooming.js";
import { forest } from "./forest.js";
import { groundTiles, placeGround } from "./ground.js";
import { NOISE } from "./noise.js";
import { survey } from "./survey.js";
import { water } from "./water.js";
import { COLORS, groundColors } from "./palette.js";
import { masks, reliefOf } from "./prepare.js";
import { bumpsGLSL, reliefParsGLSL, rockParsGLSL } from "./rock.js";
import { swap } from "./shader.js";
import { bareUniforms, markRuns, runHolds } from "./snowpack.js";
import {
  WIND,
  driftGLSL,
  grainGLSL,
  grainParsGLSL,
  smallShapes,
  woodsGLSL,
} from "./snow.js";
import {
  beyondGLSL,
  densityGLSL,
  navigationPixels,
  plainGround,
  zonesGLSL,
} from "./sidecountry.js";
import { litTexture } from "./surface.js";

// Read the sun's depth texture in place of the packed colors three.js expects.
// The GPU compares and blends four texels in each read. One texel is 3 m of
// ground, so hard steps between them would show as blocks on close snow.
const sunLoop = swap(
    T.ShaderChunk.lights_fragment_begin,
    "directionalShadowMap[ i ]",
    "sunDepth",
  ),
  sunDepthPars = `
 uniform sampler2DShadow sunDepth;
 ${T.ShaderChunk.shadowmap_pars_fragment}
 float getShadow(sampler2DShadow depths,vec2 size,float intensity,float bias,float radius,vec4 coord){
  vec3 at=coord.xyz/coord.w;
  at.z+=bias;
  if(any(lessThan(at.xy,vec2(0.)))||any(greaterThan(at,vec3(1.))))return 1.;
  vec2 near=.5*radius/size;
  float lit=texture(depths,at+vec3(-near.x,-near.y,0.))+texture(depths,at+vec3(near.x,-near.y,0.))
   +texture(depths,at+vec3(-near.x,near.y,0.))+texture(depths,at+vec3(near.x,near.y,0.));
  return mix(1.,.25*lit,intensity);
 }
`;

const sunlit = (fragment) =>
  swap(
    swap(fragment, "#include <shadowmap_pars_fragment>", sunDepthPars),
    "#include <lights_fragment_begin>",
    sunLoop,
  );

// How each device's texture format holds forest, lit roads and water.
const formats = {
  bc7: {
    extension: "EXT_texture_compression_bptc",
    format: T.RGBA_BPTC_Format,
    read: "fine",
  },
  eac: {
    extension: "WEBGL_compressed_texture_etc",
    // Three.js 0.180 does not know this format. It looks up unknown ones
    // on the graphics context, where `maskFormat` puts this one.
    format: "COMPRESSED_RG11_EAC",
    read: "lines",
  },
  plain: {},
};
/** The smallest format for the ground mask that a graphics context can read. */
export const maskFormat = (gl) =>
  Object.keys(formats).find((kind) => {
    const { extension, format } = formats[kind];
    if (!extension) return true;
    const names = gl.getExtension(extension);
    if (names?.[format]) gl[format] = names[format];
    return !!names;
  });
// The full size is compressed and has no smaller ones. Those are in a second
// texture, so mix the two like a GPU mixes sizes. Reading both is faster than
// a branch around either.
const readMask = (kind, size) =>
  kind === "plain"
    ? " vec3 mask=texture2D(coverMap,uv0).rgb;"
    : `
 vec2 du=dFdx(uv0),dv=dFdy(uv0);
 float wide=max(dot(du,du),dot(dv,dv))*${(size * size).toFixed(1)};
 float stretch=clamp(wide/max(abs(du.x*dv.y-du.y*dv.x)*${(size * size).toFixed(1)},1e-6),1.,${ANISOTROPY}.);
 float smaller=clamp(.5*log2(max(wide,1e-6)/(stretch*stretch)),0.,1.);
 vec3 rough=texture2D(coverHalf,uv0).rgb,mask=mix(${formats[kind].read}(texture2D(coverMap,uv0)),rough,smaller);
 // Blocks where a road meets water hold only the water. Read the road from the
 // smaller size there, with an edge as steep as that of the full one.
 mask.g=max(mask.g,clamp(2.*rough.g-.6,0.,1.));
`;
const woodPars =
  "uniform sampler2D woodMap;\nuniform float densityOn;\nuniform vec4 frame;\nflat varying float wood;\n";
const ANISOTROPY = 4;
// How far the ground turns from the sun, as a slope and as a small dent in it.
const turnedGLSL = `
 float turned=max(0.,1.-dot(up,toSun)*skyward.w),dent=max(0.,dot(even-up,toSun));
`;
// Names for the light and air over the ground and its water.
const lookGLSL = `
 uniform vec4 frame;
 uniform float cloudiness,styleId,deck,hazeAmount,veilAmount,grey;
 // From high up, distances count less, and so do the clouds below.
 uniform vec2 aloft;
 uniform vec3 ${COLORS};
`;
const placeGLSL = `
 // 0 at the resort base and 1 at its summit.
 float level=(elev-frame.z)/frame.w;
`;
// Broad patches, a little brighter or darker than others. The ground has them in a
// texture, which costs a phone a tenth of working them out.
const patchyGLSL = ` float patchy=.05*sin(loc.x*.017+sin(loc.z*.027))+.035*cos(loc.z*.051+sin(loc.x*.04));
`,
  patchyMapGLSL = ` float patchy=shaped*.16*(texture(grainMap,vec3(loc.xz/870.,0.)).a-.50196);
`;
// Haze, clouds and fog between the eye and `tone`.
const airGLSL = `
 float low=1.-smoothstep(.29,.93,level);
 tone=mix(tone,mid,hazeAmount*clamp((dist-1150.)/4500.,0.,.66)*(.36+.41*low));
 float fog=smoothstep(3300.,15600.,dist+low*650.);
 tone=mix(tone,haze,hazeAmount*fog*.77);
 float cloud=deck*aloft.y*(1.-smoothstep(0.,.13,abs(level-.6+.028*sin(loc.x*.007+loc.z*.004))))*smoothstep(500.,4200.,dist);
 tone=mix(tone,night?mid:grey>0.?haze:vec3(.77,.61,.87),cloud*.69);
 tone=mix(tone,haze,cloudiness*smoothstep(650.,8000.,dist)*.68);
 if(veilAmount>0.){
 float bank=smoothstep(.29,.85,level+.057*sin(.004*loc.x+loc.z*.009)+patchy*.363);
 float veil=(.23+.72*bank)*(.53+.47*smoothstep(40.,2300.,dist));
 tone=mix(tone,(night?vec3(.26,.32,.51):mix(haze,vec3(.848,.893,.914),.77))+patchy*.24,veil*veilAmount);
 }
`;
// The treeline, over ground and water.
const contourGLSL = `
 // A light line with a dark casing, to stand out from snow and from forest. The
 // distance to it is in CSS pixels.
 float apart=abs(elev-contour.x)/max(fwidth(elev)*contour.y,.001);
 if(contour.x>0.){
  tone=mix(tone,vec3(.06,.2,.17),.9*(1.-smoothstep(2.4,3.4,apart)));
  tone=mix(tone,vec3(.96,1.,.8)*(night?.72:1.),1.-smoothstep(.8,1.7,apart));
 }
`;
const plainMap = (pixels, size) =>
  sampled(
    new T.DataTexture(
      pixels,
      size,
      size,
      T.RGBAFormat,
      T.UnsignedShort5551Type,
    ),
    true,
  );
/** The two textures of the ground mask. The second may be missing. */
const coverMaps = ({ kind, size, data, half }) =>
  half
    ? [
        sampled(
          new T.CompressedTexture(
            [{ data, width: size, height: size }],
            size,
            size,
            formats[kind].format,
          ),
          false,
        ),
        plainMap(half, size / 2),
      ]
    : [plainMap(data, size), null];
/** The light of `skylight`. A lost context sends it again. */
const skyMap = ({ data, size }) =>
  Object.assign(new T.DataTexture(data, size, size, T.RGBAFormat), {
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    needsUpdate: true,
  });
// The light of the sky and of sunlit ground around a place, which counts most
// where the sun does not reach. It is the same for snow, rock and woods, because
// `tone` already holds how much of it each sends on.
const skyGLSL = `
 vec4 around=texture2D(skyMap,uv0*skyAt.x+skyAt.y);
 float bounced=max(0.,dot(around.gba,fromSun.xyz)+fromSun.w);
 tone*=mix(vec3(1.),1.-1.25*(1.-around.r)+bounced*bounce,1.-.75*sun);
`;
/** How much of the light from sunlit ground shows. All of it would leave little shade. */
const BOUNCE = 0.55;
const createCanvas = () => document.createElement("canvas");
const litMap = (levels) => {
  const [{ data, width, height }] = levels,
    texture = new T.DataTexture(data, width, height, T.RedFormat);
  texture.mipmaps = levels;
  return sampled(texture, false);
};
function sampled(texture, mipmaps) {
  Object.assign(texture, {
    generateMipmaps: mipmaps,
    // three.js skips the anisotropy of a texture unless this names mipmaps, also
    // for one that has a single size.
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
    anisotropy: ANISOTROPY,
    needsUpdate: true,
  });
  // The GPU has its own copy. A lost context paints the mask again.
  texture.onUpdate = () => {
    texture.mipmaps = [];
    texture.image = { width: 0, height: 0 };
  };
  return texture;
}

function noiseMap(pixels) {
  const texture = new T.DataTexture(pixels, NOISE, NOISE, T.RedFormat);
  return Object.assign(texture, {
    wrapS: T.RepeatWrapping,
    wrapT: T.RepeatWrapping,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    needsUpdate: true,
  });
}
const wayMap = ({ navigation, size }) =>
  sampled(
    new T.DataTexture(
      navigationPixels(navigation),
      size,
      size,
      T.RGBAFormat,
      T.UnsignedShort5551Type,
    ),
    true,
  );

/**
 * The ground and forest, from what `prepare` made. `sunDepth` is the depth
 * texture of the sun's view, and `look` is what streamed ground needs to know.
 */
export function landscape(scene, pack, land, gl, sun, look) {
  const sunDepth = sun.shadow.map.depthTexture;
  const { radius, size } = pack,
    extent = 2 * radius,
    nightRuns = !!land.lights,
    { kind: maskKind, size: maskSize } = land.cover;
  let covers = coverMaps(land.cover),
    lights = nightRuns ? litMap(land.lights) : null,
    previous = false,
    // When live status was read. The lit runs follow it. `prepare` painted them
    // without any.
    status = 0;
  const relief = new T.DataTexture(
    land.relief,
    size,
    size,
    T.RedIntegerFormat,
    T.UnsignedShortType,
  );
  relief.needsUpdate = true;
  // The pack keeps the flags and heights that this was made of.
  relief.onUpdate = () => (relief.image.data = null);
  const { runs } = land;
  /** Shows how well runs hold snow on a day. */
  function markAgain() {
    const { holds, part, pixels } = runs,
      now = part && runHolds(pack, previous);
    if (!now?.some((hold, k) => hold !== holds[k])) return;
    runs.holds = now;
    markRuns(pixels, pack, now, part);
    // A lost context gets all of it once it is back.
    if (gl.isContextLost()) return;
    const { renderer } = look,
      { state, properties } = renderer;
    // three.js could pick the wrong texture for a part. See `survey`.
    renderer.initTexture(relief);
    state.activeTexture(gl.TEXTURE0);
    state.bindTexture(
      gl.TEXTURE_2D,
      properties.get(relief).__webglTexture,
      gl.TEXTURE0,
    );
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      ...part,
      gl.RED_INTEGER,
      gl.UNSIGNED_SHORT,
      pixels,
    );
  }
  const fine = pack.detail && survey(pack, land.near, look);
  const snow = corduroy(pack),
    shapes = smallShapes(look),
    { navigation } = pack;
  // Most visits never open Backcountry, so its texture waits for the first one.
  let ways = null;
  const uniforms = {
    wayMap: { value: null },
    zonesOn: { value: 0 },
    densityOn: { value: 0 },
    ...snow.uniforms,
    ...shapes.uniforms,
    noiseMap: { value: noiseMap(land.noise) },
    sunDepth: { value: sunDepth },
    lights: { value: lights },
    cloudiness: { value: 0 },
    coverMap: { value: covers[0] },
    coverHalf: { value: covers[1] },
    // The size of the mask that needs no decoding.
    woodMap: { value: covers[1] ?? covers[0] },
    reliefMap: { value: relief },
    toSun: { value: new T.Vector3(0, 1, 0) },
    lowSun: { value: new T.Vector3(0, 1, 0) },
    skyMap: { value: skyMap(land.skylight) },
    // Where a place of the map is in it. This is no constant of the shader, because
    // the map takes over the shaders of its rehearsal.
    skyAt: {
      value: new T.Vector2(
        extent / (land.skylight.size * land.skylight.step),
        0.5 / land.skylight.size,
      ),
    },
    // The sun as `skyMap` counts directions, and what its light on snow around adds
    // to each color in the shade.
    fromSun: { value: new T.Vector4(1, 0, 0, 0) },
    bounce: { value: new T.Vector3() },
    // Where the sky is brightest, and how much less light flat ground gets from the
    // sun than ground that faces it.
    skyward: { value: new T.Vector4(0, 1, 0, 1) },
    // The low sun along the wind and across it.
    sunwind: { value: new T.Vector2() },
    bareFrom: { value: new T.Vector4() },
    bareLeast: { value: 1 },
    styleId: { value: 0 },
    aloft: { value: new T.Vector2(1, 1) },
    treesOn: { value: 1 },
    trailsOn: { value: 1 },
    steepOn: { value: 0 },
    // Contour lines, which are only for daylight.
    contoursOn: { value: 0 },
    // Height of the treeline in meters, or 0 while it does not show, and the
    // pixels of the canvas in one CSS pixel.
    contour: { value: new T.Vector2(0, 1) },
    deck: { value: 0 },
    hazeAmount: { value: 0 },
    // 1 in daylight under a closed deck of clouds.
    grey: { value: 0 },
    veilAmount: { value: 0 },
    rainAmount: { value: 0 },
    // Terrain extent, display datum, resort base and vertical in meters.
    frame: {
      value: new T.Vector4(extent, pack.datum, pack.base, pack.vertical),
    },
  };
  for (const name of COLORS) uniforms[name] = { value: new T.Vector3() };
  const lampsGLSL = nightRuns
    ? " if(night)tone=mix(tone,vec3(1.6,1.35,.81),texture2D(lights,uv0).r*trailsOn);"
    : "";
  // The half size is a texture of its own, or the second size of one.
  const halfMask = maskKind === "plain" ? ["coverMap", 1] : ["coverHalf", 0];
  function material(kind, ground) {
    const mat = new T.MeshLambertMaterial(),
      // Streamed ground is near ground with more shape.
      streamed = kind === "fine",
      near = kind === "near" || streamed,
      tree = kind.startsWith("tree"),
      warns = near || kind === "tree-steep";
    const tinted = !!navigation,
      // A whole tree has the tint of the ground at its foot, also where its
      // crown hangs over a run.
      rooted = tree && tinted;
    mat.customProgramCacheKey = () =>
      kind + (near && nightRuns ? "-lit" : "") + (tinted ? "-ways" : "");
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      if (near || tree) s.fragmentShader = sunlit(s.fragmentShader);
      if (tree) stand.shade(s);
      else if (streamed) fine.lay(s);
      else placeGround(s, ground);
      if (fine && kind === "near") fine.sink(s);
      s.vertexShader =
        "varying vec3 loc;\n" +
        (rooted ? woodPars : "") +
        swap(
          s.vertexShader,
          "#include <project_vertex>",
          `
 #include <project_vertex>
 loc=transformed;
 ${rooted ? "wood=densityOn>0.?textureLod(woodMap,spot.xz/frame.x+.5,0.).r:0.;" : ""}
 `,
        );
      s.fragmentShader =
        `
 varying vec3 loc;
 ${rooted ? "flat varying float wood;" : ""}
 uniform sampler2D coverMap,coverHalf,lights;
 ${tinted ? "uniform sampler2D wayMap; uniform float zonesOn,densityOn;" : ""}
 ${lookGLSL}
 uniform vec2 contour;
 uniform float treesOn,trailsOn,steepOn,contoursOn,rainAmount;
 // Toward the sun, and toward one that stands low in the same direction.
 uniform vec3 toSun,lowSun,bounce; uniform vec4 fromSun,skyward; uniform vec2 sunwind,skyAt; uniform sampler2D skyMap;
 // Red refines the forest in alpha.
 vec3 fine(vec4 t){return vec3(t.a+t.r*${(REST / 255).toFixed(5)},t.gb);}
 // Red is the forest. Green is water above its middle and a lit road below, and
 // refines the forest close to its middle.
 vec3 lines(vec4 t){
  vec2 v=(t.rg*2047.-4.)/8.;
  v.g-=${BARE}.;
  float line=clamp(abs(v.g)/${GAP}.-1.,0.,1.);
  return vec3((v.r+v.g*(1.-line)*${LEAN}.)/${31 * FOREST}.,vec2(max(-v.g,0.),max(v.g,0.))*line/${31 * LINE}.);
 }
 ${warns ? reliefParsGLSL(size) : ""}
 ${near ? grainParsGLSL + ribsParsGLSL + rockParsGLSL : ""}
 ${streamed ? fine.parsGLSL : ""}
 ` +
        swap(
          near
            ? swap(
                s.fragmentShader,
                "#include <normal_fragment_maps>",
                // The survey goes over the bumps of the grid where there is one.
                bumpsGLSL + (streamed ? fine.normalGLSL : "") + turnedGLSL,
              )
            : s.fragmentShader,
          "#include <opaque_fragment>",
          `
 float dist=length(vViewPosition)*aloft.x;
 vec2 uv0=loc.xz/frame.x+.5;
 float shadow=clamp(reflectedLight.directDiffuse.r,0.,1.);
 float sun=smoothstep(.01,.85,shadow)*.65+shadow*.35;
 float elev=loc.y/${EXAGGERATION.toFixed(2)}+frame.y;
${
  near
    ? `${grainGLSL(...halfMask, streamed ? fine.driftGLSL : "")}
 // Rock needs the most registers, so it comes before there is much to keep.
 vec4 rock=rocks(vec3(loc.x,elev,loc.z),dFdx(loc),dFdy(loc),${streamed ? "stone" : "up"},steep.b,hold,pixel,sun,vec2(grain.a,swell.a));
${readMask(maskKind, maskSize)}`
    : ""
}
${kind === "tree-steep" ? " vec4 share; uvec4 cells=nearby(uv0,share);" : ""}
${kind === "tree-steep" ? " vec3 steep=warnings(cells,share);" : ""}
${warns ? " vec2 danger=steep.rg*steepOn;" : ""}
${placeGLSL}${near ? patchyMapGLSL : patchyGLSL} bool night=styleId==3.;
 vec3 tone=mix(shade,snow,sun);
 
 ${
   near
     ? `
 // Full sun makes all snow white. Let slopes and bumps that turn from it keep
 // some shade, or the shape of open ground would not show.
 tone=mix(tone,shade,sun*min(.5,.9*turned+3.4*dent));
${woodsGLSL(...halfMask, extent / maskSize)}
 rock.a*=(1.-.8*timber)*(1.-mask.b);
${groomedGLSL}
${driftGLSL}
 if(rainAmount>0.){
  float wet=clamp(.57+patchy*3.+ripple*.3,0.,1.);
  tone=mix(tone,night?vec3(.09,.15,.32):vec3(.24,.34,.44),wet*.85)+vec3(.45,.58,.67)*shine*(.34+wet)*(night?.48:1.);
 }
 
 // Close up, needles and twigs are browner and lie in the shade of the trees.
 vec3 forest=(mix(woodsDark,woodsLight,sun*mix(.4,.76,coarse))+patchy*.52)*mix(vec3(1.48,1.02,.78),vec3(.61,.81,.74),coarse);
 forest+=ripple*.32*(1.-coarse);
 tone=mix(tone,forest,timber);
 tone+=patchy*.36;
 if(contoursOn>0.){
 // Contour lines shape the overview. Close up, one would look like a seam.
 float line=abs(fract(elev/25.+.5)-.5)*25.;
 tone*=1.-.27*(1.-smoothstep(.02,.15+fwidth(elev),line))*smoothstep(.55,1.5,pixel);
 }
 if(night){
 tone+=smoothstep(.68,1.,sun)*vec3(.08,.1,.13)*(1.-timber);
 }
${ribsGLSL}
 tone=mix(tone,rock.rgb,rock.a);
${skyGLSL}
 `
     : tree
       ? `
${warns ? " if(max(danger.r,danger.g)>.09)discard;" : ""}
 tone=mix(woodsDark*.63,woodsLight,sun*.84)+patchy*.32;
 float branch=foliage.x;
 float snowCap=smoothstep(.48,.82,branch+.19*foliage.z+.06*sun);
 tone*=.82+.22*foliage.z;
 if(foliage.y>.5)tone=mix(tone,shade*.76+sun*.18,1.-smoothstep(.38,.47,branch));
 tone=mix(tone,mix(shade,snow,sun*.77),snowCap*(.36+.26*foliage.z));
 if(branch<0. && foliage.y<.5)tone=mix(woodsDark,vec3(.36,.19,.12),.6);
 // Boughs say how much of their cap has come. Plain skirts have it at the top.
 float cap=foliage.w<0.?step(1.,branch):foliage.w;
 tone=mix(tone,mix(shade,snow,sun),.65*cap);
 tone+=smoothstep(.7,1.02,level)*.06;
 `
       : `
 tone=mix(distant*.83,distant*1.3,sun);
 `
 }
 ${tinted && (near || tree) ? densityGLSL : ""}
${airGLSL} ${tinted ? (near || tree ? zonesGLSL : beyondGLSL) : ""}
 ${
   near
     ? `
 // Lamps shine through haze and fog, so they come after both.
${lampsGLSL}
 if(night)tone=mix(tone,vec3(1.65,.84,.33),mask.g);
${contourGLSL} vec3 heat=danger.r>.71?vec3(1.29,.095,.22):vec3(1.27,.49,.065);
 heat=mix(heat,vec3(1.28,1.02,.23),smoothstep(.1,.65,danger.g));
 float stripes=smoothstep(.4,.56,fract((loc.x+loc.z)/22.));
 tone=mix(tone,heat*(.86+sun*.19-.15*stripes),smoothstep(.07,.37,max(danger.r,danger.g))*.96);
 tone=mix(tone,vec3(1.,.16,.69),smoothstep(.04,.46,steep.b)*steepOn);
 `
     : ""
 }
 outgoingLight=pow(max(vec3(.012),tone),vec3(2.28))*.92;
 #include <opaque_fragment>
 `,
        );
    };
    return mat;
  }
  const shadow = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  shadow.customProgramCacheKey = () => "ground-shadow";
  for (const kind of ["far", "near"]) {
    const ground = land[kind],
      mat = material(kind, ground);
    if (kind === "near")
      shadow.onBeforeCompile = (s) => {
        placeGround(s, ground);
        fine?.sink(s);
      };
    for (const g of groundTiles(ground.tiles)) {
      const mesh = new T.Mesh(g, mat);
      mesh.receiveShadow = mesh.castShadow = kind === "near";
      mesh.customDepthMaterial = shadow;
      scene.add(mesh);
    }
  }
  const fineShadow = new T.MeshDepthMaterial({
    depthPacking: T.RGBADepthPacking,
  });
  if (fine) {
    const mat = material("fine");
    fineShadow.customProgramCacheKey = () => "fine-shadow";
    fineShadow.onBeforeCompile = fine.lay;
    for (const mesh of fine.group.children)
      Object.assign(mesh, { material: mat, customDepthMaterial: fineShadow });
  }
  // Hazard patches cut trees away with `discard`, which turns off early depth
  // tests on most GPUs. Use that shader only while the patches show.
  const plain = material("tree"),
    cut = material("tree-steep");
  const stand = forest(land.forest, gl, fine),
    trees = stand.group;
  const canopy = new T.Group();
  canopy.add(trees, stand.hero);
  for (const mesh of [...trees.children, ...stand.hero.children])
    mesh.material = plain;
  scene.add(canopy);
  /** The light and air of the ground, for shaders of what lies on it. */
  const air = {
    uniforms,
    /** Reads where the sun does not reach. */
    lit: sunlit,
    pars: `${lookGLSL} uniform sampler2D lights; uniform float trailsOn; uniform vec2 contour;
 ${navigation ? "uniform sampler2D wayMap; uniform float zonesOn;" : ""}`,
    air: `${placeGLSL}${patchyGLSL}
 float dist=length(eyeward)*aloft.x;
 vec2 uv0=loc.xz/frame.x+.5;
${airGLSL}${navigation ? zonesGLSL : ""}
${lampsGLSL}
${contourGLSL}`,
  };
  const rivers = water(pack, land.water, { ...air, fine, sun });
  scene.add(rivers.group);
  return {
    forest: land.forest,
    snow,
    air,
    /** Streamed ground, or null. */
    fine,
    // Shaders to compile ahead of their first use.
    spare: trees.children[0] && new T.Mesh(trees.children[0].geometry, cut),
    /** Paint and send again what a lost GPU context forgot. */
    restore() {
      stand.restore();
      fine?.restore();
      relief.image.data = reliefOf(pack);
      markRuns(relief.image.data, pack, runs.holds);
      relief.needsUpdate = true;
      // A new context has to be asked for its texture formats again.
      maskFormat(gl);
      const again = masks(pack, { mask: maskKind, previous }, createCanvas);
      // The old textures went with the context.
      covers = coverMaps(again.cover);
      [uniforms.coverMap.value, uniforms.coverHalf.value] = covers;
      uniforms.woodMap.value = covers[1] ?? covers[0];
      if (lights) uniforms.lights.value = lights = litMap(again.lights);
      if (ways) uniforms.wayMap.value = ways = wayMap(pack);
    },
    dispose() {
      for (const item of [
        ...covers,
        lights,
        ways,
        relief,
        uniforms.noiseMap.value,
        uniforms.skyMap.value,
        plain,
        cut,
        shadow,
        fineShadow,
        snow,
        rivers,
        shapes,
        stand,
        fine,
      ])
        item?.dispose();
    },
    detail(cam, focus, pushed) {
      const { y } = cam.position,
        { smoothstep } = T.MathUtils;
      uniforms.aloft.value.set(
        1 - 0.58 * smoothstep(y, 2800, 6800),
        1 - 0.62 * smoothstep(y, 2600, 5000),
      );
      snow.focus(cam.position, focus);
      shapes.follow(cam.position.distanceTo(focus) - pushed);
      stand.thin(cam.position, focus, pushed, cam);
      rivers.thin(cam.position);
      return fine?.follow(cam, focus, pushed);
    },
    flow: rivers.tick,
    ripples: rivers.ripples,
    groom: snow.update,
    grooming: snow.working,
    /** Keep lines on the ground as wide on every screen. */
    fit(ratio, focal) {
      uniforms.contour.value.y = ratio;
      rivers.fit(focal);
    },
    /** Light what three.js does not light itself. Goes after the sun has moved. */
    light() {
      const { toSun, lowSun, fromSun, skyward, sunwind } = uniforms,
        { x, y, z } = toSun.value.copy(sun.position).normalize();
      lowSun.value.set(x, 0.1 * y, z).normalize();
      const long = Math.hypot(x, 0.9, z),
        { x: a, z: b } = lowSun.value;
      skyward.value.set(x / long, 0.9 / long, z / long, 1 / Math.max(y, 0.25));
      sunwind.value.set(a * WIND[0] + b * WIND[1], b * WIND[0] - a * WIND[1]);
      fromSun.value.set(y, x, z, (-128 / 255) * (x + z));
      rivers.light();
    },
    update(state) {
      const {
        trails,
        trees: wood,
        steepness: warning,
        contours,
        water: wet,
      } = state.layers;
      const { light, diffuse } = state.sky;
      if (previous !== state.previous || status !== state.ops.version) {
        previous = state.previous;
        status = state.ops.version;
        markAgain();
        // Lights stay off on runs that are closed that day.
        if (lights) {
          lights.dispose();
          lights = litMap(litTexture(pack, createCanvas, previous));
          uniforms.lights.value = lights;
        }
      }
      const zones = !!navigation && state.shows("zones"),
        density = !!navigation && state.shows("density");
      if (zones && !ways) uniforms.wayMap.value = ways = wayMap(pack);
      canopy.visible = wood;
      rivers.group.visible = wet;
      for (const mesh of [...trees.children, ...stand.hero.children])
        mesh.material = warning ? cut : plain;
      for (const [name, value] of Object.entries({
        trailsOn: trails,
        treesOn: wood,
        steepOn: warning,
        contoursOn: contours && light === 1,
        zonesOn: zones,
        densityOn: density,
        grey: light === 1 && state.sky.deck > 0,
        styleId: light,
        deck: state.sky.deck,
        hazeAmount: state.sky.haze,
        rainAmount: state.sky.wet,
        veilAmount: state.sky.veil,
        cloudiness: state.sky.cloudiness,
      }))
        uniforms[name].value = +value;
      snow.wear(state);
      const bare = bareUniforms(state.snowpack);
      uniforms.bareFrom.value.fromArray(bare.from);
      uniforms.bareLeast.value = bare.least;
      uniforms.contour.value.x = state.layers.treeline
        ? (state.treeline ?? 0)
        : 0;
      const colors = groundColors(light, state.sky);
      // Corduroy is as clear in soft light as in the sun.
      snow.tone(diffuse ? groundColors(1, {}) : colors, light === 3);
      for (const name of COLORS)
        uniforms[name].value.fromArray(
          // Soft light has no warm cast to take away.
          zones && !diffuse ? plainGround(colors[name], state) : colors[name],
        );
      // Clouds spread the light of the sun over the whole sky.
      const direct = diffuse ? 0.3 : 1 - Math.min(1, 2 * state.sky.cloudiness);
      uniforms.bounce.value
        .copy(uniforms.snow.value)
        .divide(uniforms.shade.value)
        .subScalar(0.5)
        .max(new T.Vector3())
        .multiplyScalar(BOUNCE * direct);
    },
  };
}
