// Marks on the snow itself: where the visitor is, which place was chosen, and the
// shade around the foot of a stake. Each is a box that the GPU fills in only
// where the finished picture of the ground lies inside it. So a mark takes the
// shape of the ground, and what stands in front of it covers it. In woods it
// lies on the crowns, as light from above would.
import * as T from "three";

const SHADE = 0,
  RING = 1,
  VISITOR = 2;
/** Radius in CSS pixels of the ring, and of the dot with its border. */
const RING_SIZE = 8,
  DOT = 9.5;
/** How long the dot of the visitor pulses once it is found, and one pulse, in ms. */
const PULSE = 2200,
  PULSES = 3;
/** Half of how far the visitor looks along their heading, as an angle. */
const SIGHT = (28 * Math.PI) / 180;

const vertexShader = `
// The middle of a mark and the size of its box, then what it is and its numbers.
attribute vec4 middle,facts;
attribute vec3 upward;
uniform vec3 frame;
flat varying vec3 vMiddle,vUp;
flat varying vec4 vFacts;
flat varying vec3 vSpot;
void main(){
 vFacts=facts;
 vUp=mat3(viewMatrix)*upward;
 vMiddle=(viewMatrix*vec4(middle.xyz,1.)).xyz;
 vec4 at=projectionMatrix*vec4(vMiddle,1.);
 vSpot=vec3((at.xy/at.w*.5+.5)*frame.xy,at.w);
 gl_Position=projectionMatrix*viewMatrix*vec4(middle.xyz+position*vec3(middle.w,max(middle.w*1.8,60.),middle.w),1.);
}`;
const fragmentShader = `
uniform highp sampler2D ground;
// The share of it that holds the picture.
uniform vec4 portion;
// The size of the picture in its own pixels, and how many make a CSS pixel.
uniform vec3 frame;
uniform mat4 lens;
uniform float focal,beat;
flat varying vec3 vMiddle,vUp;
flat varying vec4 vFacts;
flat varying vec3 vSpot;
vec4 sum=vec4(0.);
void over(vec3 color,float alpha){
 float all=alpha+sum.a*(1.-alpha);
 sum=vec4((color*alpha+sum.rgb*sum.a*(1.-alpha))/max(all,1e-4),all);
}
float cover(float inside){return clamp(inside*frame.z+.5,0.,1.);}
void main(){
 float z=texelFetch(ground,ivec2(gl_FragCoord.xy*portion.xy),0).r;
 if(z>=1.)discard;
 float far=lens[3][2]/(z*2.-1.+lens[2][2]);
 vec3 place=vec3((gl_FragCoord.xy/frame.xy*2.-1.+vec2(lens[2][0],lens[2][1]))*far/vec2(lens[0][0],lens[1][1]),-far);
 vec3 off=(place-vMiddle)*mat3(viewMatrix);
 float aside=length(off.xz),span=far/focal;
 if(vFacts.x<.5){
  if(abs(off.y)<vFacts.y*1.5)over(vec3(.09,.11,.24),.42*(1.-smoothstep(.1,1.,aside/vFacts.y)));
 }else{
  // What one CSS pixel spans at the middle of the mark, if that is in front of the
  // eye. The circle of a visitor can also reach there from behind it.
  float pixel=max(vSpot.z,1.)/focal;
  // Marks of a fixed size on the screen lie as the ground there does, but never
  // so flat that they are hard to see.
  float facing=dot(vUp,normalize(-vMiddle));
  vec2 down=length(vUp.xy)>.001?normalize(vUp.xy):vec2(0.,1.),q=(gl_FragCoord.xy-vSpot.xy)/frame.z;
  float r=length(vec2(dot(q,vec2(-down.y,down.x)),dot(q,down)/clamp(facing,.7,1.)));
  // Ground that is much nearer or farther only looks as if it were beside it.
  // From afar, woods around the place may carry the mark as well.
  float reach=12.*pixel/clamp(facing,.1,1.)+2.+45.*smoothstep(250.,850.,vSpot.z);
  float here=step(0.,vSpot.z)*step(length(off),reach);
  if(vFacts.x<1.5){
   float edge=abs(r-${RING_SIZE - 1}.);
   over(vec3(.06,.05,.16),.55*here*(1.-smoothstep(1.,4.5,edge)));
   over(vec3(1.,.82,.4),here*cover(1.4-edge));
  }else{
   float fine=clamp(fwidth(aside),.3*span,6.*span);
   if(vFacts.y>0.){
    over(vec3(.184,.545,1.),.2*clamp((vFacts.y-aside)/fine+.5,0.,1.));
    over(vec3(.49,.718,1.),.85*clamp(1.25-abs(aside-vFacts.y)/fine,0.,1.));
   }
   if(vFacts.w>0.&&aside>.01){
    float turn=acos(clamp(dot(off.xz/aside,vec2(sin(vFacts.z),-cos(vFacts.z))),-1.,1.));
    over(vec3(.184,.545,1.),.62*clamp((${SIGHT.toFixed(4)}-turn)*aside/fine+.5,0.,1.)*(1.-smoothstep(.15,1.,aside/vFacts.w)));
   }
   if(beat>=0.)over(vec3(.184,.545,1.),here*.55*(1.-beat)*cover(7.+15.*beat-r));
   over(vec3(.04,.06,.16),.35*here*(1.-smoothstep(${DOT}-1.,${DOT}+3.,r)));
   over(vec3(1.),here*cover(${DOT}-r));
   over(vec3(.1216,.4902,1.),here*cover(${DOT - 2.8}-r));
  }
 }
 if(sum.a<.004)discard;
 gl_FragColor=sum;
}`;

/** `surface` gives the height of the ground. `ground` has the `depth` of its picture. */
export function createMarks({ surface, ground, radius }) {
  const scene = new T.Scene(),
    uniforms = {
      ground: { value: ground.depth },
      portion: ground.portion,
      frame: { value: new T.Vector3(1, 1, 1) },
      lens: { value: new T.Matrix4() },
      focal: { value: 1 },
      beat: { value: -1 },
    },
    paint = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      // The far sides also show while the eye is inside the box.
      side: T.BackSide,
      toneMapped: false,
    });
  paint.uniforms = uniforms;
  scene.name = "Marks on the snow";
  const cube = new T.BoxGeometry(2, 2, 2);
  let geometry, room;
  /** Make space for `most` marks. */
  function grow(most) {
    geometry?.dispose();
    room = most;
    geometry = new T.InstancedBufferGeometry();
    geometry.setIndex(cube.index);
    geometry.setAttribute("position", cube.attributes.position);
    for (const [name, size] of [
      ["middle", 4],
      ["facts", 4],
      ["upward", 3],
    ])
      geometry.setAttribute(
        name,
        new T.InstancedBufferAttribute(new Float32Array(most * size), size),
      );
  }
  let chosen = null,
    visitor = null,
    shades = [],
    since = Infinity,
    view = null;
  const middle = new T.Vector3();
  function put(i, { x, z }, size, facts) {
    const { attributes } = geometry,
      step = 25,
      within = (v) => Math.max(-radius, Math.min(radius, v)),
      at = (a, b) => surface(within(a), within(b));
    attributes.middle.setXYZW(i, x, at(x, z), z, size);
    attributes.facts.setXYZW(i, ...facts);
    middle
      .set(
        at(x - step, z) - at(x + step, z),
        2 * step,
        at(x, z - step) - at(x, z + step),
      )
      .normalize()
      .toArray(attributes.upward.array, i * 3);
  }
  grow(2);
  const mesh = new T.Mesh(geometry, paint);
  mesh.frustumCulled = false;
  scene.add(mesh);
  function write() {
    // What has not risen has no shade, and needs no shader either.
    const standing = shades.filter((s) => s.grown > 0),
      count = standing.length + !!chosen + !!visitor;
    scene.visible = count > 0;
    if (!count || !view) return;
    if (count > room) {
      grow(count + 2);
      mesh.geometry = geometry;
    }
    const { eye, focal, range } = view,
      /** Map units that one CSS pixel spans there. */
      pixel = ({ x, z }) =>
        Math.max(4, Math.hypot(eye.x - x, eye.y - surface(x, z), eye.z - z)) /
        focal;
    let i = 0;
    for (const s of standing) {
      const size = s.size * s.grown * 0.3;
      put(i++, s, size, [SHADE, size, 0, 0]);
    }
    if (chosen) put(i++, chosen, pixel(chosen) * 16, [RING, 0, 0, 0]);
    if (visitor) {
      const { accuracy, heading } = visitor,
        ahead = heading === null ? 0 : range * 0.06,
        reach = Math.max(pixel(visitor) * 30, accuracy * 1.05, ahead);
      put(i++, visitor, reach, [
        VISITOR,
        accuracy,
        ((heading ?? 0) * Math.PI) / 180,
        ahead,
      ]);
    }
    geometry.instanceCount = i;
    for (const a of Object.values(geometry.attributes))
      if (a.isInstancedBufferAttribute) a.needsUpdate = true;
  }
  return {
    scene,
    get visible() {
      return scene.visible;
    },
    /**
     * Put the ring at a place, as [x, z], or take it away. Returns whether that
     * changes the picture.
     */
    choose(place) {
      if (!place && !chosen) return false;
      chosen = place && { x: place[0], z: place[1] };
      write();
      return true;
    },
    /** Where the visitor is, as `tracker` tells it, or null. */
    visit(at) {
      if (at && !visitor) since = 0;
      visitor = at;
      write();
    },
    /** Fit the marks to a view. `stakes` stand in the snow and shade it. */
    look(cam, { width, height }, focal, ratio, range, stakes) {
      view = { eye: cam.position, focal, range };
      shades = stakes;
      uniforms.frame.value.set(width * ratio, height * ratio, ratio);
      uniforms.lens.value.copy(cam.projectionMatrix);
      uniforms.focal.value = focal;
      write();
    },
    /** Follow stakes that rise or sink. */
    shade: write,
    /** Returns whether the pulse around a visitor who was just found goes on. */
    tick(ms) {
      const { beat } = uniforms,
        was = beat.value;
      since += ms;
      beat.value =
        visitor && since < PULSE * PULSES ? (since % PULSE) / PULSE : -1;
      return was >= 0 || beat.value >= 0;
    },
    dispose() {
      geometry?.dispose();
      cube.dispose();
      paint.dispose();
    },
  };
}
