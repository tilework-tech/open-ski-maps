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

// Two sizes of the texture hide that it repeats. The first axis lies along the
// wind, which comes from one side everywhere, as on a map.
export const grainParsGLSL = `
 uniform mediump sampler2DArray grainMap; uniform float shaped;
 const vec4 EVEN=vec4(.50196);
 const vec2 wind=vec2(.83,.56);
 vec2 downwind(vec2 v){return vec2(dot(v,wind),dot(v,vec2(-wind.y,wind.x)));}
`;
/**
 * Reads both sizes. Small shapes fade by themselves before a pixel holds them.
 *
 * Everything that the ground needs of them later is worked out here, as single
 * numbers. What the shader keeps for later takes up registers until then, and
 * with too many, phones move them to memory and back at every pixel. `map` has
 * the half size of the mask at `level`, see `woodsGLSL`.
 */
export const grainGLSL = (map, level, streamed) => `
 vec2 blown=downwind(loc.xz);
 vec4 grain=mix(EVEN,texture(grainMap,vec3(blown/14.3,0.)),shaped),swell=mix(EVEN,texture(grainMap,vec3(mat2(.985,.174,-.174,.985)*blown/89.,0.)),shaped);
 // How much of a blotch lies here, where needles gather, how far tracks weave,
 // and the woods beside this place.
 float scrap=.27*grain.a+.53*swell.a+.2*grain.b,weave=swell.a;
 float beside=textureLod(${map},uv0+(vec2(swell.a,grain.a)-.5)*11./frame.x,${level}.).r;
 // How far drifts turn from a sun that stands low in its own direction.
 // Each size goes before its repeats would be close enough together to see.
 vec2 lean=1.2*(grain.rg-.50196)*(1.-smoothstep(.15,.7,pixel))+1.45*(swell.rg-.50196)*(1.-smoothstep(.45,1.9,pixel));
 float drift=-1.5*dot(lean,downwind(lowSun.xz));
${streamed} // What shines toward the eye: wet snow in rain, and else the sun on snow and on
 // single crystals. Each flashes from some sides only, and stands still while the
 // eye does. Crystals go before they would be as large as several pixels.
 vec3 eyeward=normalize(vViewPosition);
 float shine;
 if(rainAmount>0.){
  shine=1.-abs(dot(eyeward,normal));
  shine*=shine*shine;
 }else{
  float flash=abs(2.*fract(7.*grain.a+5.*swell.a+dot(eyeward,vec3(31.,23.,17.)))-1.);
  shine=max(dot(normal,normalize(eyeward+directionalLights[0].direction)),0.);
  shine*=shine;shine*=shine;shine*=shine;
  shine=sun*(1.-beside)*(.09*shine*(1.-smoothstep(.8,2.4,pixel))+clamp(22.*grain.b-21.,0.,1.)*flash*flash*(.8+2.*shine)*smoothstep(.015,.035,pixel));
 }
`;

/**
 * How much of the ground is needles and twigs under trees. Each texel of the
 * mask is a wood or is not, so close up it would show as squares. Its half size
 * holds plain averages in every texture format. Read those a little aside, and
 * let the blotches of the grain decide, place by place, whether needles or snow
 * lie there. On average that keeps the share of the mask, so nothing changes at
 * once on the way closer. `level` is where `map` has the half size.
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
  float pool=smoothstep(.08,.9,wood)*dense;
  tone=mix(tone,shade*vec3(.66,.72,.8),.8*pool*(1.-coarse));
  timber=mix(.8*pool*smoothstep(-.3,.34,wood-.45-scrap),timber,coarse);
 }
`;

/**
 * Sunlit snow is almost white and ground in shadow is even, so neither shows
 * small shapes by itself. Shade them by how far they turn from the slope that
 * they lie on, as if the sun stood low in the same direction. `streamed` adds
 * the shapes of the survey.
 */
export const driftGLSL = `
 float ripple=drift*(1.-.7*smoothstep(.1,.6,stand))*(1.-groomed);
 float worn=.5-.5*smoothstep(.8,2.4,pixel);
 // Almost white snow needs some shade before a slope in the sun can look brighter.
 tone=mix(tone,shade,clamp(.16*sun*worn-ripple*(night?1.:1.+.75*sun),0.,.66));
 // Crests in the shade catch the sky, and turn to the color of the sun only where
 // it reaches them. Mixing the two outright would be gray.
 tone+=clamp(ripple*.6,0.,.5)*mix(shade*vec3(.5,.62,.5),(snow-shade)*.5,smoothstep(.05,.7,sun+ripple*.3));
 if(rainAmount==0.)tone+=(1.-timber)*shine*vec3(1.,.95,.86);
`;
