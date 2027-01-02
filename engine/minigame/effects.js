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
function carving(root, ground, lighting) {
  const size = 640,
    g = new T.BufferGeometry(),
    positions = dynamic(g, "position", size * 8),
    uv = new Uint8Array(size * 16),
    indices = new Uint16Array(size * 12);
  for (let i = 0; i < size * 2; i++) {
    const p = i * 4;
    indices.set([p, p + 1, p + 2, p + 2, p + 1, p + 3], i * 6);
    uv.set([0, 0, 255, 0, 0, 0, 255, 0], i * 8);
  }
  g.setIndex(new T.BufferAttribute(indices, 1));
  const profile = new T.BufferAttribute(uv, 2, true).setUsage(
    T.DynamicDrawUsage,
  );
  g.setAttribute("uv", profile);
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
      name: "Tracks",
      uniforms: lighting,
      vertexShader: `varying vec2 cut; varying vec3 eye;
      void main(){
        cut=uv; eye=cameraPosition-position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `uniform vec3 sun, tint; varying vec2 cut; varying vec3 eye;
      void main(){
        float x=abs(2.*cut.x-1.);
        float w=min(.22,fwidth(x)*.45);
        float lip=smoothstep(.50-w,.72+w,x);
        float fade=1.-smoothstep(.80-w,1.,x);
        vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
        vec3 edge=normalize(dFdx(eye)*dFdx(cut.x)+dFdy(eye)*dFdy(cut.x));
        vec3 facet=normalize(n+edge*(.42*sign(cut.x-.5)));
        float sheen=pow(max(0.,dot(facet,normalize(normalize(eye)+sun))),26.);
        vec3 rim=tint*(1.16+.23*dot(sun,facet)+2.8*cut.y*sheen);
        vec3 trough=vec3(.06,.127,.255)+.12*cut.y;
        gl_FragColor=vec4(mix(trough,rim,lip),fade*(.50-.13*cut.y));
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
  const dirty = { start: 0, count: 24 },
    finish = { start: 0, count: 16 };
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
      // Preserve firmness on each cut, including after crossing a snow line.
      const gloss =
        s.snow === "Icy"
          ? 255
          : s.snow.endsWith("Corduroy")
            ? 170
            : s.snow === "Powder"
              ? 0
              : 55;
      for (let j = 0; j < 4; j++) {
        const offset = board
          ? j === 0
            ? -0.16
            : 0.16
          : (j < 2 ? -0.174 : 0.174) + ((j % 2) - 0.5) * 0.126;
        const i = cursor * 8 + (j >> 1) * 4 + (j % 2);
        uv[i * 2 + 1] = uv[i * 2 + 5] = gloss;
        end(i, x, z, a, offset);
        end(i + 2, s.x, s.z, s.heading, offset);
      }
      finish.start = cursor * 16;
      profile.updateRanges.push(finish);
      profile.needsUpdate = true;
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
function plume(root, lighting) {
  const n = 640,
    g = new T.BufferGeometry(),
    origin = dynamic(g, "position", n),
    velocity = dynamic(g, "velocity", n),
    birth = dynamic(g, "birth", n, 2),
    clock = { value: 0 };
  const points = new T.Points(
    g,
    new T.ShaderMaterial({
      name: "Roost",
      uniforms: { clock, ...lighting },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec3 velocity; attribute vec2 birth;
      uniform float clock; uniform vec3 sun;
      varying vec2 rim; varying vec3 mist;
      void main(){
        float t=clock-birth.x, life=t/(.44+birth.y);
        float puff=smoothstep(.032,.1,birth.y);
        vec3 p=position+velocity*(t/(1.+puff*t));p.y-=t*t*(7.6-3.4*puff);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(mix(6.+birth.y*95.,36.+birth.y*460.,puff)*(.62+life)/max(1.,-mv.z),1.,150.);
        vec3 key=mat3(viewMatrix)*sun;
        rim=key.xy;
        mist=vec3((1.-smoothstep(.06,1.,life))*mix(.96,.34,puff),puff,max(0.,dot(key,normalize(mv.xyz))));
      }`,
      fragmentShader: `uniform vec3 tint; varying vec2 rim; varying vec3 mist;
      void main(){
        vec2 p=gl_PointCoord*vec2(2.,-2.)+vec2(-1.,1.);
        float d=dot(p,p), r=max(0.,1.-d);
        float edge=max(0.,dot(rim,p)+mist.z*d);
        float alpha=mix(smoothstep(.0,.58,r),r*r*r,mist.y);
        vec3 lit=mix(vec3(.47,.62,.84),tint,.48+edge*.52);
        gl_FragColor=vec4(lit*(1.+edge*edge*1.75+.55*(1.-mist.y)),alpha*mist.x);
      }`,
    }),
  );
  points.frustumCulled = false;
  root.add(points);
  let next = 0,
    count = 0,
    before = 0,
    tumble = 0,
    fraction = 0;
  function clear() {
    next = count = before = tumble = fraction = 0;
    g.setDrawRange(0, 0);
  }
  clear();
  function spray(s, dt) {
    clock.value += dt;

    const powder = s.snow === "Powder",
      firm = s.snow === "Icy" || s.snow.endsWith("Corduroy"),
      burst = s.crash > tumble || s.impact > before,
      rate =
        dt *
        s.speed *
        (powder ? 21 : firm ? 8 : 10) *
        (1 + Math.abs(s.lean) * 3);
    if (!s.air && !s.crash) fraction += Math.min(80, rate);
    const amount = burst ? 135 : Math.floor(fraction);
    fraction = burst ? 0 : fraction - amount;
    before = s.impact;
    tumble = s.crash;
    if (!amount) return;
    const random = Math.random,
      dx = -Math.sin(s.heading),
      dz = Math.cos(s.heading);
    for (let i = 0; i < amount; i++) {
      const side =
          (random() - 0.5) * (burst ? 10 : 3) + s.lean * (powder ? 5.6 : 3.4),
        back = burst ? (random() - 0.5) * 8 : random() * (firm ? 3.8 : 2);
      const vx = dz * side - dx * back,
        vz = -dx * side - dz * back;
      // Emit from the uphill tail, along the tangent of the running surface.
      origin.setXYZ(
        next,
        s.x - dx * 0.48,
        (s.y - 0.48 * (s.gx * dx + s.gz * dz)) * EXAGGERATION + 0.12,
        s.z - dz * 0.48,
      );
      velocity.setXYZ(
        next,
        vx,
        0.55 +
          random() * (burst ? 6 : powder ? 4.5 : 2.7) +
          EXAGGERATION * (vx * s.gx + vz * s.gz),
        vz,
      );
      birth.setXY(
        next,
        clock.value,
        random() ** 2 * (powder ? 0.68 : firm ? 0.034 : 0.205),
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
      name: lamp ? "Pool" : "Shadow",
      blending: lamp ? T.AdditiveBlending : T.NormalBlending,
      vertexShader: `varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;void main(){float d=dot(p,p);
      gl_FragColor=${lamp ? "vec4(2.,1.68,1.23,.69*exp(-4.*d)*(1.-smoothstep(.6,1.,d)))" : "vec4(.013,.02,.081,.4*(1.-smoothstep(.1,1.,d))+.43*(1.-smoothstep(.06,.21,dot(p+vec2(0.,.31),p+vec2(0.,.31)))))"};}`,
    }),
  );
  mesh.frustumCulled = false;
  root.add(mesh);
  mesh.geometry.deleteAttribute("normal");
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
        side = u * (0.52 + tall * 0.09),
        along = 0.38 + v * 1.21 + tall * 0.5,
        x = s.x + along * dx + side * dz,
        z = s.z + along * dz - side * dx;
      position.setXYZ(i, x, ground(x, z) + 0.032, z);
    }
    position.needsUpdate = true;
  };
}

export function effects(root, ground, light) {
  const lighting = {
      sun: { value: new T.Vector3() },
      tint: { value: new T.Color() },
    },
    trail = carving(root, ground, lighting),
    flakes = plume(root, lighting),
    shadow = footprint(root, ground, false),
    pool = footprint(root, ground, true),
    beam = new T.Mesh(
      new T.ConeGeometry(3.65, 18, 20, 10, true),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        name: "Beam",
        vertexShader: `varying float fog;void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float ray=abs(dot(normalize(normalMatrix*normal),normalize(-mv.xyz)));
        fog=ray*uv.y*(1.-smoothstep(.89,1.,uv.y));
        gl_Position=projectionMatrix*mv;}`,
        fragmentShader: `varying float fog;void main(){gl_FragColor=vec4(1.,.88,.68,fog*.39);}`,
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
    frame(s, dt, night, first, golden = false) {
      const direction = lighting.sun.value;
      if (night) direction.set(Math.sin(s.heading), 0.58, -Math.cos(s.heading));
      else direction.copy(light.position);
      direction.normalize();
      lighting.tint.value.setHex(
        night ? 0xffbf77 : golden ? 0xffcf90 : 0xf8feff,
      );
      trail.stamp(s);
      flakes.spray(s, dt);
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
