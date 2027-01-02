// The picture of the ground on its way to the canvas. world.js draws the ground,
// the forest and the buildings into a target, and keeps that while only lifts and
// riders move over it.
import * as T from "three";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { swap } from "./shader.js";

/** Where the picture lies in its target, and how deep. */
const partGLSL = `
uniform highp sampler2D groundDepth;
uniform highp vec4 portion;
`;

/**
 * Puts the picture of the ground from `target` on the canvas. `portion` is a
 * uniform for everything that reads the target: in x and y the share of its width
 * and height that holds the picture, and in z and w where its last pixels end.
 */
export function createPicture(target) {
  const portion = { value: new T.Vector4(1, 1, 1, 1) },
    output = new OutputPass();
  output.renderToScreen = true;
  // The depth goes along, so that whatever comes later is hidden by the ground.
  output.uniforms.groundDepth = { value: target.depthTexture };
  output.uniforms.portion = portion;
  output.material.glslVersion = T.GLSL3;
  output.material.vertexShader =
    "#define attribute in\n#define varying out\n" +
    output.material.vertexShader;
  output.material.fragmentShader =
    `#define varying in\n#define texture2D texture\nout highp vec4 fragColor;\n#define gl_FragColor fragColor\n${partGLSL}` +
    swap(
      output.material.fragmentShader.replace(
        /void main\s*\(\s*\)\s*\{/,
        "$&\n vec2 spot=min(vUv*portion.xy,portion.zw);\n gl_FragDepth=texture2D(groundDepth,spot).r;",
      ),
      "texture2D( tDiffuse, vUv )",
      "texture2D( tDiffuse, spot )",
    );
  // At rest, the lines and marks on the snow stay as they are too. Painting them
  // takes longer than the ground does by then, so a copy of the canvas has all.
  const kept = { value: null },
    quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        uniforms: { kept, groundDepth: output.uniforms.groundDepth },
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
  quad.frustumCulled = false;
  still.add(quad);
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
    /** Put the ground on the canvas. */
    show: (renderer) => output.render(renderer, null, target),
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
    /** Everything here that needs a shader. */
    scene: still,
    dispose() {
      output.dispose();
      kept.value?.dispose();
      quad.geometry.dispose();
      quad.material.dispose();
    },
  };
}
