// What the ground shader draws on snow and under trees beyond the elevation grid
// and the mask. All of it comes from the one texture of `grain`, which stands
// still on the map.
import * as T from "three";
import { maker } from "./background.js";
import { GRAIN } from "./grain.js";

/**
 * Views from closer than this ask for the small shapes. They show from about
 * 2500 m, so most visits have them long before.
 */
const CLOSE = 4500;
/** How long they take to show once they are made, in ms. */
const RISING = 700;

/**
 * The texture of small shapes. It is made away from the page, once somebody
 * first comes closer, and never before the first picture. Until then, and from
 * far away, the ground is smooth.
 * `still` tells whether the visitor prefers that nothing moves.
 */
export function smallShapes({ signal, wake, still }) {
  const plain = new Uint8Array([128, 128, 128, 128, 128, 128, 128, 128]),
    uniform = { value: layers(plain, 1) },
    shaped = { value: 0 };
  let asked = false;
  function layers(data, size) {
    const texture = new T.DataArrayTexture(data, size, size, 2);
    Object.assign(texture, {
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.RepeatWrapping,
      wrapT: T.RepeatWrapping,
      // More would make rock a fifth slower to draw.
      anisotropy: 1,
      needsUpdate: true,
    });
    return texture;
  }
  return {
    uniforms: { grainMap: uniform, shaped },
    follow(range) {
      if (asked || range > CLOSE) return;
      asked = true;
      const later = window.requestIdleCallback ?? ((f) => setTimeout(f, 200));
      later(() => {
        maker(signal)
          .then((data) => {
            uniform.value.dispose();
            uniform.value = layers(data, GRAIN);
            const start = performance.now();
            // They grow out of smooth ground, or the picture would change at once.
            (function rise() {
              if (signal.aborted) return;
              const part = Math.min(1, (performance.now() - start) / RISING);
              shaped.value = still() ? 1 : part;
              wake();
              if (shaped.value < 1) requestAnimationFrame(rise);
            })();
          })
          // The map left first.
          .catch(() => {});
      });
    },
    dispose: () => uniform.value.dispose(),
  };
}

/** Where the wind blows to, as parts to the east and to the south. */
export const WIND = [0.83, 0.56];
// Two sizes of the texture hide that it repeats. The first axis lies along the
// wind, which comes from one side everywhere, as on a map.
export const grainParsGLSL = `
 uniform mediump sampler2DArray grainMap; uniform float shaped;
 const vec4 EVEN=vec4(.50196);
 const vec2 wind=vec2(${WIND});
 vec2 downwind(vec2 v){return vec2(dot(v,wind),dot(v,vec2(-wind.y,wind.x)));}
`;
// How rough close snow is as a mirror, and how much of the light ice mirrors when
// seen straight on.
const ROUGH = 0.52,
  ICE = 0.018;
/**
 * Reads both sizes. Small shapes fade by themselves before a pixel holds them.
 *
 * Everything that the ground needs of them later is worked out here, as single
 * numbers. What the shader keeps for later takes up registers until then, and
 * with too many, phones move them to memory and back at every pixel. `map` has
 * the half size of the mask at `level`, see `woodsGLSL`. `streamed` adds the
 * shapes of the survey to the drift.
 */
export const grainGLSL = (map, level, streamed) => `
 vec2 blown=downwind(loc.xz);
 vec4 grain=mix(EVEN,texture(grainMap,vec3(blown/14.3,0.)),shaped),swell=mix(EVEN,texture(grainMap,vec3(mat2(.985,.174,-.174,.985)*blown/89.,0.)),shaped);
 // How much of a blotch lies here, where needles gather, how far tracks weave,
 // and the woods beside this place.
 float scrap=.33*grain.a+.31*swell.a+.36*grain.b,weave=swell.a;
 float beside=textureLod(${map},uv0+(vec2(swell.a,grain.a)-.5)*11./frame.x,${level}.).r;
 // How far drifts turn from a sun that stands low in its own direction.
 // Each size goes before its repeats would be close enough together to see.
 vec2 lean=1.2*(grain.rg-.50196)*(1.-smoothstep(.15,.7,pixel))+1.45*(swell.rg-.50196)*(1.-smoothstep(.45,1.9,pixel));
 float drift=-1.5*dot(lean,sunwind);
${streamed} // What shines toward the eye: wet snow in rain, and else the sun on snow and on
 // single crystals. Each flashes from some sides only, and stands still while the
 // eye does. Crystals go before they would be as large as several pixels.
 vec3 eyeward=normalize(cameraPosition-loc);
 // Along the ground, snow mirrors the bright sky over the horizon.
 float graze=1.-clamp(dot(up,eyeward),0.,1.),shine;
 graze*=graze*graze;
 if(rainAmount>0.)shine=graze;
 else{
  float flash=abs(2.*fract(7.*grain.a+5.*swell.a+dot(eyeward,vec3(31.,23.,17.)))-1.);
  flash*=flash;
  // Rough ice, whose faces lean as the wind left them. It throws light on toward
  // whoever looks against a low sun, and very little of it back.
  vec3 middle=normalize(eyeward+toSun);
  float upright=clamp(dot(up,middle)-dot(lean,downwind(middle.xz)),0.,1.),around=1.-dot(eyeward,middle),spread=1.-${(1 - ROUGH ** 4).toFixed(4)}*upright*upright;
  float mirrored=around*around;
  mirrored*=mirrored*around;
  shine=${(0.25 * (ROUGH ** 2 + 1) * ROUGH ** 4).toFixed(4)}*(${ICE}+${1 - ICE}*mirrored)/(spread*spread);
  shine=sun*(1.-beside)*(shine+clamp(22.*grain.b-21.,0.,1.)*flash*flash*(1.2+3.*shine)*smoothstep(.015,.035,pixel));
 }
`;

/**
 * The ground under trees: a pool of cool shade on the snow, and needles in it.
 * Each texel of the mask is a wood or is not, so close up it would show as
 * squares. Its half size holds plain averages in every texture format. Read
 * those a little aside, and let both fade out beside the trees. From farther
 * away it is the mask itself. `level` is where `map` has the half size.
 */
export const woodsGLSL = (map, level, texel) => `
#define woodsNear(meters) textureLod(${map},uv0,log2(meters/${(texel * 2 ** (1 - level)).toFixed(4)})).r
 // Snow shows between the trees of a glade. Dense woods hide it. A few trees on
 // open ground leave it white.
 float wood=mask.r,stand=woodsNear(32.),timber=0.,coarse=1.;
 if(stand>.1&&treesOn>0.){
  coarse=smoothstep(.7,1.7,pixel);
  wood=mix(beside,wood,coarse);
  float dense=smoothstep(.12,.4,stand);
  timber=max(smoothstep(mix(.55,.72,coarse),1.,wood)*dense,.27*smoothstep(.4,.66,stand)*smoothstep(.2,.6,wood));
  // Close up, trees throw a pool of cool shade on the snow that fades out beside
  // them, and needles gather softly in it.
  float pool=smoothstep(.06,.94,wood)*dense;
  float dapple=pool*(1.-coarse)*(.96-.58*scrap-.22*sun);
  tone=mix(tone,shade*vec3(.58,.66,.78),dapple);
  timber=mix(.66*pool*smoothstep(-.15,.17,wood-.55-scrap-.42*drift),timber,coarse);
 }
`;

/**
 * Sunlit snow is almost white and ground in shadow is even, so neither shows
 * small shapes by itself. Shade them by how far they turn from the slope that
 * they lie on, as if the sun stood low in the same direction.
 */
export const driftGLSL = `
 float ripple=drift*(1.-.22*smoothstep(.1,.6,stand))*(1.-groomed);
 float worn=.5-.5*smoothstep(.8,2.4,pixel);
 // Almost white snow needs some shade before a slope in the sun can look brighter.
 tone=mix(tone,shade,clamp(.16*sun*worn-ripple*(night?1.:1.+.75*sun),0.,.66));
 // Crests in the shade catch the sky, and turn to the color of the sun only where
 // it reaches them. Mixing the two outright would be gray.
 tone+=clamp(ripple*.6,0.,.5)*mix(shade*vec3(.5,.62,.5),(snow-shade)*.5,smoothstep(.05,.7,sun+ripple*.3));
 if(rainAmount==0.){
  // What is mirrored does not enter the snow, so it replaces light and adds none.
  tone=mix(tone,max(tone,haze),(1.-timber)*.25*graze*max(0.,1.-shine));
  tone+=(1.-timber)*shine*max(0.,1.+groomed*4.*pattern)*(1.2*snow-.25*tone);
 }
`;
