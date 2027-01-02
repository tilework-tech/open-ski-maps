// The glow around bright lights: windows, lamps, lit runs and the sun. Each picture
// of a chain is half as wide as the one before, and on the way back every one adds
// its own, wider halo. After the first, a pass takes four reads, which the filter of the GPU
// turns into the sixteen or nine pixels under them.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

/** How much of the glow lies over the picture. */
const GLOW = 0.32;
/** Pictures in the chain. The first has a quarter of the width and the height. */
const LEVELS = 6;
/** The luminance at which light starts to glow, and where all of it does. */
const DIM = 1.25,
  BRIGHT = 1.65,
  /** A glint can be far brighter than any lamp for one frame. Count it as a lamp. */
  LAMP = 2.5;

const vertexShader = `
out vec2 spot;
void main(){spot=uv;gl_Position=vec4(position.xy,0.,1.);}`;
/** Four reads around a place, each `reach` texels off in both directions. */
const four = (read) =>
  ["vec2(-1,-1)", "vec2(1,-1)", "vec2(-1,1)", "vec2(1,1)"]
    .map((way) => read(`spot+reach*${way}`))
    .join("+");

const soften = `void main(){color=vec4(.25*(${four((at) => `texture(source,${at}).rgb`)}),1.);}`;

function pass(fragmentShader, uniforms, more) {
  return new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    uniforms: {
      source: { value: null },
      reach: { value: new T.Vector2() },
      ...uniforms,
    },
    vertexShader,
    fragmentShader: `
in vec2 spot;
uniform sampler2D source;
uniform vec2 reach;
out vec4 color;
${fragmentShader}`,
    depthTest: false,
    depthWrite: false,
    ...more,
  });
}

/** Makes the glow of the picture in `target`, of which `portion` is in use. */
export function createBloom(target, portion) {
  const levels = Array.from(
    { length: LEVELS },
    () =>
      new T.WebGLRenderTarget(1, 1, {
        // 4 bytes a pixel, which phones also compress and read at full speed.
        format: T.RGBFormat,
        type: T.UnsignedInt101111Type,
        depthBuffer: false,
      }),
  );
  // Every pixel counts by itself. Averages of several would dim a small light until
  // it does not glow, and then it would flicker as it moves. `max` comes first
  // because it also turns a broken number into none, which would otherwise spread
  // over the whole screen.
  const gather = pass(
      `
uniform vec4 portion;
void main(){
 vec2 size=vec2(textureSize(source,0));
 ivec2 end=ivec2(portion.xy*size)-1,corner=ivec2(floor(spot*portion.xy*size-1.5));
 vec3 sum=vec3(0.);
 for(int i=0;i<16;i++){
  vec3 c=max(texelFetch(source,clamp(corner+ivec2(i&3,i>>2),ivec2(0),end),0).rgb,vec3(0.));
  float level=dot(c,vec3(.2126,.7152,.0722));
  sum+=c*clamp((level-${DIM.toFixed(2)})*${(1 / (BRIGHT - DIM)).toFixed(3)},0.,1.)*min(1.,${LAMP.toFixed(1)}/max(level,.001));
 }
 color=vec4(${(GLOW / 16).toFixed(3)}*sum,1.);
}`,
      { portion },
    ),
    // At three quarters of a texel, they weigh the 16 pixels 1 3 3 1 both ways.
    shrink = pass(soften),
    widen = pass(soften, undefined, {
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
    }),
    quad = new FullScreenQuad(null);
  function run(renderer, material, from, to, reach) {
    const { source, reach: way } = material.uniforms;
    source.value = from.texture;
    way.value.set(reach / from.width, reach / from.height);
    quad.material = material;
    renderer.setRenderTarget(to);
    quad.render(renderer);
  }
  return {
    texture: levels[0].texture,
    /** Everything here that needs a shader. */
    materials: [gather, shrink, widen],
    setSize(width, height) {
      let w = width / 2,
        h = height / 2;
      for (const level of levels)
        level.setSize(
          Math.max(1, Math.ceil((w /= 2))),
          Math.max(1, Math.ceil((h /= 2))),
        );
    },
    render(renderer) {
      run(renderer, gather, target, levels[0], 0);
      for (let i = 1; i < LEVELS; i++)
        run(renderer, shrink, levels[i - 1], levels[i], 0.75);
      const { autoClear } = renderer;
      renderer.autoClear = false;
      for (let i = LEVELS - 1; i; i--)
        run(renderer, widen, levels[i], levels[i - 1], 0.5);
      renderer.autoClear = autoClear;
    },
    dispose() {
      for (const item of [...levels, gather, shrink, widen, quad])
        item.dispose();
    },
  };
}
