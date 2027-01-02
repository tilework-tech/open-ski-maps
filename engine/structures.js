import * as T from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { groundColors } from "./palette.js";
import { swap } from "./shader.js";
import { expectStreetlights } from "./streetlights.js";

const timber = 0x452c2c,
  cedar = 0x945836,
  snow = 0xe4eff9,
  rail = 0xbd8152,
  decking = 0x80503f;
// Red above the paint range selects coursed stone in the trim pass.
const masonry = new T.Color(2, 0, 0);
const finishesById = [timber, cedar, snow, masonry, rail, decking];

// The terrain pass keeps only the comparison depth attachment. Three's
// default packed-color sampler would read an empty pixel here.
const sunLoop = swap(
  T.ShaderChunk.lights_fragment_begin,
  "directionalShadowMap[ i ]",
  "sunDepth",
);
const shadowGLSL = `
 uniform highp sampler2DShadow sunDepth;
 #include <shadowmap_pars_fragment>
 float getShadow(sampler2DShadow depths,vec2 size,float intensity,float bias,float radius,vec4 coord){
   vec3 at=coord.xyz/coord.w;
   if(any(lessThan(at.xy,vec2(0.)))||any(greaterThan(at,vec3(1.))))return 1.;
   return mix(1.,texture(depths,at+vec3(0.,0.,bias)),intensity);
 }
`;

// The four bytes of each wall corner hold a bay number, finish, eave
// height and height above the stone. Roof edges use the last byte for
// the transition from dark fascia to the rolled lip of the snow.
const finishGLSL = `
 float up=dot(normal,viewMatrix[1].xyz);
 float nv=saturate(dot(normal,geometryViewDir));
 float alpha=.68;
 float f0=.035;
 float occlusion=1.;
 #ifdef GLAZED
   // A single pass shades both the raised timber and the recessed glass.
   // Filter the three lights and their transom down to a single lit pane.
   vec2 edge=min(pane.xy,1.-pane.xy);
   float rim=min(edge.x,edge.y);
   float aa=max(.002,fwidth(rim)*.5);
   float bar=min(abs(abs(pane.x-.5)-.155),abs(pane.y-.72));
   float opening=saturate(.5+(min(rim-.041,bar-.014))/(.006+2.*aa));
   float recess=.44+.56*saturate((rim-.032)*11.36);
   float sill=saturate(1.31-12.5*abs(pane.y));
   alpha=mix(.65,.16,opening);
   occlusion=.65+.35*recess;
   vec3 glow=diffuse*pane.z*mix(vec3(.53,.52,.6),vec3(1.41,1.36,1.23),pane.y);
   vec3 frame=outgoingLight*vec3(.095,.046,.032)+spill*sill*pane.z;
   glow+=skyFill*(.12+.34*pow2(1.-nv));
   outgoingLight=mix(frame,glow*recess,opening);
 #else
 float dist=length(vViewPosition);
 vec3 site=cameraPosition-vViewPosition*mat3(viewMatrix);
 float cap=0.;
 float metal=0.;
 float bounce=1.-max(up,0.);
 float nearSnow=0.;
 float warm=0.;
 #ifdef USE_COLOR_ALPHA
   float ground=saturate((clearance+.1)*.7);
   occlusion=.52+.48*ground;
   nearSnow=saturate(1.-clearance*.143);
 #endif
 #ifdef WOODWORK
   vec3 paint=trimColor.rgb;
   occlusion*=1.-.38*max(0.,max(-up,trimColor.a));
   warm=max(0.,-trimColor.a)*max(up,0.);
   cap=step(.8,paint.b);
   // Chimney shafts use the same coursing as the plinth.
   if(paint.r>1.){
     float row=site.y*1.7;
     vec2 stone=vec2(site.x+site.z+floor(row)*.53,row);
     float face=fract(dot(floor(stone),vec2(.31,.67)));
     vec2 joint=saturate(10.*abs(fract(stone)-.5)-4.);
     paint=vec3(.215,.173,.148)*(.8+.4*face-.49*max(joint.x,joint.y));
   }
   outgoingLight*=paint;
 #else
   vec4 wall=vColor*255.;
   float h=wall.a*.5-64., eave=wall.b*.5;
   float u=wall.r;
   vec2 pixel=max(fwidth(vec2(u,h)),vec2(.002,.02));
   if(eave<.1){
     cap=smoothstep(61.55,62.25,h);
     // Dormer cheeks share the fascia height. Their bay byte marks the peak.
     metal=saturate((62.-h)*.6-wall.g);
     occlusion-=.4*wall.r;
     outgoingLight*=mix(vec3(.095,.049,.032),vec3(.078,.092,.108),metal);
   }else if(up<-.4){
     occlusion*=.84-.32*saturate(eave*.09);
     outgoingLight*=vec3(.085,.047,.04);
   }else{
     float course=floor(h*1.36);
     vec2 block=vec2(u*3.8+course*.47,h*1.36);
     float fleck=fract(dot(floor(block),vec2(.37,.71)));
     vec2 mortar=saturate((abs(fract(block)-.5)-vec2(.43,.38))*vec2(14.,8.));
     float fine=saturate(1.2-1.4*max(pixel.y,pixel.x*7.));
     vec3 stone=mix(vec3(.113,.095,.103),vec3(.25,.204,.17),.33+fine*(fleck-.4));
     stone*=1.-.44*fine*max(mortar.x,mortar.y);
     float board=u*10., seam=abs(fract(board)-.5);
     float stain=mod(floor(wall.g+.5),8.)/8.;
     vec3 wood=mix(vec3(.13,.055,.035),vec3(.36,.166,.068),stain);
     float grain=fract(floor(board)*.618);
     wood*=1.+fine*(grain*.24-.14+.38*saturate(seam*12.5-3.5)-.85*saturate(seam*11.-4.4));
     occlusion*=.57+.43*saturate((eave-h-.45)*.47);
     float siding=saturate(.5+h*5.);
     alpha-=.12*siding;
     float ledge=saturate(1.+(.12-abs(h))/(.21+pixel.y));
     outgoingLight*=mix(stone,wood,siding)*(1.-.55*ledge);
     // Smaller houses share a row of windows across each wall. Keep
     // mullions and recessed reveals in one pass, even at map scale.
     if(wall.g<7.5 && h>0.){
       vec2 pane=vec2(fract(u),h/max(eave,1.));
       vec2 p=abs(pane-.5);
       vec2 edge=p-vec2(.29,.228);
       float frame=max(edge.x,edge.y);
       float aa=max(pixel.x,pixel.y/eave)*.5;
       float light=fract(floor(u)*.37+stain);
       vec3 glow=hearth*(.44+.75*pane.y)*(.34+.66*light);
       float lit=saturate(.5-(frame+.018)/(.013+2.*aa));
       lit*=saturate((min(p.x,abs(pane.y-.565))-.008)/(.015+aa));
       outgoingLight=mix(outgoingLight,vec3(.032,.016,.02),saturate(.5+(.023-frame)/(.014+2.*aa)));
       occlusion*=.62+.38*saturate(abs(frame)*15.-.3);
       alpha=mix(alpha,.19,lit);
       outgoingLight=mix(outgoingLight,glow,lit);
       outgoingLight+=spill*(saturate(1.125-12.5*abs(pane.y-.26)))*step(p.x,.31)*light;
     }
   }
 #endif
 // Narrow raised seams and fine grain disappear before they alias.
 vec2 mark=vec2(site.x+site.z*.73,site.y+site.z*.29)*vec2(1.45,8.);
 vec2 fine=saturate(1.27-1.5*fwidth(mark));
 float seam=abs(fract(mark.x)-.5);
 float grain=fract(dot(floor(mark),vec2(.37,.61)))-.5;
 float relief=grain*.11*fine.y+metal*fine.x*(.42*saturate(14.*seam-5.32)-.7*saturate(20.*seam-9.));
 outgoingLight*=1.+relief;
 outgoingLight+=skyFill*bounce*(.14+.23*nearSnow+.18*max(-up,0.));
 float direct=clamp(reflectedLight.directDiffuse.r,0.,1.);
 float sun=saturate(direct*1.12);
 // Snow settles in shallow bands across the pitch. The windward
 // side catches less light than a level field of unbroken snow.
 float ripple=sin(site.x*.87+site.z*.23)+sin(site.z*1.9-site.x*.52);
 float drift=saturate(.5+.44*ripple)*.065*saturate((620.-dist)/460.);
 float grazing=pow2(1.-nv);
 vec3 roofTone=mix(roofShade,roofSnow,sun*(.76+.17*up-drift));
 alpha=mix(mix(alpha,.24,metal),.36+drift,cap);
 f0+=.16*metal*(1.-cap);
 outgoingLight=mix(outgoingLight,.92*pow(roofTone,vec3(2.28)),cap);
 outgoingLight+=cap*(grazing*skyFill*.68+grain*fine.y*.022*roofTone)+warm*spill;
 #endif
 // The white Lambert sun already includes the shadow comparison and N.L / pi.
 // Reuse it for GGX with the fast correlated Smith visibility term.
 #if NUM_DIR_LIGHTS > 0
   vec3 l=directionalLights[0].direction;
   float nl=saturate(dot(normal,l));
   float vh2=max(.0001,.5+.5*dot(geometryViewDir,l));
   float nh2=min(1.,.25*pow2(nl+nv)/vh2);
   float d=alpha/(1.+(alpha*alpha-1.)*nh2);
   float visibility=.5/max(.001,mix(2.*nl*nv,nl+nv,alpha));
   float spec=d*d*visibility*F_Schlick(f0,1.,sqrt(vh2));
   outgoingLight+=reflectedLight.directDiffuse*(spec*sunGloss);
 #endif
 outgoingLight*=occlusion;
 #ifndef GLAZED
 float air=hazeAmount*clamp((dist-1150.)/4500.,0.,.66)*.6;
 outgoingLight=mix(outgoingLight,roofAir,air+cloudiness*saturate((dist-650.)/7350.)*.55);
 #endif
 #include <opaque_fragment>
`;

// On a silhouette the pixel center can lie outside a multisampled beam,
// even where the interpolated reciprocal depth is zero. Sample the covered
// part instead. Neighboring helper pixels need not cover the face at all.
const viewPosition = "varying vec3 vViewPosition;";
const lambert = swap(
  T.ShaderChunk.lights_lambert_pars_fragment,
  viewPosition,
  "centroid " + viewPosition,
);

// Reciprocal depth w is affine across a perspective triangle. Its screen
// gradient gives the plane normal directly, even if a subpixel triangle at
// the clip plane has identical interpolated positions in all four lanes.
// For view coordinates X,Y,Z, pixel = center - focal * (X,Y) / Z and w=-1/Z.
const trimNormal = `
 float depth = isOrthographic ? gl_FragCoord.z : gl_FragCoord.w;
 vec2 gradient = vec2(dFdx(depth),dFdy(depth));
 vec3 normal = normalize(vec3(-gradient*film.xy,
     isOrthographic ? 1. : depth-dot(gradient,gl_FragCoord.xy-film.zw)));
`;

function finishes(scene) {
  const glass = material(false, "GLAZED");
  const sun = scene.children.find((o) => o.isDirectionalLight);
  const uniforms = {
    sunDepth: { value: sun?.shadow.map?.depthTexture },
    roofSnow: { value: new T.Vector3() },
    roofShade: { value: new T.Vector3() },
    roofAir: { value: new T.Vector3() },
    hearth: { value: glass.color },
    hazeAmount: { value: 0 },
    cloudiness: { value: 0 },
    sunGloss: { value: 0 },
    skyFill: { value: new T.Vector3() },
    spill: { value: new T.Vector3() },
  };
  function material(vertexColors, kind, finish = finishGLSL) {
    const m = new T.MeshLambertMaterial({ vertexColors, flatShading: true });
    if (kind) m.defines = { [kind]: 1 };
    const film = kind === "WOODWORK" ? new T.Vector4() : null;
    if (film)
      m.onBeforeRender = (renderer, scene, camera) => {
        const p = camera.projectionMatrix.elements;
        renderer.getCurrentViewport(film);
        const { x, y, z: w, w: h } = film;
        // In an orthographic view, window depth is affine in view Z
        // with slope p[10]/2. The normal needs no optical center.
        const scale = camera.isOrthographicCamera ? 1 / p[10] : 0.5;
        film.set(
          w * scale * p[0],
          h * scale * p[5],
          x + w * 0.5 * (1 - p[8]),
          y + h * 0.5 * (1 - p[9]),
        );
      };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms);
      // Corners are shared between faces. Fragment derivatives give the
      // face normal. Use the sun's depth bias without a vertex normal.
      s.vertexShader = swap(
        s.vertexShader,
        "#include <shadowmap_vertex>",
        `
       #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
         vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*worldPosition;
       #endif
      `,
      );
      // Derive pane brightness from the instance number in place of 12 RGB bytes.
      if (kind === "GLAZED")
        s.vertexShader =
          "varying vec3 pane;\n" +
          swap(
            s.vertexShader,
            "#include <begin_vertex>",
            `#include <begin_vertex>
             float id=float(gl_InstanceID);
             pane=vec3(position.xy+.5,mod(id,7.)<.5?.24:mod(id,3.)<.5?.62:1.);`,
          );
      let frag = swap(
        s.fragmentShader,
        "#include <shadowmap_pars_fragment>",
        shadowGLSL,
      );
      frag = swap(frag, "#include <lights_fragment_begin>", sunLoop);
      frag = swap(
        frag,
        "#include <color_fragment>",
        "diffuseColor.rgb=vec3(1.);",
      );
      if (vertexColors) {
        const clearance =
          (kind === "WOODWORK" ? "centroid " : "") +
          "varying float clearance;\n";
        s.vertexShader =
          "attribute vec2 gradePair; " +
          clearance +
          swap(
            s.vertexShader,
            "#include <begin_vertex>",
            kind === "WOODWORK"
              ? "#include <begin_vertex>\n clearance=floor(gradePair.y*.25)/32.;"
              : "#include <begin_vertex>\n clearance=gradePair.y/128.-256.;",
          );
        frag = clearance + frag;
      }
      // Negative values light upward-facing sills. Positive values occlude
      // sheltered corners. Both interpolate to zero at exposed edges.
      if (kind === "WOODWORK") {
        s.uniforms.film = { value: film };
        s.vertexShader = swap(
          s.vertexShader,
          viewPosition,
          "centroid " + viewPosition,
        );
        frag = swap(frag, "#include <lights_lambert_pars_fragment>", lambert);
        frag = swap(frag, "#include <normal_fragment_begin>", trimNormal);
        frag = "uniform vec4 film;\n" + frag;
        s.uniforms.paints = { value: finishesById.map((c) => new T.Color(c)) };
        s.vertexShader =
          `
          uniform vec3 paints[${finishesById.length}];
          attribute vec2 shadePair;
          centroid varying vec4 trimColor;
        ` +
          swap(
            s.vertexShader,
            "#include <begin_vertex>",
            vertexColors
              ? `#include <begin_vertex>
                 trimColor=color.a<.1?vec4(2.,0.,0.,0.):vec4(color.rgb,0.);
                 trimColor.a=mod(gradePair.y,4.)-1.;`
              : `#include <begin_vertex>
                 int shade=int(shadePair.y);
                 trimColor=vec4(paints[shade&7],float(shade>>3)/16.-1.);`,
          );
        frag = "centroid varying vec4 trimColor;\n" + frag;
      }
      if (kind === "GLAZED") frag = "varying vec3 pane;\n" + frag;
      s.fragmentShader =
        `
       uniform vec3 roofSnow,roofShade,roofAir,hearth;
       uniform float hazeAmount,cloudiness,sunGloss;
       uniform vec3 skyFill,spill;
      ` + swap(frag, "#include <opaque_fragment>", finish);
    };
    return m;
  }
  function update({ style, sky = {} }) {
    const day = sky.diffuse || style === 1;
    const colors = groundColors(style, sky);
    uniforms.sunGloss.value = sky.diffuse ? 0 : style === 3 ? 0.16 : 1;
    uniforms.skyFill.value
      .fromArray(sky.diffuse ? [0.093, 0.093, 0.093] : [0.12, 0.145, 0.16])
      .multiplyScalar(day ? 1 : style === 3 ? 0 : 0.56);
    uniforms.spill.value
      .set(0.17, 0.062, 0.015)
      .multiplyScalar(day ? 0 : style === 3 ? 1 : 0.62);
    uniforms.roofSnow.value.fromArray(colors.snow);
    uniforms.roofShade.value.fromArray(
      sky.diffuse ? [0.91, 0.91, 0.92] : colors.shade,
    );
    uniforms.roofAir.value.fromArray(colors.haze.map((x) => 0.92 * x ** 2.28));
    uniforms.hazeAmount.value = sky.haze ?? 1;
    uniforms.cloudiness.value = sky.cloudiness ?? 0;
    glass.color.setRGB(
      ...(day
        ? [0.082, 0.196, 0.295]
        : style === 3
          ? [2.23, 0.89, 0.23]
          : [1.35, 0.59, 0.18]),
    );
  }
  return { material, update, glass };
}

function village(group, material) {
  // A village can have thousands of buildings. Fixed arrays hold as many corners
  // as 16 bits can number, and each mesh gets a copy of the part in use.
  const MOST = 1 << 16;
  let pos, color, indices, grades;
  let points = 0,
    used = 0;
  function finish() {
    if (!used) return;
    const g = new T.BufferGeometry();
    // Local 16-bit positions leave room for porches in dense villages.
    // A four-component stride stays aligned on Metal. The mesh transform
    // also restores world coordinates for shadow passes and ray casts.
    const bounds = new T.Box3().setFromArray(pos.subarray(0, points * 3));
    const scale = bounds.getSize(new T.Vector3()).divideScalar(65535);
    const coords = new Uint16Array(points * 4);
    for (let i = 0; i < points; i++) {
      coords[4 * i] = Math.round((pos[3 * i] - bounds.min.x) / scale.x);
      coords[4 * i + 1] = Math.round((pos[3 * i + 1] - bounds.min.y) / scale.y);
      coords[4 * i + 2] = Math.round((pos[3 * i + 2] - bounds.min.z) / scale.z);
      coords[4 * i + 3] = grades[i];
    }
    const data = new T.InterleavedBuffer(coords, 4);
    // Fetch Z again with clearance to keep both attribute widths aligned.
    g.setAttribute("position", new T.InterleavedBufferAttribute(data, 4, 0));
    g.setAttribute("gradePair", new T.InterleavedBufferAttribute(data, 2, 2));
    g.setAttribute(
      "color",
      new T.BufferAttribute(color.slice(0, 4 * points), 4, true),
    );
    g.setIndex(new T.BufferAttribute(indices.slice(0, used), 1));
    const mesh = new T.Mesh(g, material);
    mesh.position.copy(bounds.min);
    mesh.scale.copy(scale);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    points = used = 0;
  }
  function point(x, y, z, h = 63.5, bay = 0, finish = 0, high = 0) {
    pos[points * 3] = x;
    pos[points * 3 + 1] = y;
    pos[points * 3 + 2] = z;
    const at = points * 4;
    color[at] = bay;
    color[at + 1] = finish;
    color[at + 2] = Math.min(255, Math.round(2 * high));
    color[at + 3] = Math.max(0, Math.min(255, Math.round(128 + 2 * h)));
    grades[points] = 65535;
    return points++;
  }
  function triangle(a, b, c) {
    if (used + 3 > indices.length) {
      const more = new Uint16Array(indices.length * 2);
      more.set(indices);
      indices = more;
    }
    indices[used++] = a;
    indices[used++] = b;
    indices[used++] = c;
  }
  function quad(a, b, c, d) {
    triangle(a, b, c);
    triangle(a, c, d);
  }
  function build(path, high, height, detail) {
    pos ??= new Float32Array(3 * MOST);
    color ??= new Uint8Array(4 * MOST);
    grades ??= new Uint16Array(MOST);
    indices ??= new Uint16Array(6 * MOST);
    // Four corners at each point of the outline and wherever the ridge cuts it, and
    // one where it cuts the roof.
    if (points + 10 * path.length + 32 > MOST) finish();
    const outline = path.map(([x, z]) => new T.Vector2(x, -z));
    if (outline[0].equals(outline.at(-1))) outline.pop();
    if (T.ShapeUtils.isClockWise(outline)) outline.reverse();
    const ring = outline.map(({ x, y }, id) => ({ x, z: -y, id }));
    const edges = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length],
        u = b.x - a.x,
        v = b.z - a.z,
        w = Math.hypot(u, v);
      return { a, b, w, dx: u / (w || 1), dz: v / (w || 1) };
    });
    const front = edges.reduce((a, b) => (a.w > b.w ? a : b));
    const large = front.w >= 35 && high >= 9;
    const entry = (large || detail) && front.w >= 10 && high >= 8;
    const seed = Math.abs(Math.floor(front.a.x * 13 + front.a.z * 7));
    const shed = !detail && front.w < 22 && seed % 4 === 0;
    let low = Infinity,
      top = -Infinity,
      sum = 0;
    for (const { a, b, w } of edges) {
      a.ground = height(a.x, a.z);
      sum += a.ground;
      const steps = Math.max(1, Math.ceil(w / 5));
      for (let i = 0; i < steps; i++) {
        const y =
          i === 0
            ? a.ground
            : height(
                a.x + ((b.x - a.x) * i) / steps,
                a.z + ((b.z - a.z) * i) / steps,
              );
        low = Math.min(low, y);
        top = Math.max(top, y);
      }
    }
    const floor = Math.max(sum / ring.length, top - high * 0.56),
      plinth = floor + high * 0.16,
      eave = floor + high;
    const across = ({ x, z }) => z * front.dx - x * front.dz;
    const cross = ring.map(across),
      lo = Math.min(...cross),
      hi = Math.max(...cross),
      mid = (lo + hi) / 2;
    const pitch = Math.min(
      shed ? 0.24 : 0.47 + (seed % 5) * 0.065,
      19 / (hi - lo),
    );
    const axis = shed ? lo - 3 : mid;
    const ridge = eave + (hi - axis) * pitch;
    const wood = (detail ? 8 : 0) + (seed % 8);
    // One integer interval per window bay, including along gable walls.
    // Reverse the count on very long outlines to stay within one byte.
    let bay = 0,
      direction = 1;
    for (const edge of edges) {
      edge.a.bay = bay;
      const count = Math.min(100, Math.round(edge.w / 5.8));
      if (bay + direction * count > 255 || bay + direction * count < 0)
        direction = -direction;
      bay += direction * count;
      edge.endBay = bay;
    }
    // Offset along the bisector. Limit the miter at acute corners and tiny notches.
    for (const [i, b] of edges.entries()) {
      const a = edges.at(i - 1),
        p = b.a;
      const reach = Math.min(entry ? 2 : 1.24, 0.4 * a.w, 0.4 * b.w);
      const scale = reach / Math.max(0.65, 1 + a.dx * b.dx + a.dz * b.dz);
      p.ox = p.x - (a.dz + b.dz) * scale;
      p.oz = p.z + (a.dx + b.dx) * scale;
      p.d = p.oz * front.dx - p.ox * front.dz - axis;
      outline[i].set(p.ox, -p.oz);
    }
    function wall(p) {
      const y = ridge - Math.abs(across(p) - axis) * pitch;

      p.base = point(
        p.x,
        low - 6,
        p.z,
        low - 6 - plinth,
        p.bay,
        wood,
        eave - plinth,
      );
      p.lintel = point(
        p.x,
        y - 0.6,
        p.z,
        Math.min(59, y - 0.6 - plinth),
        p.bay,
        wood,
        eave - plinth,
      );
      // The alignment word holds height over the slope in 1/128 m.
      grades[p.base] = Math.max(0, 32768 + 128 * (low - 6 - p.ground));
      grades[p.lintel] = T.MathUtils.clamp(
        32768 + 128 * (y - 0.6 - p.ground),
        0,
        65535,
      );
    }
    function corner(p) {
      wall(p);
      const lip = ridge - Math.abs(p.d) * pitch;
      p.soffit = point(p.ox, lip - 0.62, p.oz, 60);
      p.cap = point(p.ox, lip + 0.58, p.oz);
    }
    ring.forEach(corner);
    function join(a, b) {
      quad(a.base, b.base, b.lintel, a.lintel);
      quad(a.lintel, b.lintel, b.soffit, a.soffit);
      quad(a.soffit, b.soffit, b.cap, a.cap);
    }
    // Split the walls and every roof triangle on the same ridge, including
    // crossings inside concave outlines. Reuse intersections on shared edges.
    const cuts = new Map();
    function cut(a, b) {
      if (a.d < 0) [a, b] = [b, a];
      const key = a.id * ring.length + b.id;
      if (!cuts.has(key)) {
        const t = a.d / (a.d - b.d),
          lerp = (k) => a[k] + (b[k] - a[k]) * t;
        const p = {
          x: lerp("x"),
          z: lerp("z"),
          ox: lerp("ox"),
          oz: lerp("oz"),
          ground: lerp("ground"),
          d: 0,
        };
        cuts.set(key, p);
      }
      return cuts.get(key);
    }
    const ends = [];
    for (const { a, b: next, endBay } of edges) {
      let b = next;
      // The seam needs both the first and last bay numbers.
      if (next.bay !== endBay) {
        b = { ...next, bay: endBay };
        wall(b);
      }
      // Pair successive crossings, so a ridge never bridges a courtyard.
      if (entry && a.d < 0 !== b.d < 0) {
        const p = a.d === 0 ? a : b.d === 0 ? b : cut(a, b);
        ends.push(
          (p.ox - front.a.x) * front.dx + (p.oz - front.a.z) * front.dz,
        );
      }
      if (a.d * b.d < 0) {
        const p = cut(a, b);
        p.bay = Math.round(a.bay + ((b.bay - a.bay) * a.d) / (a.d - b.d));
        corner(p);
        join(a, p);
        join(p, b);
      } else join(a, b);
    }
    for (const tri of T.ShapeUtils.triangulateShape(outline, [])) {
      const face = tri.map((i) => ring[i]);
      if (face.every((v) => v.d >= 0) || face.every((v) => v.d <= 0)) {
        triangle(face[0].cap, face[1].cap, face[2].cap);
        continue;
      }
      for (const sign of [-1, 1]) {
        const poly = [];
        face.forEach((a, i) => {
          const b = face[(i + 1) % 3];
          if (a.d * sign >= 0) poly.push(a.cap);
          if (a.d * b.d < 0) {
            const p = cut(a, b);
            p.cap ??= point(p.ox, ridge + 0.58, p.oz);
            poly.push(p.cap);
          }
        });
        for (let j = 2; j < poly.length; j++)
          triangle(poly[0], poly[j - 1], poly[j]);
      }
    }
    // Close each attic under a cross roof without adding another draw.
    function attic(t, y, out, half, rise, depth) {
      const { a, dx, dz } = front;
      function end(x, level, d) {
        return point(
          a.x + dx * x - dz * d,
          level,
          a.z + dz * x + dx * d,
          60,
          level > y ? 1 : 0,
          2,
        );
      }
      const back = out - depth;
      const left = end(t - half, y, out),
        right = end(t + half, y, out),
        peak = end(t, y + rise, out);
      const l = end(t - half, y, back),
        r = end(t + half, y, back),
        p = end(t, y + rise, back);
      triangle(left, right, peak);
      triangle(l, p, r);
      quad(l, left, peak, p);
      quad(right, r, p, peak);
      quad(l, r, right, left);
    }
    return {
      attic,
      edges,
      entry,
      front,
      eave,
      plinth,
      floor,
      ridge,
      pitch,
      mid,
      across,
      ends: ends.sort((a, b) => a - b),
    };
  }
  return { build, finish };
}

// Three rings form the back, crown and inner bevel of the casing.
// The pane closes the innermost ring. Local Z faces out.
function windowFrame() {
  const geometry = new T.BufferGeometry();
  const positions = [],
    indices = [];
  for (const [radius, depth] of [
    [0.55, -0.65],
    [0.5, 1.86],
    [0.461, 0.5],
  ]) {
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(x * radius, y * radius, depth);
    }
  }
  for (let i = 0; i < 8; i++) {
    const next = i % 4 === 3 ? i - 3 : i + 1;
    indices.push(i, next, next + 4, i, next + 4, i + 4);
  }
  indices.push(8, 9, 10, 8, 10, 11);
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

// Box corners repeat in the same order. Reuse one index buffer across
// batches and apply each transform once. Eight bytes per corner
// store a position relative to the batch bounds and a paint number.
function trimBatches(group, list, shape, material) {
  const size = Math.min(512, list.length);
  const base = shape.getAttribute("position"),
    pattern = shape.index.array;
  const index = new T.Uint16BufferAttribute(size * pattern.length, 1);
  for (let i = 0; i < size; i++) {
    for (let k = 0; k < pattern.length; k++)
      index.array[i * pattern.length + k] = i * base.count + pattern[k];
  }
  const corner = new T.Vector3(),
    bounds = new T.Box3();
  const positions = new Float64Array(size * base.count * 3);
  for (let start = 0; start < list.length; start += size) {
    const count = Math.min(list.length - start, size);
    const data = new T.InterleavedBuffer(
      new Uint16Array(count * base.count * 4),
      4,
    );
    bounds.makeEmpty();
    let n = 0;
    for (let i = start; i < start + count; i++) {
      const { matrix, color, warmth } = list[i];
      const id = finishesById.indexOf(color);
      for (let k = 0; k < base.count; k++) {
        corner.fromBufferAttribute(base, k).applyMatrix4(matrix);
        bounds.expandByPoint(corner);
        corner.toArray(positions, n * 3);
        // Low three bits select paint. Spill falls off towards the stair.
        const back = base.getZ(k) < 0;
        const shade = warmth ? 16 - (back ? warmth : 0) : back ? 32 : 16;
        data.array[n * 4 + 3] = id + 8 * shade;
        n++;
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.InterleavedBufferAttribute(data, 4, 0));
    g.setAttribute("shadePair", new T.InterleavedBufferAttribute(data, 2, 2));
    g.setIndex(index);
    g.setDrawRange(0, count * pattern.length);
    const mesh = new T.Mesh(g, material);
    mesh.position.copy(bounds.min);
    bounds.getSize(mesh.scale).divideScalar(65535);
    for (let i = 0; i < n; i++) {
      corner
        .fromArray(positions, i * 3)
        .sub(mesh.position)
        .divide(mesh.scale)
        .round()
        .toArray(data.array, i * 4);
    }
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

function facades(group, height, glass, material) {
  const frames = [],
    panes = [];
  function decorate(
    {
      attic,
      edges,
      entry: hasEntry,
      front,
      eave,
      plinth,
      floor,
      ridge,
      pitch,
      mid,
      across,
      ends,
    },
    lodge,
    detail,
  ) {
    const h = eave - plinth;
    for (const edge of edges) {
      const { a, dx, dz, w } = edge;
      const entrance = hasEntry && edge === front;
      if (w < 1.8 || (!detail && !entrance)) continue;
      const t = w / 2;
      const grade = (out, along = t) =>
        height(a.x + dx * along - dz * out, a.z + dz * along + dx * out);
      const porch = entrance ? Math.max(floor + 0.72, grade(3) + 0.45) : 0;
      const awning = porch + Math.min(6.1, h * 0.56);
      const entry = entrance && awning <= eave - 1;

      function part(t, y, out, width, high, depth, color, tilt = 0) {
        // Build the frame directly from its wall tangent and outward normal.
        const c = Math.cos(tilt),
          s = Math.sin(tilt);
        const matrix = new T.Matrix4().set(
          dx * c * width, -dx * s * high, -dz * depth, a.x + dx * t - dz * out,
          s * width, c * high, 0, y,
          dz * c * width, -dz * s * high, dx * depth, a.z + dz * t + dx * out,
          0, 0, 0, 1
        ); // prettier-ignore
        if (color) {
          const warmth =
            entry && y < awning && (color === decking || color === snow)
              ? T.MathUtils.clamp(
                  Math.round(16 - 2.4 * (out - depth * 0.5)),
                  0,
                  16,
                )
              : 0;
          frames.push({ matrix, color, warmth });
        } else panes.push(matrix);
      }
      if (detail) {
        const bays = Math.max(1, Math.round(w / 5.8));
        const width = w / bays;
        const rows = h > 13 ? 2 : 1,
          row = h / rows;
        part(w / 2, plinth, 0.17, w, 0.52, 0.76, timber);
        part(w / 2, eave - 1, 0.25, w, 0.74, 0.82, timber);
        if (rows > 1) part(w / 2, plinth + row, 0.25, w, 0.63, 0.88, timber);
        for (let i = 0; i <= bays; i++) {
          const t = i * width;
          const peak =
            ridge -
            Math.abs(across({ x: a.x + t * dx, z: a.z + t * dz }) - mid) *
              pitch -
            0.65;
          part(t, (peak + plinth) / 2, 0.24, 0.43, peak - plinth, 0.78, timber);
          if (i === bays || width < 3) continue;
          const center = t + width / 2;
          for (let j = 0; j < rows; j++) {
            if (entry && j === 0 && Math.abs(center - w / 2) < width * 0.5 + 2)
              continue;
            const wide = width * (lodge ? 0.68 : 0.6),
              tall = Math.min(5.3, row * 0.64);
            const y = plinth + (j + 0.48) * row;
            part(center, y, 0.1, wide, tall, 0.22);
          }
        }
      }
      if (!entry) continue;
      const deck = Math.min(19, w - 0.5);
      part(t, porch - 0.42, 2.85, deck, 0.85, 6, decking);
      // Sample ground beyond the deck. On steep banks stone
      // risers extend below grade, just like the main foundation.
      const steps = T.MathUtils.clamp(
        Math.ceil((porch - grade(9)) / 0.38),
        2,
        12,
      );
      const rise = Math.max(0.16, (porch - grade(5.85 + steps * 0.58)) / steps);
      for (let j = 0; j < steps; j++) {
        const out = 6.14 + j * 0.58,
          ground =
            Math.min(grade(out), grade(out, t - 3.4), grade(out, t + 3.4)) -
            0.85,
          step = porch - (j + 1) * rise;
        if (ground < step) {
          part(t, (ground + step) * 0.5, out, 6.8, step - ground, 0.6, masonry);
          part(t, step, out, 6.95, 0.14, 0.65, snow);
        }
      }
      part(t, (porch + awning) / 2, 0.35, 4.8, awning - porch, 0.95, timber);
      part(t, (porch + awning) / 2, 0.88, 3.98, awning - porch - 0.7, 0.18);
      part(t, (porch + awning) / 2, 1, 0.19, awning - porch, 0.3, timber);
      for (const side of [-1, 1]) {
        part(t + side * 2.9, porch + 3, 0.24, 0.52, 1.06, 0.37);
        part(t + side * 2.9, porch + 3.6, 0.24, 0.75, 0.2, 0.63, timber);
      }
      // Paired sloping timbers and their snow, with a recessed truss
      // under the front edge. Local +Z points out of the doorway.
      function gable(x, y, out, half, depth, slope) {
        const tilt = Math.atan(slope);
        const run = half / Math.cos(tilt);
        for (const side of [-1, 1]) {
          const at = x + side * half * 0.5;
          part(
            at,
            y + half * slope * 0.5,
            out,
            run + 0.15,
            0.52,
            depth,
            timber,
            -side * tilt,
          );
          part(
            at,
            y + half * slope * 0.5 + 0.5,
            out,
            run + 0.24,
            0.52,
            depth + 0.24,
            snow,
            -side * tilt,
          );
        }
        part(
          x,
          y - 0.12,
          out + depth * 0.5 - 0.48,
          half * 1.72,
          0.42,
          0.52,
          cedar,
        );
        part(
          x,
          y + half * slope * 0.45,
          out + depth * 0.5 - 0.48,
          0.32,
          half * slope,
          0.46,
          cedar,
        );
      }
      gable(t, awning, 2.88, 4.85, 6.22, 0.48);
      // A lower cross ridge intersects the main pitch before the apex.
      const inset = across(a) - mid;
      const lip = ridge - inset * pitch;
      const half = Math.min(7.5, w * 0.32, inset * 0.8);
      if (half > 2.8) {
        const rise = Math.min(half * 0.84, inset * pitch * 0.86);
        const depth = rise / pitch + 3;
        gable(t, lip - 0.12, 3.1 - depth * 0.5, half, depth, rise / half);
        attic(t, lip - 0.28, 2.38, half * 0.94, rise * 0.94, depth - 0.85);
        // Glazed dormer face, with the cheeks sunk into the main pitch.
        part(t, lip - 0.44, 1, half * 1.58, 1.34, 2.77, timber);
        const tall = Math.min(2.8, rise * 0.45);
        part(t, lip + tall * 0.5, 2.43, half * 0.87, tall, 0.15);
        if (lodge && w > 30 && inset > 7) {
          for (const side of [-1, 1]) {
            const x = t + side * w * 0.326;
            gable(x, lip + 0.48, -1.3, 3.2, 6, 0.78);
            attic(x, lip + 0.24, 1, 2.94, 2.31, 5);
            part(x, lip + 0.06, -0.2, 4.5, 1.54, 2.42, timber);
            part(x, lip + 0.84, 1.05, 2.55, 1.32, 0.15);
          }
        }
      }
      for (const side of [-1, 1]) {
        part(
          t + side * 3.7,
          (awning + porch) / 2,
          4.8,
          0.49,
          awning - porch,
          0.5,
          timber,
        );
        for (const offset of [3.7, deck / 2 - 0.36]) {
          const along = t + side * offset;
          const ground =
            height(a.x + dx * along - dz * 5.38, a.z + dz * along + dx * 5.38) -
            2;
          if (ground < porch - 0.4)
            part(
              along,
              (ground + porch - 0.4) / 2,
              5.38,
              0.95,
              porch - 0.4 - ground,
              0.95,
              masonry,
            );
          const top = porch + 1.8;
          if (ground < top)
            part(
              along,
              (ground + top) / 2,
              5.38,
              0.44,
              top - ground,
              0.45,
              timber,
            );
        }
        part(
          t + side * (deck / 4 + 1.75),
          porch + 1.91,
          5.38,
          deck / 2 - 3.5,
          0.16,
          0.47,
          snow,
        );
        part(
          t + side * (deck / 4 + 1.75),
          porch + 1.73,
          5.38,
          deck / 2 - 3.5,
          0.22,
          0.4,
          rail,
        );
      }
      // A timber gallery runs out to the gabled porch on either side.
      if (h > 12) {
        const level = plinth + h * 0.5;
        for (const side of [-1, 1]) {
          const length = (w - 11) * 0.5;
          if (length < 3) continue;
          const x = t + side * (5 + length * 0.5);
          part(x, level, 1.4, length, 0.65, 3, timber);
          part(x, level + 1.76, 2.7, length, 0.26, 0.36, cedar);
          part(x, level + 1.98, 2.7, length, 0.2, 0.42, snow);
          const n = Math.ceil(length / 1.72);
          for (let j = 0; j <= n; j++)
            part(
              x + length * (j / n - 0.5),
              level + 0.93,
              2.7,
              0.21,
              1.6,
              0.28,
              timber,
            );
        }
      }
      const center = mid - across(a);
      let span = 0,
        chimney;
      for (let i = 1; i < ends.length; i += 2) {
        const width = ends[i] - ends[i - 1];
        if (width < 1) continue;
        part(
          ends[i] - width / 2,
          ridge + 0.59,
          center,
          width,
          0.32,
          0.81,
          snow,
        );
        if (width > span) {
          span = width;
          chimney = ends[i] - width * 0.28;
        }
      }
      if (span > 7) {
        part(chimney, ridge + 1.3, center, 2.2, 5, 2.1, masonry);
        part(chimney, ridge + 3.93, center, 2.72, 0.44, 2.72, timber);
        part(chimney, ridge + 4.31, center, 2.84, 0.38, 2.84, snow);
      }
    }
  }
  function finish() {
    if (frames.length) {
      const box = mergeVertices(
        new T.BoxGeometry().deleteAttribute("normal").deleteAttribute("uv"),
      );
      trimBatches(group, frames, box, material(false, "WOODWORK"));
    }
    windows(group, glass, panes);
  }
  return { decorate, finish };
}

function windows(group, glass, panes) {
  if (panes.length) {
    const mesh = new T.InstancedMesh(windowFrame(), glass, panes.length);
    panes.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
}

function batch(group, pack, buildings, { material, glass }) {
  const shells = village(group, material(true)),
    { decorate, finish } = facades(group, pack.height, glass, material);
  const labels = [
    ...pack.lodges,
    ...pack.places.filter((l) => l.kind !== "peak"),
  ];
  for (const { path, height_m = 12, name } of buildings) {
    let x = 0,
      z = 0;
    for (const p of path) {
      x += p[0] / path.length;
      z += p[1] / path.length;
    }
    const within = (l, reach) =>
      (l.x - x) ** 2 + (l.z - z) ** 2 < reach * reach;
    const lodge = pack.lodges.some(
      (l) => (name && l.name === name) || within(l, 38),
    );
    const detail = lodge || labels.some((l) => within(l, 115));
    const building = shells.build(path, height_m, pack.height, detail);
    decorate(building, lodge, detail);
  }
  shells.finish();
  finish();
}

export function structures(scene, pack) {
  const group = new T.Group();
  scene.add(group);
  const { glass, material, update } = finishes(scene);
  const targets = pack.lodgeUrl && pack.buildings.filter((b) => b.model);
  const finishesForMap = { material, windows, glass, finishGLSL };
  batch(
    group,
    pack,
    targets ? pack.buildings.filter((b) => !b.model) : pack.buildings,
    finishesForMap,
  );
  if (targets) {
    const temporary = new T.Group();
    group.add(temporary);
    batch(temporary, pack, targets, finishesForMap);
    refresh.load = async (options) => {
      try {
        const { replace } = await import("./lodge-models.js");
        return await replace(
          temporary,
          pack.lodgeUrl,
          targets,
          options,
          finishesForMap,
        );
      } catch {
        // Optional geometry can be missing on a saved map.
        return false;
      }
    };
  }
  expectStreetlights(pack);
  return refresh;
  function refresh(state) {
    update(state);
    group.visible = state.layers.places;
  }
}
