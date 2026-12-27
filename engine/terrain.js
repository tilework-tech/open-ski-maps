import * as T from "three";
import { paintCover, paintLit } from "./cover.js";
import { EXAGGERATION } from "./pack.js";
import { random } from "./random.js";

export function landscape(scene, pack) {
  const { radius, size, dem, far, flags, height } = pack,
    extent = 2 * radius,
    { canopy, far: farSpec } = pack.mountain.terrain;
  const cover = document.createElement("canvas"),
    lit = document.createElement("canvas");
  paintCover(pack, cover);
  paintLit(pack, lit);
  const tex = new T.CanvasTexture(cover);
  tex.flipY = false;
  tex.needsUpdate = true;
  tex.anisotropy = 4;
  const data = new Uint8Array(size * size * 4);
  flags.forEach((v, i) => {
    data[i * 4] = v & 2 ? 255 : v & 1 ? 127 : 0;
    data[i * 4 + 2] = v & 8 ? 255 : 0;
    data[i * 4 + 1] = v & 4 ? 255 : 0;
  });
  const hazards = new T.DataTexture(data, size, size);
  hazards.magFilter = T.LinearFilter;
  hazards.needsUpdate = true;
  const lights = new T.CanvasTexture(lit);
  lights.flipY = false;
  lights.needsUpdate = true;
  lights.anisotropy = 4;
  const uniforms = {
    lights: { value: lights },
    cloudiness: { value: 0 },
    coverMap: { value: tex },
    steepMap: { value: hazards },
    styleId: { value: 0 },
    treesOn: { value: 1 },
    trailsOn: { value: 1 },
    waterOn: { value: 1 },
    steepOn: { value: 0 },
    deck: { value: 0 },
    hazeAmount: { value: 0 },
    morning: { value: 0 },
    veilAmount: { value: 0 },
    rainAmount: { value: 0 },
    // Terrain extent, display datum, resort base and vertical in meters.
    frame: {
      value: new T.Vector4(extent, pack.datum, pack.base, pack.vertical),
    },
  };
  function material(kind) {
    const mat = new T.MeshLambertMaterial();
    mat.customProgramCacheKey = () => kind;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader =
        "varying vec3 loc;\n" +
        s.vertexShader.replace(
          "#include <project_vertex>",
          `
 #include <project_vertex>
 #ifdef USE_INSTANCING
 loc=(instanceMatrix*vec4(transformed,1.)).xyz;
 #else
 loc=transformed;
 #endif
 `,
        );
      s.fragmentShader =
        `
 varying vec3 loc;
 uniform sampler2D coverMap,steepMap,lights;
 uniform vec4 frame;
 uniform float cloudiness,styleId,treesOn,trailsOn,waterOn,steepOn,deck,hazeAmount,veilAmount,rainAmount,morning;
 vec3 palette(vec3 a,vec3 b,vec3 c){return styleId<.5?a:(styleId<1.5?b:c);}
 float hash(vec2 q){vec3 p=fract(vec3(q.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 ` +
        s.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
 float dist=length(vViewPosition)*mix(1.,.42,smoothstep(2800.,6800.,cameraPosition.y));
 vec2 uv0=loc.xz/frame.x+.5;
 vec3 mask=texture2D(coverMap,uv0).rgb;
 vec2 danger=texture2D(steepMap,uv0).rg*steepOn;
 float shadow=clamp(reflectedLight.directDiffuse.r,0.,1.);
 float sun=smoothstep(.01,.85,shadow)*.65+shadow*.35;
 float elev=loc.y/${EXAGGERATION.toFixed(2)}+frame.y;
 // 0 at the resort base and 1 at its summit.
 float level=(elev-frame.z)/frame.w;
 float fleck=hash(floor(loc.xz/3.));
 float patchy=.05*sin(loc.x*.017+sin(loc.z*.027))+.035*cos(loc.z*.051+sin(loc.x*.04));
 vec3 woodsDark=palette(vec3(.138,.177,.282),vec3(.045,.175,.249),vec3(.086,.073,.21));
 vec3 woodsLight=palette(vec3(.463,.295,.338),vec3(.235,.459,.485),vec3(.58,.19,.42));
 vec3 shade=palette(vec3(.55,.533,.745),vec3(.402,.611,.90),vec3(.36,.34,.67));
 vec3 snow=palette(vec3(1.29,.858,.52),vec3(1.32,1.20,1.01),vec3(1.28,.48,.53));
 bool night=styleId==3.;
 bool grey=styleId==1.&&deck>0.;
 if(night){
  woodsDark=vec3(.06,.082,.204); woodsLight=vec3(.22,.36,.585);
  shade=vec3(.185,.247,.464); snow=vec3(.69,.85,1.07);
 }else if(grey){
  woodsDark=vec3(.13,.205,.30); woodsLight=vec3(.35,.445,.56);
  shade=vec3(.50,.62,.77);snow=vec3(.96,.97,1.);
 }
 if(morning>0.){shade*=vec3(1.02,.84,.95);snow*=vec3(1.03,.85,.75);woodsLight*=vec3(1.4,.98,.94);}
 vec3 tone=mix(shade,snow,sun);
 
 ${
   kind === "near"
     ? `
 float timber=smoothstep(.42,.75,mask.r)*treesOn;
 if(rainAmount>0.){
  float wet=clamp(.57+patchy*3.+fleck*.13,0.,1.);
  float gloss=pow(1.-abs(dot(normalize(vViewPosition),normal)),3.5);
  tone=mix(tone,night?vec3(.09,.15,.32):vec3(.24,.34,.44),wet*.85)+vec3(.45,.58,.67)*gloss*(.34+wet)*(night?.48:1.);
 }
 
 vec3 forest=mix(woodsDark,woodsLight,sun*.76)+patchy*.52+fleck*.058;
 tone=mix(tone,forest*vec3(.61,.81,.74),timber);
 tone+=patchy*.36+(fleck-.5)*.036;
 if(styleId==1.){
 float line=abs(fract(elev/25.+.5)-.5)*25.;
 tone*=1.-.27*(1.-smoothstep(.02,.15+fwidth(elev),line));
 }
 tone=mix(tone,night?vec3(.15,.34,.535):vec3(.18,.72,.94),mask.b*waterOn);
 float litRun=texture2D(lights,uv0).r;
 float rock=smoothstep(.32,.76,texture2D(steepMap,uv0).r);
 tone=mix(tone,woodsDark+sun*.22,rock*.7);
 if(night){
 tone+=smoothstep(.68,1.,sun)*vec3(.08,.1,.13)*(1.-timber);
 tone=mix(tone,vec3(1.6,1.35,.81),litRun*trailsOn);
 }
 `
     : kind === "tree"
       ? `
 if(max(danger.r,danger.g)>.09)discard;
 tone=mix(woodsDark*.63,woodsLight,sun*.84)+patchy*.32;
 tone+=smoothstep(.7,1.02,level)*.084;
 `
       : `
 vec3 distant=palette(vec3(.54,.319,.412),vec3(.30,.48,.66),vec3(.345,.19,.43));
 if(night)distant=vec3(.128,.18,.36);
 if(grey)distant=vec3(.42,.55,.68);
 tone=mix(distant*.83,distant*1.3,sun);
 `
 }
 vec3 haze=palette(vec3(1.13,.554,.373),vec3(.84,.94,1.1),vec3(1.,.39,.45));
 vec3 mid=palette(vec3(.54,.385,.505),vec3(.41,.65,.89),vec3(.53,.274,.56));
 if(night){haze=vec3(.287,.405,.708);mid=vec3(.238,.295,.564);}
 if(grey){haze=vec3(.83,.868,.94);mid=vec3(.60,.70,.81);}
 if(rainAmount>0.&&!night){haze=vec3(.37,.46,.56);mid=vec3(.26,.33,.41);}
 float low=1.-smoothstep(.29,.93,level);
 tone=mix(tone,mid,hazeAmount*clamp((dist-1150.)/4500.,0.,.66)*(.36+.41*low));
 float fog=smoothstep(3300.,15600.,dist+low*650.);
 tone=mix(tone,haze,hazeAmount*fog*.77);
 float cloud=deck*mix(1.,.38,smoothstep(2600.,5000.,cameraPosition.y))*(1.-smoothstep(0.,.13,abs(level-.6+.028*sin(loc.x*.007+loc.z*.004))))*smoothstep(500.,4200.,dist);
 tone=mix(tone,night?mid:grey?haze:vec3(.77,.61,.87),cloud*.69);
 tone=mix(tone,haze,cloudiness*smoothstep(650.,8000.,dist)*.68);
 if(veilAmount>0.){
 float bank=smoothstep(.29,.85,level+.057*sin(.004*loc.x+loc.z*.009)+patchy*.363);
 float veil=(.23+.72*bank)*(.53+.47*smoothstep(40.,2300.,dist));
 tone=mix(tone,(night?vec3(.26,.32,.51):mix(haze,vec3(.848,.893,.914),.77))+patchy*.24,veil*veilAmount);
 }
 ${
   kind === "near"
     ? `
 if(night)tone=mix(tone,vec3(1.65,.84,.33),mask.g);
 vec3 heat=danger.r>.71?vec3(1.29,.095,.22):vec3(1.27,.49,.065);
 heat=mix(heat,vec3(1.28,1.02,.23),smoothstep(.1,.65,danger.g));
 float stripes=smoothstep(.4,.56,fract((loc.x+loc.z)/22.));
 tone=mix(tone,heat*(.86+sun*.19-.15*stripes),smoothstep(.07,.37,max(danger.r,danger.g))*.96);
 tone=mix(tone,vec3(1.,.16,.69),smoothstep(.04,.46,texture2D(steepMap,uv0).b)*steepOn);
 `
     : ""
 }
 outgoingLight=pow(max(vec3(.012),tone),vec3(2.28))*.92;
 #include <opaque_fragment>
 `,
        );
    };
    return mat;
  }
  function ground(n, d, raw, step, scale, kind) {
    const g = new T.PlaneGeometry(n * d, n * d, n, n);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const k = j * (n + 1) + i,
          x = (i - n * 0.5) * d,
          z = (j - n * 0.5) * d;
        const y =
          (raw[(j * (n * step + 1) + i) * step] * scale - pack.datum) *
          EXAGGERATION;
        pos.setY(
          k,
          kind === "far" && Math.max(Math.abs(x), Math.abs(z)) <= radius
            ? height(x, z) - 8
            : y,
        );
      }
    if (kind === "far") {
      const idx = [];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          if (
            Math.max(Math.abs(i + 0.5 - n / 2), Math.abs(j + 0.5 - n / 2)) * d <
            radius - farSpec.spacing_m
          )
            continue;
          const k = j * (n + 1) + i;
          idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
        }
      g.setIndex(idx);
    }
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material(kind));
    mesh.receiveShadow = kind === "near";
    mesh.castShadow = kind === "near";
    scene.add(mesh);
    return mesh;
  }
  ground(farSpec.size - 1, farSpec.spacing_m, far, 1, farSpec.scale, "far");
  ground((size - 1) / 2, 2 * pack.spacing, dem, 2, pack.demScale, "near");
  const cells = canopy.size,
    perMeter = cells / extent,
    mask = cover.getContext("2d").getImageData(0, 0, cells, cells).data,
    rand = random(),
    points = [];
  // Staggered strata cover the entire frame, including the outer valleys.
  const stride = 19;
  for (let row = 0; row < Math.floor(extent / stride); row++) {
    for (let col = 0; col < Math.floor(extent / stride); col++) {
      const x = -radius + (col + 0.1 + rand() * 0.8) * stride,
        z = -radius + (row + 0.1 + rand() * 0.8) * stride;
      const density =
        mask[
          4 *
            (Math.floor((x + radius) * perMeter) +
              cells * Math.floor((z + radius) * perMeter))
        ];
      if (!density) continue;
      const glade = density < 125;
      const clump = Math.sin(x * 0.036) * Math.cos(z * 0.028);
      if (rand() > (glade ? 0.19 : density < 200 ? 0.54 : 0.88 + 0.16 * clump))
        continue;
      const s = (glade ? 19 : 25) + (glade ? 10 : 21) * rand() + clump * 4;
      points.push([x, height(x, z) - 4, z, s]);
    }
  }
  for (let j = points.length - 1; j > 0; j--) {
    const k = Math.floor(rand() * (j + 1));
    [points[j], points[k]] = [points[k], points[j]];
  }
  const vertices = [];
  for (let [base, rad, tip] of [
    [0, 0.31, 0.72],
    [0.32, 0.245, 1],
  ]) {
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4,
        b = a + Math.PI * 0.4;
      vertices.push(
        rad * Math.cos(b),
        base,
        rad * Math.sin(b),
        rad * Math.cos(a),
        base,
        rad * Math.sin(a),
        0,
        tip,
        0,
      );
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  const trees = new T.Group();
  const forestMaterial = material("tree");
  const blocks = new Map();
  for (const point of points) {
    const k = Math.floor(point[0] / 1000) + 100 * Math.floor(point[2] / 1000);
    if (!blocks.has(k)) blocks.set(k, []);
    blocks.get(k).push(point);
  }
  const m = new T.Matrix4(),
    scale = new T.Vector3();
  for (const strata of blocks.values()) {
    const mesh = new T.InstancedMesh(geo, forestMaterial, strata.length);
    strata.forEach(([x, y, z, s], i) =>
      mesh.setMatrixAt(
        i,
        m
          .makeRotationY(i * 7.5)
          .scale(scale.set(s, s, s))
          .setPosition(x, y, z),
      ),
    );
    // Bounds cover every transform, even when distance reduces the draw count.
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    trees.add(mesh);
  }
  scene.add(trees);
  return {
    dispose() {
      for (const texture of [tex, lights, hazards]) texture.dispose();
      for (const canvas of [cover, lit]) canvas.width = canvas.height = 0;
    },
    detail(cam) {
      for (const mesh of trees.children) {
        const d = mesh.boundingSphere.center.distanceTo(cam.position);
        const fraction = 1 - 0.61 * Math.min(1, Math.max(0, (d - 4800) / 2600));
        mesh.count = Math.floor(mesh.instanceMatrix.count * fraction);
      }
    },
    update(state) {
      const { trails, trees: wood, steepness: warning, water } = state.layers;
      trees.visible = wood;
      for (const [name, value] of Object.entries({
        trailsOn: trails,
        treesOn: wood,
        waterOn: water,
        steepOn: warning,
        morning: state.sky.time === "Morning",
        styleId: state.style,
        deck: state.sky.deck,
        hazeAmount: state.sky.haze,
        rainAmount: state.sky.wet,
        veilAmount: state.sky.veil,
        cloudiness: state.sky.cloudiness,
      }))
        uniforms[name].value = +value;
    },
  };
}
