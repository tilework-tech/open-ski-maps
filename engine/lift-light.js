import * as T from "three";
import { dissolve } from "./astra/models.js";
import { swap } from "./shader.js";

// The shade palette comes from the light actually drawn. The selected hour
// still controls passengers when Weather replaces that light with soft daylight.
export function liftLight() {
  const sun = { value: new T.Vector3() },
    sky = { value: new T.Vector3() };
  return {
    sun,
    sky,
    set(position, { color, dark }) {
      const night = color === 0x0c1a48,
        golden = color === 0x6a5aa8;
      // Soft shade starts at .30. Even overcast skies stay above .37.
      const daylight = night || dark <= 0.3 ? 0 : dark / 0.52;
      sun.value.copy(position).normalize();
      sky.value.set(
        daylight,
        night ? 0.32 : golden ? 0.14 : 0,
        night ? 0.18 : 1,
      );
      return night;
    },
  };
}

// Bake contact shade once in the shared model, before it reaches the GPU.
// Distances are in model metres, before the map exaggerates the lift.
const shaded = new WeakSet();
export function crevices(shape, kind) {
  if (!shape || shaded.has(shape)) return shape;
  const tower = kind === "tower",
    station = kind.startsWith("terminal-");
  if (
    !tower &&
    !station &&
    kind !== "Bullwheel" &&
    !kind.startsWith("landing-")
  )
    return shape;
  shaded.add(shape);
  const { position: p, normal: n, color: c } = shape.attributes;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)),
      y = p.getY(i),
      z = Math.abs(p.getZ(i)),
      up = n.getY(i);
    let ao = 1 - 0.16 * Math.max(0, -up);
    if (tower) {
      // Inside the crossarm, under the footplate and between sheave flanges.
      if (z < 2.5 && y < -0.35)
        ao -= 0.3 * Math.max(0, 1 - Math.abs(y + 0.68) * 0.75);
      if (y < -7) ao -= 0.24 * Math.max(0, 1 - Math.abs(y + 7.52) * 3);
      if (z > 2.6 && z < 3.12 && y < 1)
        ao -= 0.25 * (1 - Math.abs(n.getZ(i)) * 0.65);
    } else if (station) {
      // The return train sits under the cowling. Recessed panels are
      // darker than the projecting sill, ribs and lettering.
      if (y < 0.65) ao -= 0.33 * Math.max(0, 1 - Math.abs(y - 0.32) * 0.26);
      if (y > 0.8 && y < 1.87 && z < 5.28 && x < 10.9) ao -= 0.26;
    } else if (kind === "Bullwheel") ao -= 0.28;
    else if (up < 0.5) ao -= 0.13;
    c.setXYZ(i, ao * c.getX(i), ao * c.getY(i), ao * c.getZ(i));
  }
  return shape;
}

export function hardware({ sky }) {
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (s) => {
    dissolve(s);
    s.uniforms.liftSky = sky;
    // Bit for running glazing travels with the cabin, doors and hood. The
    // first unused matrix entry already carries the level-of-detail fade.
    s.vertexShader = swap(
      s.vertexShader,
      "#include <color_vertex>",
      `
      #include <color_vertex>
      // Coplanar decorative streaks also have negative opacity, but are
      // thinner than the panes. Encode glass as -1 (dark) or -2 (lit).
      float glass=1.-step(-.4,color.a);
      float metal=max(0.,color.a);
      vColor.rgb*=1.-.27*metal-.43*glass;
      vColor.a=metal-glass*(1.+instanceMatrix[1].w);`,
    );
    s.fragmentShader =
      "uniform vec3 liftSky;\n" +
      swap(
        s.fragmentShader,
        "#include <opaque_fragment>",
        `
      vec3 eye=normalize(vViewPosition);
      #if NUM_DIR_LIGHTS > 0
      vec3 light=directionalLights[0].direction;
      #else
      vec3 light=vec3(0.,1.,0.);
      #endif
      float nv=clamp(dot(normal,eye),0.,1.);
      float nl=max(0.,dot(normal,light));
      // L.H = V.H. The same reciprocal recovers N.H without holding H.
      float len2=max(.0001,2.+2.*dot(eye,light));
      float inv=inversesqrt(len2);
      float nh=saturate((nl+nv)*inv);
      float glass=saturate(-vColor.a);
      float metal=max(0.,vColor.a);
      // GGX with a roughness floor for small, bright hardware. Use the
      // correlated Smith approximation and Schlick's grazing reflectance.
      float alpha=max(.11,.36-.36*metal-.25*glass);
      float a2=alpha*alpha;
      float d=1.+(a2-1.)*nh*nh;
      float smith=mix(2.*nv*nl,nv+nl,alpha);
      float spec=a2*.15915*nl/(max(.02,smith)*d*d);
      float f0=.04+.48*metal;
      float grazing=1.-.5*len2*inv;
      float fresnel=mix(f0,1.,pow2(pow2(grazing))*grazing);
      float rim=pow2(pow2(1.-nv))*(1.-nv);
      vec3 up=viewMatrix[1].xyz;
      float altitude=dot(up,normal);
      float reflection=2.*nv*altitude-dot(up,eye);
      float sky=saturate(.12+reflection*2.4);
      float snow=saturate(-.04-reflection*2.1);
      vec3 band=vec3(.29,.56,.90)*sky+vec3(.58,.72,.84)*snow;
      // Snow fills downward-facing surfaces even outside direct sun.
      outgoingLight+=vColor.rgb*max(0.,-altitude)*(.17*liftSky.z);
      outgoingLight+=liftSky.x*(
        vec3(1.,.89,.70)*min(spec*fresnel,1.35)
        +band*(.42*f0+.28*glass+rim*(.24+.41*glass)));
      outgoingLight+=vec3(1.,.49,.16)*(liftSky.y*saturate(-vColor.a-1.)*(1.-rim));
      #include <opaque_fragment>`,
      );
  };
  return mat;
}
