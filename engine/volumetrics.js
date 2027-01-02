// Each shaft represents a column of lit air. Integrating a round cross-section along
// the view gives a soft stripe. The ground's depth clips it at nearer ridges.
import * as T from "three";
import { EXAGGERATION } from "./pack.js";

export function scattering({ time, diffuse, overhead }) {
  if (diffuse) return 0;
  const strength =
    { "Golden Hour": 1, Morning: 0.78, Alpenglow: 0.48, Night: 0.22 }[time] ??
    0;
  return strength * (1 - overhead) ** 2;
}

/** A high point with falling ground on opposite sides, in drawn meters. */
export function crests({ height, radius, base, datum, vertical }) {
  const result = [],
    step = 128,
    high = (base + 0.64 * vertical - datum) * EXAGGERATION;
  const across = Math.floor((Math.min(radius, 3150) - step) / step);
  for (let j = -across; j <= across; j++)
    for (let i = -across; i <= across; i++) {
      const x = i * step,
        z = j * step,
        y = height(x, z);
      if (y < high) continue;
      const drop = Math.max(
        y - Math.max(height(x - step, z), height(x + step, z)),
        y - Math.max(height(x, z - step), height(x, z + step)),
      );
      if (drop > 6) result.push([x, y, z, Math.min(1, drop / 36)]);
    }
  return result;
}

const vertexShader = `
 attribute vec4 shaft;
 uniform vec3 direction;
 uniform mat4 sunView;
 uniform highp sampler2DShadow sunDepth;
 uniform float amount;
 varying vec2 uvAir;
 varying float glow;
 void main(){
  if(shaft.w==0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 center=shaft.xyz;
  vec3 eye=cameraPosition-center;
  float reach=length(eye);
  vec3 view=eye/max(1.,reach);
  float along=position.y*.5+.5;
  vec3 span=cross(direction,view);
  vec3 right=span/max(.001,length(span));
  float seed=fract(dot(center.xz,vec2(.07213,.09371)));
  vec3 point;
  if(shaft.w<0.){
   point=center+(vec4(position.xy*21.,0.,0.)*viewMatrix).xyz;
   glow=-shaft.w*smoothstep(15.,85.,reach);
  }else{
   // The column starts above the crest and fans out toward the valley.
   point=center+direction*(930.-along*(1350.+320.*seed));
   point+=right*position.x*(24.+48.*seed+32.*along);
   point.y+=32.;
   vec3 at=(sunView*vec4(center+vec3(0.,38.,0.),1.)).xyz;
   float lit=textureLod(sunDepth,at,0.);
   if(lit<=0.||reach<=130.){gl_Position=vec4(2.,2.,2.,1.);return;}
   float facing=max(0.,dot(-view,direction));
   glow=lit*amount*shaft.w*(.13+.87*facing*facing)
       *smoothstep(130.,750.,reach)*smoothstep(.02,.25,length(span));
  }
  uvAir=vec2(position.x,along);
  gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
 }`;
const fragmentShader = `
 varying vec2 uvAir;
 varying float glow;
 uniform vec3 tint;
 uniform float lamp;
 void main(){
  float x=uvAir.x,t=uvAir.y;
  float beam=(1.-x*x)*smoothstep(0.,.55,t)*(1.-smoothstep(.65,1.,t));
  float mist=max(0.,1.-x*x*.55-140.*(t-.6)*(t-.6));
  float halo=max(0.,1.-x*x-4.*(t-.5)*(t-.5));
  vec3 light=mix(tint*(beam*beam+.23*mist*mist),vec3(.11,.046,.009)*halo*halo*halo,lamp);
  gl_FragColor=vec4(light*glow,1.);
 }`;

/** No light of its own at midday or with Weather off. No frame clock. */
export function volumetrics(scene, pack, sun) {
  const direction = { value: new T.Vector3() },
    amount = { value: 0 },
    tint = { value: new T.Vector3() };
  function make(points, lamp) {
    if (!points.length) return;
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute(
      "shaft",
      new T.InstancedBufferAttribute(new Float32Array(points.flat()), 4),
    );
    geometry.instanceCount = points.length;
    const material = new T.ShaderMaterial({
      uniforms: {
        direction,
        amount,
        tint,
        lamp: { value: +lamp },
        sunView: { value: sun.shadow.matrix },
        sunDepth: { value: sun.shadow.map.depthTexture },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    scene.add(mesh);
    return mesh;
  }
  const air = make(crests(pack), false);
  const trails = [],
    points = [];
  for (const trail of pack.trails) {
    if (!trail.lit || trail.area) continue;
    let last;
    for (const [x, z] of trail.path) {
      if (last && Math.hypot(x - last[0], z - last[1]) < 65) continue;
      last = [x, z];
      points.push([x, pack.height(x, z) + 9, z, -1]);
      trails.push(trail);
    }
  }
  const lamps = make(points, true);
  return ({ sky, previous, layers }) => {
    amount.value = scattering(sky);
    direction.value.copy(sun.position).normalize();
    const night = sky.light === 3;
    tint.value.fromArray(night ? [0.018, 0.036, 0.083] : [0.076, 0.043, 0.024]);
    if (air) air.visible = amount.value > 0;
    if (lamps) {
      lamps.visible = night && !sky.diffuse && layers.trails;
      if (lamps.visible) {
        const attr = lamps.geometry.attributes.shaft;
        for (let i = 0; i < trails.length; i++)
          attr.setW(i, pack.ops.running(trails[i], previous) ? -1 : 0);
        attr.needsUpdate = true;
      }
    }
  };
}
