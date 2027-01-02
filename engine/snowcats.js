// Machines that groom the snow, their lights and their shade.
//
// They move over the finished picture of the ground, too late for its bloom. So
// each lamp brings its own halo, which never gets smaller than a few pixels: from
// afar a machine is one pixel wide. The light and the shade on the snow are a box
// that the GPU fills in where that picture lies inside it, like a mark of
// snowmarks.js, so they take the shape of any ground and of the trees beside it.
import * as T from "three";
import { BEACON, machine } from "./astra/snowcat.js";
import { swap } from "./shader.js";

/** How much larger than in life a machine is. */
const SCALE = 1.9;
/** The most machines, those that any mountain gets, and runs for another, in meters. */
const MOST = 12,
  FEW = 4,
  EACH = 4000;
/** A run does not get better for a machine beyond this length, in meters. */
const LONG = 1200;
/** A machine needs at least this much of a run, in meters. */
export const SHORTEST = 40;
/** Farther than this only the lights of a machine show, in meters. */
const SMALL = 3200;
/** How long a beacon is lit. Three groups of machines take turns. */
const FLASH = 560,
  GROUPS = 3;
/** How long the reflector in a beacon takes to turn around, in ms. */
const TURN = 1100;
/** Where the lamps are on a machine, as [ahead, up, aside]. */
const LAMPS = [
  [2.5, 1.95, -1],
  [2.5, 1.95, 1],
];

/** How lamps and the eye see a place, for shaders that read the finished ground. */
const placeGLSL = `
// How deep the picture of the ground is, which has woods and buildings.
uniform highp sampler2D ground;
// The share of its texture that holds the picture.
uniform vec4 portion;
// The size of the canvas, and how many of its pixels make a CSS pixel.
uniform vec3 frame;
uniform float night,fogDensity;
float clearAir(float far){float thick=fogDensity*far;return exp(-thick*thick);}
`;
const snowVertex = `
flat varying vec3 vAhead,vUp,vAside,vFrom;
void main(){
 mat3 turn=mat3(viewMatrix)*mat3(instanceMatrix)/${SCALE};
 vAhead=turn[0];vUp=turn[1];vAside=turn[2];
 vFrom=(viewMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;
 gl_Position=projectionMatrix*vec4(vFrom+turn*(position*vec3(42.,20.,21.)+vec3(16.,0.,0.)),1.);
}`;
const snowFragment = `
${placeGLSL}
uniform mat4 projectionMatrix;
flat varying vec3 vAhead,vUp,vAside,vFrom;
void main(){
 float z=texelFetch(ground,ivec2(gl_FragCoord.xy*portion.xy),0).r;
 if(z>=1.)discard;
 float far=projectionMatrix[3][2]/(z*2.-1.+projectionMatrix[2][2]);
 vec3 place=vec3((gl_FragCoord.xy/frame.xy*2.-1.+vec2(projectionMatrix[2][0],projectionMatrix[2][1]))*far/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-far);
 vec3 off=place-vFrom;
 // Meters ahead of the machine, above its tracks and to its side.
 float ahead=dot(off,vAhead),up=abs(dot(off,vUp)),aside=abs(dot(off,vAside));
 // Two beams begin in front of the blade and spread.
 float beam=(aside-1.5-.1*ahead)/(3.4+.17*max(ahead,0.)),range=clamp(1.-ahead/56.,0.,1.);
 float front=1.25*smoothstep(7.,13.,ahead)*range*sqrt(range)*exp(-beam*beam);
 // Snow that faces the lamps is brighter. Depth is too coarse to tell far away, and
 // while the picture of the ground has fewer pixels than the canvas.
 vec3 facing=cross(dFdx(place),dFdy(place)),toLamp=vFrom+5.*vAhead+6.5*vUp-place;
 float steep=clamp(.45+1.3*dot(facing,toLamp)/max(length(facing)*length(toLamp),1e-6),.25,1.2);
 front*=mix(steep,.85,max(smoothstep(250.,700.,far),step(portion.x,.999)));
 float back=smoothstep(8.,10.5,-ahead)*(1.-smoothstep(11.,25.,-ahead))*exp(-aside*aside/42.);
 float around=1.-smoothstep(3.,15.,length(vec2(ahead,aside)));
 float light=min(front+.5*back+.16*around,1.)*(1.-smoothstep(4.,10.5,up-.24*max(ahead,0.)))*night*clearAir(far);
 float shade=(1.-smoothstep(-.5,1.9,max(abs(ahead)-5.4,aside-4.5)))*(1.-smoothstep(2.,5.,up));
 if(light+shade<.004)discard;
 vec3 tint=mix(vec3(1.,.6,.22),vec3(1.,.85,.54),light);
 // Warm light hides the blue of the snow, but never makes moonlit snow darker.
 gl_FragColor=vec4(tint*light*.92,(1.-.85*pow(light,1.2))*(1.-.55*shade));
}`;
const haloVertex = `
${placeGLSL}
uniform float beat;
// Where a lamp is on the machine, a corner of its halo, and whether it is the beacon.
attribute vec2 corner;
attribute float beacon,turn;
flat varying vec4 vInk;
flat varying vec3 vShape;
varying vec2 vSpot;
// How much around a place on the screen is in front of the ground, from 0 to 1.
float open(vec4 at){
 float away=at.w-min(4.+.0015*at.w,.5*at.w),free=0.;
 float deep=(projectionMatrix[3][2]/away-projectionMatrix[2][2])*.5+.5;
 vec2 middle=(at.xy/at.w*.5+.5)*frame.xy;
 for(int i=0;i<9;i++){
  vec2 spot=middle+vec2(i%3-1,i/3-1)*1.5*frame.z;
  free+=step(deep,texelFetch(ground,ivec2(clamp(spot,vec2(0.),frame.xy-1.)*portion.xy),0).r);
 }
 return free/9.;
}
void main(){
 vec4 here=viewMatrix*instanceMatrix*vec4(position,1.),at=projectionMatrix*here;
 // Outside of every picture.
 gl_Position=vec4(2.,2.,2.,1.);
 if(at.w<4.)return;
 float seen=open(at)*night*clearAir(at.w);
 if(seen<=0.)return;
 // Pixels that the halo takes by its size in meters, and the least that shows.
 float whole=mix(8.,10.,beacon)*projectionMatrix[1][1]*.5*frame.y/at.w;
 float least=mix(12.,15.,beacon)*frame.z*(1.-.3*smoothstep(4000.,11000.,at.w));
 float size=max(whole,least),small=1.-smoothstep(.9,1.6,whole/least);
 if(beacon>.5)vInk=vec4(1.,.47,.05,mix(mix(.3,.6,small),1.,step(abs(turn-beat),.5)));
 else{
  // Lamps shine ahead. From behind, those of the tiller show. From afar, both
  // light up the snow around the machine.
  float front=dot(normalize(mat3(viewMatrix)*instanceMatrix[0].xyz),normalize(-here.xyz));
  vInk=vec4(1.,.7,.34,mix(mix(.3,.6,small),1.,smoothstep(-.3,.6,front)));
 }
 vInk.a*=seen;
 // How tight the white middle is, how strong the halo, and how much it covers.
 vShape=mix(vec3(220.,.4,.3),vec3(16.,.95,.92),small);
 vSpot=corner;
 // Lifts cover it, but the snow and the machine itself do not cut it off. So it is
 // as deep as a plane through the lamp that lies like the snow, but a bit nearer.
 // From afar it is before the trees around, which would only fray its rim.
 vec2 across=size/vec2(projectionMatrix[0][0],projectionMatrix[1][1])/(.5*frame.xy);
 vec3 up=mat3(viewMatrix)*instanceMatrix[1].xyz,ray=vec3(here.xy/at.w+corner*across,-1.);
 float reach=across.y*at.w*3.,slant=dot(ray,up);
 float plane=abs(slant)>1e-4?dot(here.xyz,up)/slant:at.w;
 float away=max(clamp(plane,at.w-reach,at.w+reach)-6.-.0015*at.w-45.*small,4.);
 gl_Position=vec4(at.xy/at.w+corner*size/(.5*frame.xy),projectionMatrix[3][2]/away-projectionMatrix[2][2],1.);
}`;
const haloFragment = `
flat varying vec4 vInk;
flat varying vec3 vShape;
varying vec2 vSpot;
void main(){
 float r=dot(vSpot,vSpot);
 if(r>=1.)discard;
 float soft=1.-sqrt(r),core=exp(-r*vShape.x);
 float light=min(vShape.y*soft*(.4+1.6*soft)+core,1.)*vInk.a;
 // Moonlit snow is almost white, so light that only adds to it would not show.
 gl_FragColor=vec4(mix(vInk.rgb,vec3(1.,.95,.84),.8*core)*light,light*vShape.z);
}`;

/** One halo for each lamp, as four corners around the same place. */
function halos() {
  const lamps = [...LAMPS, BEACON],
    corners = [-1, -1, 1, -1, 1, 1, -1, 1],
    g = new T.BufferGeometry();
  const put = (name, size, list) =>
    g.setAttribute(name, new T.Float32BufferAttribute(list, size));
  put(
    "position",
    3,
    lamps.flatMap((at) => [at, at, at, at].flat()),
  );
  put(
    "corner",
    2,
    lamps.flatMap(() => corners),
  );
  put(
    "beacon",
    1,
    lamps.flatMap((at) => Array(4).fill(+(at === BEACON))),
  );
  g.setIndex(lamps.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => 4 * i + k)));
  return g;
}

/** A line to sample by distance, and not by the number of a vertex. */
function route({ path }) {
  const points = path.map(([x, z]) => new T.Vector3(x, 0, z));
  const line = new T.CurvePath();
  for (let i = 1; i < points.length; i++)
    if (!points[i - 1].equals(points[i])) {
      const segment = new T.LineCurve3(points[i - 1], points[i]);
      segment.arcLengthDivisions = 1;
      line.add(segment);
    }
  return line;
}
/**
 * Pick runs for machines. Long drops come first, because roads that cross the
 * mountain are longer still, but lie hidden among trees. Each next machine then
 * prefers a run away from the others, so that every part of a mountain has some.
 */
function choose(runs, height) {
  let left = runs
    .map(route)
    .filter((line) => line.curves.length && line.getLength() > SHORTEST)
    .map((line) => {
      const { x, z } = line.getPoint(0.5),
        { v1 } = line.curves[0],
        { v2 } = line.curves.at(-1),
        length = line.getLength(),
        grade = Math.abs(height(v1.x, v1.z) - height(v2.x, v2.z)) / length,
        worth = Math.min(length, LONG) * (0.02 + Math.min(grade, 0.6)) ** 2;
      return { line, x, z, length, worth, apart: 1 };
    });
  const wide = (key) => {
    const all = left.map((o) => o[key]);
    return Math.max(...all) - Math.min(...all);
  };
  const meters = left.reduce((sum, { length }) => sum + length, 0),
    count = Math.min(MOST, FEW + Math.floor(meters / EACH), left.length),
    room = Math.hypot(wide("x"), wide("z")) / Math.sqrt(count) || 1,
    chosen = [];
  while (chosen.length < count) {
    const next = left.reduce((a, b) =>
      b.worth * b.apart > a.worth * a.apart ? b : a,
    );
    chosen.push(next.line);
    left = left.filter((o) => o !== next);
    for (const o of left)
      o.apart = Math.min(
        o.apart,
        Math.hypot(o.x - next.x, o.z - next.z) / room,
      );
  }
  return chosen;
}

/** `height` gives the height of the ground at x, z. */
export function snowcats(scene, height) {
  const group = new T.Group(),
    uniforms = {
      ground: { value: null },
      portion: { value: new T.Vector4(1, 1, 1, 1) },
      frame: { value: new T.Vector3(1, 1, 1) },
      night: { value: 1 },
      beat: { value: 0 },
      reflector: { value: new T.Vector2(1, 0) },
      fogColor: { value: new T.Color() },
      fogDensity: { value: 0 },
    };
  group.name = "Snowcats";
  scene.add(group);
  const body = new T.MeshLambertMaterial({ vertexColors: true });
  body.onBeforeCompile = (s) => {
    s.uniforms.beat = uniforms.beat;
    s.uniforms.reflector = uniforms.reflector;
    s.vertexShader =
      "attribute float turn;\nuniform float beat;\nuniform vec2 reflector;\nflat varying float flash;\nvarying float sweep;\n" +
      swap(
        s.vertexShader,
        "#include <begin_vertex>",
        "#include <begin_vertex>\nflash=step(abs(turn-beat),.5);\nsweep=dot(position.xz,reflector);",
      );
    s.fragmentShader =
      "flat varying float flash;\nvarying float sweep;\n" +
      swap(
        s.fragmentShader,
        "#include <opaque_fragment>",
        `
 if(vColor.r>.97 && vColor.g>.8) outgoingLight=vec3(9.,6.4,3.4);
 if(vColor.r>.97 && vColor.g<.05 && vColor.b<.1) outgoingLight=vec3(1.8,.04,.02);
 if(vColor.r>.97 && vColor.g<.05 && vColor.b>.97) outgoingLight=mix(vec3(.5,.09,.002),vec3(9.,2.6,.06),flash)*(.55+smoothstep(.05,.18,sweep));
 #include <opaque_fragment>
 `,
      );
  };
  const paint = (options) => {
    const material = new T.ShaderMaterial({
      fog: true,
      toneMapped: false,
      depthWrite: false,
      ...options,
    });
    material.uniforms = uniforms;
    return material;
  };
  const machines = new T.InstancedMesh(machine(), body, MOST),
    snow = new T.InstancedMesh(
      new T.BoxGeometry(2, 2, 2),
      // Light adds to the snow, and shade takes from it. three.js draws whatever
      // is not transparent first, so machines and lifts then cover both.
      paint({
        vertexShader: snowVertex,
        fragmentShader: snowFragment,
        side: T.BackSide,
        depthTest: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.SrcAlphaFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
      }),
      MOST,
    ),
    lights = new T.InstancedMesh(
      halos(),
      paint({
        vertexShader: haloVertex,
        fragmentShader: haloFragment,
        transparent: true,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
      }),
      MOST,
    ),
    meshes = [machines, snow, lights],
    { instanceMatrix } = machines,
    turns = new T.InstancedBufferAttribute(new Float32Array(MOST), 1);
  snow.renderOrder = -1;
  // After the glass of cabins, which leaves no depth.
  lights.renderOrder = 1;
  machines.name = "Snowcat bodies";
  for (const mesh of meshes) {
    // All of them stand in the same places. `tick` leaves out what is not in view.
    mesh.instanceMatrix = instanceMatrix;
    mesh.frustumCulled = false;
  }
  for (const mesh of [machines, lights])
    mesh.geometry.setAttribute("turn", turns);
  group.add(...meshes);
  const pose = new T.Object3D(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    bounds = new T.Sphere(new T.Vector3(), 60);
  pose.scale.setScalar(SCALE);
  function sample(line, d, p) {
    line.getPoint(d / line.getLength(), p);
    p.y = height(p.x, p.z);
  }
  let routes,
    fleet = [],
    last;
  /** Find where a machine is at a time, and whether it goes back. */
  function drive(one, i, t) {
    const span = one.line.getLength() - 22,
      phase = (t * 0.003 + span * (0.35 + i * 0.52)) % (2 * span);
    one.back = phase > span;
    one.d = 11 + Math.min(phase, 2 * span - phase);
    sample(one.line, one.d, one.at);
  }
  function stand({ line, d, at, back }) {
    sample(line, d - 6, a);
    sample(line, d + 6, b);
    b.sub(a);
    if (back) b.negate();
    const yaw = -Math.atan2(b.z, b.x),
      pitch = Math.atan2(b.y, Math.hypot(b.x, b.z));
    // The track centres are just over six metres apart at map scale.
    const dx = 3 * Math.sin(yaw),
      dz = 3 * Math.cos(yaw);
    const cross =
      (height(at.x + dx, at.z + dz) - height(at.x - dx, at.z - dz)) / 6;
    pose.position.copy(at);
    pose.position.y += 0.09;
    pose.rotation.set(-Math.atan(cross * Math.cos(pitch)), yaw, pitch, "YZX");
    pose.updateMatrix();
  }
  return {
    get visible() {
      return group.visible;
    },
    /** Send machines to some of these runs. At `night` their lights matter most. */
    update(runs, night = false) {
      uniforms.night.value = night ? 1 : 0.3;
      if (routes === runs) return;
      routes = runs;
      fleet = choose(runs, height).map((line, i) => ({
        line,
        turn: i % GROUPS,
        at: new T.Vector3(),
        drawn: new T.Vector3(Infinity),
      }));
      group.visible = fleet.length > 0;
      last = undefined;
    },
    /**
     * Move the machines to a time. Returns whether that changes the picture. At
     * rest `focal` says how many pixels a meter takes, one meter from the eye, and
     * steps too small to see wait. `sight` is the part of the map in view.
     */
    tick(t, eye, focal, sight) {
      if (!group.visible || (focal && t === last)) return false;
      fleet.forEach((one, i) => drive(one, i, t));
      const beat = Math.floor(t / FLASH) % GROUPS,
        flashes = beat !== uniforms.beat.value,
        seen = fleet.filter(({ at }) => {
          bounds.center.copy(at);
          return !sight || sight.intersectsSphere(bounds);
        });
      if (
        focal &&
        last !== undefined &&
        !seen.some(
          ({ at, drawn, turn }) =>
            at.distanceTo(drawn) * focal * 4 > at.distanceTo(eye) ||
            (flashes && (turn === beat || turn === uniforms.beat.value)),
        )
      )
        return false;
      last = t;
      uniforms.beat.value = beat;
      const angle = (t * 2 * Math.PI) / TURN;
      uniforms.reflector.value.set(Math.cos(angle), Math.sin(angle));
      for (const one of fleet) one.away = eye ? one.at.distanceTo(eye) : 0;
      // The nearest come first, and only those show more than their lights.
      seen.sort((a, b) => a.away - b.away);
      seen.forEach((one, i) => {
        stand(one);
        one.drawn.copy(one.at);
        pose.matrix.toArray(instanceMatrix.array, 16 * i);
        turns.setX(i, one.turn);
      });
      instanceMatrix.needsUpdate = turns.needsUpdate = true;
      snow.count = lights.count = seen.length;
      machines.count = seen.filter(({ away }) => away < SMALL).length;
      for (const mesh of meshes) mesh.boundingBox = null;
      return true;
    },
    /**
     * Fit the lights to a picture, with `ratio` of its pixels in a CSS pixel. The
     * picture of the ground has its `depth` in a `portion` of a texture.
     */
    look({ width, height }, ratio, { depth, portion }) {
      uniforms.frame.value.set(width, height, ratio);
      uniforms.ground.value = depth;
      uniforms.portion.value = portion.value;
    },
  };
}
