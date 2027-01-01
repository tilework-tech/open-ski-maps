// Streams and ponds, drawn over the snow as ribbons of their own. Only pixels of
// water pay for the look of water, and its ripples move without the ground.
import * as T from "three";
import { BUNDLE, CELL, PIECE, ROW, SHALLOWS } from "./channels.js";
import { noiseGLSL } from "./noise.js";
import { EXAGGERATION } from "./pack.js";

/** Ripples fade out between these distances from the eye, in meters. */
const RIPPLES = [210, 310];
/** Milliseconds between two pictures of the ripples. */
const BEAT = 110;
/** How far a shore covers the land, in meters. */
const BANK = 6;
/** Banks and ice are gone where a pixel is this large, in meters. */
const BARE = 3;

/** Points along a piece. It has three across. */
const ALONG = 4;
/** Makes the geometry for some bundles of pieces. */
function patches() {
  const points = ALONG * 3,
    data = new Int8Array(BUNDLE * points * 4),
    index = [];
  for (let n = 0; n < BUNDLE; n++)
    for (let j = 0; j < ALONG; j++)
      for (let i = 0; i < 3; i++) {
        const a = n * points + j * 3 + i;
        data.set([i - 1, j, n, 0], a * 4);
        if (i < 2 && j < ALONG - 1)
          index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
  const spot = new T.BufferAttribute(data, 4),
    faces = new T.BufferAttribute(new Uint16Array(index), 1);
  return ({ first, bundles }) => {
    const g = new T.InstancedBufferGeometry(),
      starts = Float32Array.from(
        { length: bundles },
        (_, k) => (first + k) * BUNDLE,
      );
    g.setAttribute("spot", spot);
    g.setAttribute("first", new T.InstancedBufferAttribute(starts, 1));
    g.setIndex(faces);
    g.instanceCount = bundles;
    return g;
  };
}
/** A texture of whole numbers. */
function whole(data, width, format, type) {
  const size = format === T.RedIntegerFormat ? 1 : 4,
    texture = new T.DataTexture(
      data,
      width,
      data.length / width / size,
      format,
      type,
    );
  texture.needsUpdate = true;
  return texture;
}

/** Heights of the drawn ground at the corners of its mesh. */
function levels({ dem, size }) {
  const side = (size - 1) / 2 + 1,
    data = new Uint16Array(side * side);
  for (let j = 0, k = 0; j < side; j++)
    for (let i = 0, from = j * 2 * size; i < side; i++, from += 2)
      data[k++] = dem[from];
  return whole(data, side, T.RedIntegerFormat, T.UnsignedShortType);
}

const vertexShader = (pack, fine) => `
 uniform highp usampler2D levelMap,reliefMap;
 uniform mat4 sunView;
 uniform float focal,steepOn,layer;
 uniform highp isampler2D pieceMap;
 attribute vec4 spot;
 attribute float first;
 varying vec3 loc,eyeward;
 varying vec4 sunSpot;
 varying float side,part,slopeSun,clear;
 flat varying vec2 current;
 flat varying int kind;
 flat varying float reach;
 uniform vec3 toSun;
 #include <fog_pars_vertex>
 ${fine ? fine.riseGLSL : ""}
 float levelAt(ivec2 node){
  return (float(texelFetch(levelMap,clamp(node,ivec2(0),ivec2(${(pack.size - 1) / 2})),0).r)*${pack.demScale.toFixed(6)}-${pack.datum.toFixed(3)})*${EXAGGERATION.toFixed(2)};
 }
 // The size of a pixel at a place, in meters.
 float pixelAt(vec2 at){
  return distance(cameraPosition,vec3(at.x,levelAt(ivec2((at+${pack.radius}.)/${(2 * pack.spacing).toFixed(1)})),at.y))/focal;
 }
 vec2 aim(float angle){return vec2(cos(angle),sin(angle));}
 void main(){
  int piece=int(first)+int(spot.z);
  ivec2 from=ivec2(piece%${ROW}*2,piece/${ROW});
  vec4 ends=vec4(texelFetch(pieceMap,from,0)),rest=vec4(texelFetch(pieceMap,from+ivec2(1,0),0));
  kind=int(rest.z); reach=rest.w;
  if(kind==${PIECE.nothing}){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 a=ends.xy*.5,b=ends.zw*.5,at;
  float along=spot.y/${ALONG - 1}.;
  current=vec2(1.,0.);
  side=spot.x; part=0.;
  if(kind==${PIECE.lake}){
   // A triangle. One side of the patch closes to its third corner. Each of its own
   // sides has one point halfway, as that of its neighbor has.
   at=mix(mix(a,b,floor(along+.25)*.5+floor(along+.75)*.5),rest.xy*.5,spot.x*.5+.5);
   side=${SHALLOWS}.;
  }else{
   current=normalize(b-a);
   vec2 square=vec2(-current.y,current.x),
    turn=spot.y>0.&&spot.y<${ALONG - 1}.?square:aim((spot.y==0.?rest.x:rest.y)*${(Math.PI / 32767).toExponential(6)});
   // Every corner of a piece has to give the same answer here.
   if(layer>0.&&pixelAt((a+b)*.5)>${BARE}.){gl_Position=vec4(2.,2.,2.,1.);return;}
   at=mix(a,b,along);
   // Streams keep a few pixels from far away.
   float pixel=pixelAt(at);
   side*=kind==${PIECE.shore}?(side>0.?reach:${BANK}.):8.8+min(9.,1.3*pixel);
   float facing=dot(turn,square);
   at+=turn*side/(facing<0.?min(-.4,facing):max(.4,facing));
   // Pieces that meet agree to the last digit, or the snow would shine through.
   at=floor(at*16.+.5)/16.;
   part=kind==${PIECE.intoA}?1.-along:kind==${PIECE.intoB}?along:0.;
  }
  // The height on the same triangles as the drawn ground, and how they lean.
  vec2 spotted=(at+${pack.radius}.)/${(2 * pack.spacing).toFixed(1)},f=fract(spotted);
  ivec2 node=ivec2(floor(spotted));
  float nw=levelAt(node),ne=levelAt(node+ivec2(1,0)),sw=levelAt(node+ivec2(0,1)),se=levelAt(node+1);
  loc=vec3(at.x,f.x+f.y<1.
   ?nw*(1.-f.x-f.y)+ne*f.x+sw*f.y
   :se*(f.x+f.y-1.)+ne*(1.-f.y)+sw*(1.-f.x),at.y);
  slopeSun=max(0.,dot(normalize(vec3(nw+sw-ne-se,${4 * pack.spacing}.,nw+ne-sw-se)),toSun));
  ${fine ? "loc.y+=rise(at);" : ""}
  // Warnings about steep ground stay on top of a stream.
  uint flags=texelFetch(reliefMap,ivec2(clamp((at/${(2 * pack.radius).toFixed(1)}+.5)*${pack.size - 1}.+.5,0.,${pack.size - 1}.)),0).r;
  clear=(flags&15u)>0u?1.-steepOn:1.;
  sunSpot=sunView*vec4(loc,1.);
  eyeward=cameraPosition-loc;
  vec4 mvPosition=viewMatrix*vec4(loc,1.);
  // The ground bends a little between these points. Draw the ribbon at the same
  // place of the picture, but this much closer to the eye, so that it covers it.
  float far=length(mvPosition.xyz),nearer=3.+.0015*far${fine ? "+3.*surveyed(at)" : ""};
  mvPosition.xyz*=1.-min(.5,nearer/far);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
 }
`;

/** Where the water ends. Both the water and its ripples begin with this. */
const edgeGLSL = `
 vec2 p=loc.xz;
 float pixel=length(eyeward)/focal;
 float aa=clamp(pixel*.72,.018,5.),detail=1.-smoothstep(.2,1.2,pixel);
 float chips=bumps(p*.87)*detail,shelf=bumps(p*.28);
 bool lake=kind>=${PIECE.shore};
 // How far the land is from the water, negative inside it.
 float edge=lake
  ?.9*shelf+.45*chips-side
  :abs(side)-3.05-min(4.,pixel*.58)-1.9*bumps(p*.073)-1.54*shelf-.68*chips;
`;
const fragmentShader = (common, airGLSL) => `
 ${common}
 uniform sampler2DShadow sunDepth;
 uniform float brightness,layer;
 varying vec4 sunSpot;
 varying float part,slopeSun,clear;
 #include <common>
 #include <fog_pars_fragment>
 void main(){
  ${edgeGLSL}
  float farView=smoothstep(.5,7.,pixel);
  // Snow and ice along the bank, over the ground beside the water.
  float rim=(1.-smoothstep(.65,2.05+shelf+.5*chips,edge))*(1.-smoothstep(1.,${BARE}.,pixel));
  float wet=1.-smoothstep(-aa,aa,edge);
  // Slate with a cap of snow stands here and there along the bank.
  vec2 tile=p*.34,id=floor(tile);
  float seed=hash(id),stones=0.,cap=0.;
  if(detail>0.&&seed>.74&&layer==0.){
   vec2 rock=(fract(tile)-.5)*vec2(2.85,3.55);
   rock.x+=rock.y*(hash(id+9.)-.5);
   rock+=vec2(.15*chips,.23*shelf);
   float radius=.41+.34*hash(id+4.);
   float d=max(max(abs(rock.x),abs(rock.y)),dot(abs(rock),vec2(.71)))+chips*.32;
   cap=1.-smoothstep(0.,.13+aa,d-radius+.12+rock.y*.39);
   stones=detail*smoothstep(.74,.94,seed)*(1.-smoothstep(.35,1.55,abs(edge)))*(1.-smoothstep(radius-aa,radius+aa,d));
  }
  float alpha=max(mix(rim,1.,wet),stones);
  // Open water comes once more, over the ice and banks of a stream that it meets.
  if(layer>0.){alpha=smoothstep(.4,1.2,-edge);stones=0.;}
  if(lake&&kind!=${PIECE.lake})alpha*=1.-smoothstep(max(0.,reach-3.),reach,side);
  alpha*=(1.-smoothstep(.1,.8,part))*clear;
  if(alpha<.004)discard;
  vec3 at=sunSpot.xyz/sunSpot.w;
  bool lit=all(greaterThan(at,vec3(0.)))&&all(lessThan(at,vec3(1.)));
  float shadow=clamp(brightness*slopeSun*(lit?texture(sunDepth,vec3(at.xy,at.z-.0012)):1.),0.,1.);
  float sun=smoothstep(.01,.85,shadow)*.65+shadow*.35;
  bool night=styleId==3.;
  vec3 eye=normalize(eyeward),crust=mix(shade,snow,.24+.62*sun);
  float still=lake?1.:0.;
  float depth=smoothstep(0.,mix(3.,${SHALLOWS - 1}.,still),-edge);
  vec3 pool=mix(vec3(.20,.49,.52),mix(vec3(.075,.29,.37),vec3(.077,.265,.37),still),depth);
  pool*=.72+.32*sun+.19*bumps(p*.047)+.12*chips;
  float sheen=smoothstep(.1,.42,bumps(p*(lake?vec2(.29,1.32):vec2(1.8)))+.24*chips)*detail;
  float reflection=pow(max(0.,dot(reflect(-toSun,vec3(0.,1.,0.)),eye)),18.);
  pool+=haze*(.04+.22*pow(1.-abs(eye.y),3.)+(.24+.54*sheen)*reflection*(1.-cloudiness));
  pool+=mix(shade,snow,.55)*.09*sheen*(1.-.45*still);
  if(night)pool*=vec3(.57,.65,.92);
  // A dark cut under the lip, and broken ice.
  float shelfWidth=.65+still*1.7+shelf*.93+chips*.48;
  float ice=1.-smoothstep(.05,shelfWidth+aa+.25,abs(edge+.31+shelf*1.2+chips*.45));
  pool=mix(pool,crust*vec3(.78,.95,1.),ice*(.61+.3*still)*(1.-farView)*(1.-layer));
  vec3 lip=mix(crust*vec3(.41,.55,.68),crust*1.08,smoothstep(.05,.65,edge+chips*.38));
  vec3 tone=mix(lip,pool,wet/max(.001,mix(rim,1.,wet)));
  tone=mix(tone,mix(mix(woodsDark,shade,.34),crust*1.04,cap),stones);
  float elev=loc.y/${EXAGGERATION.toFixed(2)}+frame.y;
  ${airGLSL}
  gl_FragColor=vec4(pow(max(vec3(.012),tone),vec3(2.28))*.92,alpha);
  #include <fog_fragment>
 }
`;
// The moving part of the surface: light that two overlapping cycles carry along.
const ripplesGLSL = (common) => `
 ${common}
 varying float part,clear;
 uniform float flowTime;
 void main(){
  float near=1.-smoothstep(${RIPPLES[0]}.,${RIPPLES[1]}.,length(eyeward));
  if(near<=0.)discard;
  ${edgeGLSL}
  float within=smoothstep(.3,1.3,-edge)*near*detail*(1.-smoothstep(.1,.5,part))*clear;
  if(lake&&kind!=${PIECE.lake})within*=1.-smoothstep(max(0.,reach-3.),reach,side);
  if(within<=0.)discard;
  float phase=fract(flowTime*.23);
  vec2 run=lake?vec2(.24,.97)*.34:current*1.6,scale=lake?vec2(.29,1.32):vec2(1.8);
  float ripple=mix(bumps((p-run*phase)*scale),bumps((p-run*fract(phase+.5))*scale),
   smoothstep(.04,.46,abs(phase-.5)));
  float sheen=smoothstep(.2,.42,ripple+.24*chips);
  float reflection=pow(max(0.,dot(reflect(-toSun,vec3(0.,1.,0.)),normalize(eyeward))),18.);
  vec3 glint=haze*.5*reflection*(1.-cloudiness)+mix(shade,snow,.55)*.16;
  if(styleId==3.)glint*=vec3(.3,.36,.55);
  gl_FragColor=vec4(glint*sheen*within,1.);
 }
`;

/**
 * The water of a pack, from what \`shapeWater\` made. \`uniforms\` are those of the
 * ground, \`fine\` is its streamed survey or null, and \`air\` the haze over both.
 */
export function water(pack, made, { uniforms, fine, sun, pars, air }) {
  const { radius } = pack,
    heights = levels(pack),
    pieces = whole(made.pieces, 2 * ROW, T.RGBAIntegerFormat, T.ShortType),
    toSun = { value: new T.Vector3(0, 1, 0) },
    brightness = { value: 1 },
    time = { value: 0 },
    shared = {
      ...uniforms,
      ...(fine
        ? { liftMap: fine.uniforms.liftMap, disc: fine.uniforms.disc }
        : {}),
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      levelMap: { value: heights },
      pieceMap: { value: pieces },
      sunView: { value: sun.shadow.matrix },
      focal: { value: 1000 },
      toSun,
      brightness,
      flowTime: time,
    };
  const common = `
 ${noiseGLSL}
 ${pars}
 uniform float focal;
 uniform vec3 toSun;
 varying vec3 loc,eyeward;
 varying float side;
 flat varying vec2 current;
 flat varying int kind;
 flat varying float reach;
`;
  const vertex = vertexShader(pack, fine);
  // The layers share one program, because only a number differs.
  const surface = (layer) =>
    new T.ShaderMaterial({
      uniforms: { ...shared, layer: { value: layer } },
      vertexShader: vertex,
      fragmentShader: fragmentShader(common, air),
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      fog: true,
    });
  const shimmer = new T.ShaderMaterial({
    uniforms: { ...shared, layer: { value: 0 } },
    vertexShader: vertex,
    fragmentShader: ripplesGLSL(common),
    // Without `transparent`, they come before what rides over them.
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const materials = [surface(0), surface(1)],
    group = new T.Group(),
    ripples = new T.Group(),
    shape = patches(),
    repeated = [];
  group.name = "Water";
  ripples.name = "Ripples";
  ripples.visible = false;
  // Places with water, for a quick answer whether ripples can show.
  const { wet } = made,
    side = Math.sqrt(wet.length),
    cell = (v) =>
      Math.max(0, Math.min(side - 1, Math.floor((v + radius) / CELL)));
  const order = { ponds: [[0, 2]], shores: [[0, 3]], streams: [[0, 4], [1, 5]] }; // prettier-ignore
  for (const [name, layers] of Object.entries(order))
    for (const block of made.sets[name]) {
      const { low, high } = block,
        g = shape(block),
        middle = [0, 1].map((i) => (low[i] + high[i]) / 2);
      g.boundingSphere = new T.Sphere(
        new T.Vector3(
          middle[0],
          pack.height(
            ...middle.map((v) => Math.max(-radius, Math.min(radius, v))),
          ),
          middle[1],
        ),
        Math.hypot(high[0] - low[0], high[1] - low[1]) / 2 + 900,
      );
      for (const [layer, renderOrder] of layers) {
        const mesh = new T.Mesh(g, materials[layer]);
        mesh.renderOrder = renderOrder;
        if (layer) repeated.push(mesh);
        group.add(mesh);
      }
      const moving = new T.Mesh(g, shimmer);
      moving.renderOrder = -1;
      ripples.add(moving);
    }
  return {
    group,
    ripples,
    /** Light the water like the ground. Goes after the sun has moved. */
    light() {
      toSun.value.copy(sun.position).normalize();
      brightness.value = (sun.intensity / Math.PI) * sun.color.r;
    },
    /** Leave out what the shader would drop anyway, seen from this eye. */
    thin(eye) {
      for (const mesh of repeated) {
        const { center, radius } = mesh.geometry.boundingSphere;
        mesh.visible =
          eye.distanceTo(center) - radius < BARE * shared.focal.value;
      }
    },
    /** `focal` is how many pixels of the picture one unit has, one unit away. */
    fit: (focal) => (shared.focal.value = focal),
    /**
     * Move the ripples on. Returns whether they need a new picture, which is not
     * one of the ground. They rest in far views and where there is no water.
     */
    tick(clock, focus, range) {
      const close = range < RIPPLES[1] + 10;
      if (!close || clock - time.value * 1000 < BEAT) {
        ripples.visible &&= close;
        return false;
      }
      time.value = clock * 0.001;
      ripples.visible = false;
      for (
        let j = cell(focus.z - range);
        !ripples.visible && j <= cell(focus.z + range);
        j++
      )
        ripples.visible = wet
          .subarray(
            j * side + cell(focus.x - range),
            j * side + cell(focus.x + range) + 1,
          )
          .includes(1);
      return ripples.visible;
    },
    dispose() {
      heights.dispose();
      pieces.dispose();
      for (const material of [...materials, shimmer]) material.dispose();
      for (const { geometry } of group.children) geometry.dispose();
    },
  };
}
