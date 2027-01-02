import * as T from "three";
import { EXAGGERATION } from "../pack.js";

function dynamic(g, key, length, size = 3) {
  const a = new T.BufferAttribute(
    new Float32Array(length * size),
    size,
  ).setUsage(T.DynamicDrawUsage);
  g.setAttribute(key, a);
  return a;
}

// Two parallel ribbons in one draw. Independent segments allow a gap
// at takeoff, on changing equipment, and when the write cursor wraps.
function carving(root, ground) {
  const size = 4096,
    g = new T.BufferGeometry(),
    positions = dynamic(g, "position", size * 8),
    uv = new Float32Array(size * 16),
    indices = new Uint16Array(size * 12);
  for (let i = 0; i < size * 2; i++) {
    const p = i * 4;
    indices.set([p, p + 1, p + 2, p + 2, p + 1, p + 3], i * 6);
    uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
  }
  g.setIndex(new T.BufferAttribute(indices, 1));
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      vertexShader: `varying float across;
      void main(){across=uv.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying float across;
      void main(){
        float bevel=smoothstep(.69,.85,across);
        gl_FragColor=vec4(mix(vec3(.075,.145,.25),vec3(1.),bevel),.48*smoothstep(0.,.1,min(across,1.-across)));
      }`,
    }),
  );
  mesh.frustumCulled = false;
  root.add(mesh);
  let cursor = 0,
    count = 0,
    x,
    z,
    a,
    board;
  const dirty = { start: 0, count: 24 };
  function clear() {
    cursor = count = 0;
    x = undefined;
    g.setDrawRange(0, 0);
  }
  clear();
  function end(i, u, v, heading, offset) {
    const tx = u + Math.cos(heading) * offset,
      tz = v + Math.sin(heading) * offset;
    positions.setXYZ(i, tx, ground(tx, tz) + 0.024, tz);
  }
  function stamp(s) {
    if (s.air || s.crash) {
      x = undefined;
      return;
    }
    if (x !== undefined && board === s.board) {
      if ((s.x - x) ** 2 + (s.z - z) ** 2 < 0.105) return;
      for (let j = 0; j < 4; j++) {
        const offset = board
          ? j === 0
            ? -0.16
            : 0.16
          : (j < 2 ? -0.174 : 0.174) + ((j % 2) - 0.5) * 0.126;
        const i = cursor * 8 + (j >> 1) * 4 + (j % 2);
        end(i, x, z, a, offset);
        end(i + 2, s.x, s.z, s.heading, offset);
      }
      dirty.start = cursor * 24;
      positions.updateRanges.push(dirty);
      positions.needsUpdate = true;
      cursor = (cursor + 1) % size;
      count = Math.min(size, count + 1);
      g.setDrawRange(0, count * 12);
    }
    x = s.x;
    z = s.z;
    a = s.heading;
    board = s.board;
  }
  return { clear, stamp };
}

// Birth time and initial velocity are uploaded once. The vertex shader moves
// the flakes ballistically and expands the mist as it slows.
function plume(root) {
  const n = 640,
    g = new T.BufferGeometry(),
    origin = dynamic(g, "position", n),
    velocity = dynamic(g, "velocity", n),
    birth = dynamic(g, "birth", n, 2),
    clock = { value: 0 },
    tint = { value: new T.Color() };
  const points = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: { clock, tint },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec3 velocity; attribute vec2 birth; uniform float clock; varying float alpha;
      void main(){
        float t=clock-birth.x,life=t/(.42+birth.y);
        vec3 p=position+velocity*t;p.y-=7.6*t*t;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((6.+birth.y*260.)*(.5+life)/max(1.,-mv.z),1.,120.);
        alpha=(1.-smoothstep(.05,1.,life))*.64;
      }`,
      fragmentShader: `uniform vec3 tint; varying float alpha;
      void main(){vec2 p=gl_PointCoord*2.-1.;float r=clamp(1.-dot(p,p),0.,1.);
      gl_FragColor=vec4(tint,alpha*r*r);}`,
    }),
  );
  points.frustumCulled = false;
  root.add(points);
  let next = 0,
    count = 0,
    before = 0,
    tumble = 0;
  function clear() {
    next = count = 0;
    g.setDrawRange(0, 0);
  }
  clear();
  function spray(s, dt, night) {
    clock.value += dt;
    tint.value.setHex(night ? 0xaccfff : 0xf8feff);
    const powder = s.snow === "Powder",
      burst = s.crash > tumble || s.impact > before,
      amount = burst
        ? 135
        : s.air || s.crash
          ? 0
          : Math.floor(
              Math.min(
                80,
                dt * s.speed * (powder ? 17 : 3) * (1 + Math.abs(s.lean) * 3),
              ),
            );
    before = s.impact;
    tumble = s.crash;
    if (!amount) return;
    const random = Math.random,
      dx = -Math.sin(s.heading),
      dz = Math.cos(s.heading);
    for (let i = 0; i < amount; i++) {
      const side =
          (random() - 0.5) * (burst ? 10 : 3) + s.lean * (powder ? 5 : 3),
        back = burst ? (random() - 0.5) * 8 : random() * 2;
      origin.setXYZ(
        next,
        s.x - dx * 0.48,
        s.y * EXAGGERATION + 0.12,
        s.z - dz * 0.48,
      );
      velocity.setXYZ(
        next,
        dz * side - dx * back,
        random() * (burst ? 6 : powder ? 4 : 2.4),
        -dx * side - dz * back,
      );
      birth.setXY(
        next,
        clock.value,
        random() ** 2 *
          (burst || powder ? 0.52 : s.snow === "Icy" ? 0.055 : 0.18),
      );
      next = (next + 1) % n;
    }
    count = Math.min(n, count + amount);
    g.setDrawRange(0, count);
    origin.needsUpdate = velocity.needsUpdate = birth.needsUpdate = true;
  }
  return { clear, spray };
}

function footprint(root, ground, lamp) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2, lamp ? 26 : 4, lamp ? 26 : 6),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: lamp ? T.AdditiveBlending : T.NormalBlending,
      vertexShader: `varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;void main(){float d=dot(p,p);
      gl_FragColor=${lamp ? "vec4(1.65,1.84,2.,.69*exp(-4.*d)*(1.-smoothstep(.6,1.,d)))" : "vec4(.013,.02,.081,.61*(1.-smoothstep(.05,1.,d)))"};}`,
    }),
  );
  mesh.frustumCulled = false;
  root.add(mesh);
  const { position, uv } = mesh.geometry.attributes;
  position.setUsage(T.DynamicDrawUsage);
  if (lamp) uv.setUsage(T.DynamicDrawUsage);
  return (s, dx, dz, night) => {
    mesh.visible = lamp === night;
    if (!mesh.visible) return;
    if (lamp) {
      // Keep the same one-metre triangles as the survey. Turn the light
      // coordinates instead of rotating triangles through the snow.
      const left = Math.round(s.x + 12 * dx) - 13,
        top = Math.round(s.z + 12 * dz) - 13;
      for (let i = 0; i < position.count; i++) {
        const x = left + (i % 27),
          z = top + Math.floor(i / 27),
          a = x - s.x,
          b = z - s.z;
        position.setXYZ(i, x, ground(x, z) + 0.04, z);
        uv.setXY(i, 0.5 + (a * dz - b * dx) / 12, (a * dx + b * dz) / 24);
      }
      uv.needsUpdate = position.needsUpdate = true;
      return;
    }
    const tall = s.y * EXAGGERATION - ground(s.x, s.z);
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i) * 2 - 1,
        v = uv.getY(i) * 2 - 1,
        side = u * 0.52,
        along = 0.46 + v * 1.21 + tall * 0.5,
        x = s.x + along * dx + side * dz,
        z = s.z + along * dz - side * dx;
      position.setXYZ(i, x, ground(x, z) + 0.032, z);
    }
    position.needsUpdate = true;
  };
}

export function effects(root, ground, light) {
  const trail = carving(root, ground),
    flakes = plume(root),
    shadow = footprint(root, ground, false),
    pool = footprint(root, ground, true),
    beam = new T.Mesh(
      new T.ConeGeometry(3.65, 18, 28, 16, true),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        vertexShader: `varying float fog;void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float ray=abs(dot(normalize(normalMatrix*normal),normalize(-mv.xyz)));
        fog=ray*uv.y*(1.-smoothstep(.89,1.,uv.y));
        gl_Position=projectionMatrix*mv;}`,
        fragmentShader: `varying float fog;void main(){gl_FragColor=vec4(.75,.87,1.,fog*.44);}`,
      }),
    );
  root.add(beam);
  const axis = new T.Vector3(0, 1, 0),
    dir = new T.Vector3();
  return {
    clear() {
      trail.clear();
      flakes.clear();
    },
    frame(s, dt, night, first) {
      trail.stamp(s);
      flakes.spray(s, dt, night);
      const dx = -Math.sin(s.heading),
        dz = Math.cos(s.heading),
        sun = light.position,
        span = Math.hypot(sun.x, sun.z) || 1;
      shadow(s, -sun.x / span, -sun.z / span, night);
      pool(s, dx, dz, night);
      beam.visible = night;
      if (!night) return;
      const y = s.y * EXAGGERATION + (first ? 1.46 : 1.57);
      dir
        .set(-dx * 15, y - ground(s.x + dx * 15, s.z + dz * 15), -dz * 15)
        .normalize();
      beam.position.set(s.x, y, s.z).addScaledVector(dir, -9);
      beam.quaternion.setFromUnitVectors(axis, dir);
    },
  };
}

// Filtered air rush. One looping noise source and an envelope shared by every pass.
export function wind() {
  if (!window.AudioContext) return;
  let audio;
  try {
    audio = new AudioContext();
  } catch {
    return;
  }
  const source = audio.createBufferSource(),
    band = audio.createBiquadFilter(),
    gain = audio.createGain();
  const buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate),
    data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  source.buffer = buffer;
  source.loop = true;
  band.type = "bandpass";
  band.Q.value = 0.72;
  gain.gain.value = 0;
  source.connect(band).connect(gain).connect(audio.destination);
  source.start();
  let last = 0;
  return {
    pass(t) {
      if (t > last) {
        const now = audio.currentTime;
        band.frequency.setValueAtTime(1600, now);
        band.frequency.exponentialRampToValueAtTime(260, now + 0.35);
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.26, now + 0.054);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        gain.gain.setValueAtTime(0, now + 0.36);
      }
      last = t;
    },
    dispose() {
      source.stop();
      audio.close();
    },
  };
}
