// The picture of the ground on its way to the canvas. world.js draws the ground,
// the forest and the buildings into a target, and keeps that while only lifts and
// riders move over it.
import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { createBloom } from "./bloom.js";

/** The light that a lens loses in the corners, and hardly any near the middle. */
const FALLOFF = 0.16,
  // Scales the way to a corner so that its fourth power is the fall-off.
  WIDE = Math.SQRT2 * FALLOFF ** 0.25;

/**
 * Where the eye stands for the pictures that are averaged at rest, in pixels off
 * the first one. Together they see nine evenly spread points of each pixel. The
 * last is the closest to the first, because the depth of that one stays.
 */
const SPOTS = [[0.444, -0.222], [-0.222, -0.444], [0.222, 0.333], [-0.444, -0.111], [-0.111, 0.444], [0.333, 0.111], [-0.333, 0.222], [0.111, -0.333]]; // prettier-ignore

/**
 * Puts the picture of the ground from `target` on the canvas. `portion` is a
 * uniform for everything that reads the target: in x and y the share of its width
 * and height that holds the picture, and in z and w where its last pixels end.
 */
export function createPicture(target) {
  const portion = { value: new T.Vector4(1, 1, 1, 1) },
    groundDepth = { value: target.depthTexture },
    dark = new T.DataTexture(new Uint8Array(4), 1, 1),
    bloom = createBloom(target, portion);
  dark.needsUpdate = true;
  const pass = (fragmentShader, more) =>
    new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      vertexShader:
        "out vec2 spot;\nvoid main(){spot=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader,
      blending: T.NoBlending,
      ...more,
    });
  // One pass does all that a pixel needs on its way: glow, lens, tones and depth. The
  // depth goes along, so that whatever comes later is hidden by the ground.
  const develop = pass(
      `
in vec2 spot;
uniform sampler2D ground,glow;
uniform highp sampler2D groundDepth;
uniform vec4 portion;
uniform float averaged;
out highp vec4 color;
void main(){
 vec2 at=min(spot*portion.xy,portion.zw),off=${WIDE.toFixed(4)}*spot-${(WIDE / 2).toFixed(4)};
 vec4 found=texture(ground,at);
 float far=dot(off,off);
 // Averages carry the sum of their weights. Other pictures have none.
 vec3 light=found.rgb/${target.texture.format === T.RGBFormat ? "found.a" : "mix(1.,found.a,averaged)"}+texture(glow,spot).rgb;
 color=sRGBTransferOETF(vec4(toneMapping(light*(1.-far*far)),1.));
 gl_FragDepth=texture(groundDepth,at).r;
}`,
      {
        uniforms: {
          ground: { value: target.texture },
          groundDepth,
          portion,
          glow: { value: dark },
          averaged: { value: 0 },
        },
      },
    ),
    // Bright light would win every average and leave its edges hard. Weigh it down,
    // much as the tones do afterwards, and keep the sum of the weights.
    gather = pass(
      `
uniform sampler2D ground;
out highp vec4 color;
void main(){
 vec3 light=max(texelFetch(ground,ivec2(gl_FragCoord.xy),0).rgb,vec3(0.));
 color=vec4(light,1.)/(1.+max(light.r,max(light.g,light.b)));
}`,
      {
        uniforms: { ground: develop.uniforms.ground },
        depthTest: false,
        depthWrite: false,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor,
      },
    ),
    quad = new FullScreenQuad(develop);
  let sum = null, // The pictures at rest, added up.
    added = 0;
  /** Add the picture in the target to the sum. */
  function add(renderer) {
    const { autoClear } = renderer;
    sum ??= new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
      depthBuffer: false,
    });
    sum.setSize(target.width, target.height);
    gather.uniforms.ground.value = target.texture;
    quad.material = gather;
    renderer.setRenderTarget(sum);
    // The first one replaces what was there.
    renderer.autoClear = !added;
    gather.blending = added++ ? T.CustomBlending : T.NoBlending;
    quad.render(renderer);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(null);
  }
  // At rest, the lines and marks on the snow stay as they are too. Painting them
  // takes longer than the ground does by then, so a copy of the canvas has all.
  const kept = { value: null },
    copy = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        uniforms: { kept, groundDepth },
        vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: `
uniform sampler2D kept;
uniform highp sampler2D groundDepth;
out vec4 color;
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy);
 color=texelFetch(kept,at,0);
 gl_FragDepth=texelFetch(groundDepth,at,0).r;
}`,
        blending: T.NoBlending,
      }),
    ),
    still = new T.Scene(),
    eye = new T.Camera();
  copy.frustumCulled = false;
  still.add(copy);
  let whole = false; // Whether the copy shows what the canvas should.
  return {
    portion,
    /** Draw the next picture with this share of the width and the height. */
    fit(share) {
      const { width, height } = target,
        [w, h] = [width, height].map((v) => Math.ceil(v * share));
      target.viewport.set(0, 0, w, h);
      target.scissor.set(0, 0, w, h);
      // Also keeps the GPU from clearing and smoothing what nobody reads.
      target.scissorTest = share < 1;
      portion.value.set(
        w / width,
        h / height,
        share < 1 ? (w - 0.5) / width : 1,
        share < 1 ? (h - 0.5) / height : 1,
      );
    },
    /** The target was drawn anew. `glows` says whether its lights do. */
    took(renderer, glows) {
      added = 0;
      if (glows) bloom.render(renderer);
      develop.uniforms.glow.value = glows ? bloom.texture : dark;
    },
    /** How many more pictures make this one smoother. */
    get wanting() {
      return SPOTS.length + 1 - Math.max(1, added);
    },
    /**
     * Average the picture with one from `draw`, which sees the ground from an eye
     * that stands a part of a pixel off. Nothing that moves is in it.
     */
    smooth(renderer, camera, draw) {
      if (!added) add(renderer);
      const { elements } = camera.projectionMatrix,
        [x, y] = SPOTS[added - 1],
        was = [elements[8], elements[9]];
      elements[8] += (2 * x) / target.width;
      elements[9] += (2 * y) / target.height;
      draw();
      [elements[8], elements[9]] = was;
      add(renderer);
    },
    /** Put the ground on the canvas. */
    show(renderer) {
      const { ground, averaged } = develop.uniforms;
      ground.value = (added ? sum : target).texture;
      averaged.value = +!!added;
      quad.material = develop;
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    /** Match the size of the target. */
    resize() {
      added = 0;
      bloom.setSize(target.width, target.height);
    },
    get kept() {
      return whole;
    },
    /** Remember what the canvas shows now, until `forget`. */
    keep(renderer) {
      const { width, height } = target;
      if (
        kept.value?.image.width !== width ||
        kept.value.image.height !== height
      ) {
        kept.value?.dispose();
        kept.value = new T.FramebufferTexture(width, height);
        // The canvas has no alpha, and the GPU only copies between equals.
        kept.value.format = T.RGBFormat;
        kept.value.internalFormat = "RGB8";
        kept.value.generateMipmaps = false;
      }
      renderer.copyFramebufferToTexture(kept.value);
      whole = true;
    },
    /** Put what was kept on the canvas again. */
    recall: (renderer) => renderer.render(still, eye),
    forget: () => (whole = false),
    /** Everything here that needs a shader, for the canvas and for a target. */
    shaders: [
      [develop, copy.material],
      [gather, ...bloom.materials],
    ],
    dispose() {
      kept.value?.dispose();
      for (const item of [
        sum,
        bloom,
        dark,
        develop,
        gather,
        quad,
        copy.geometry,
        copy.material,
      ])
        item?.dispose();
    },
  };
}
