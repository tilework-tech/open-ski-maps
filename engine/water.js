// Streams and ponds, drawn over the snow as ribbons of their own. Only pixels of
// water pay for the look of water, and its ripples move without the ground.
import * as T from "three";
import {
  BED,
  BUNDLE,
  CELL,
  FLOWING,
  PIECE,
  ROW,
  SHALLOWS,
} from "./channels.js";
import { LONG, riverCurrent } from "./streams.js";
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
/** The water of a lake lies at least this far below its shore, in meters. */
const SUNK = 1.1;
/** A shore is drawn no higher than this, also below steep ground. */
const SHORE_WALL = 5;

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
// Drawing a bundle costs 384 vertex invocations, even if none reach the
// screen. Each first index is just four bytes. Compact those indices while
// keeping the order within and between the overlapping layers.
function bundleBounds(pack, { pieces, texels }, start) {
  const box = new T.Box3(),
    point = new T.Vector3();
  const stride = 4 * texels;
  for (let i = start * stride; i < (start + BUNDLE) * stride; i += stride) {
    const kind = pieces[i + 6];
    if (!kind) break;
    const lake = kind === PIECE.lake;
    for (let k = 0; k < (lake ? 3 : 2); k++) {
      const x = pieces[i + 2 * k] * 0.5,
        z = pieces[i + 2 * k + 1] * 0.5;
      box.expandByPoint(
        point.set(
          x,
          lake && texels === 3 ? pieces[i + 8 + k] * 0.125 : pack.height(x, z),
          z,
        ),
      );
    }
  }
  // A 50 m river at the tightest miter reaches 109 m. Leave room for
  // uneven ground between samples and the streamed survey as well.
  return box.expandByScalar(155);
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

const vertexShader = (pack, fine, texels) => `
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
 ${texels > 2 ? "varying float ridge; varying vec4 bed; varying vec2 athwart; flat varying float look;" : ""}
 #include <fog_pars_vertex>
 ${fine ? fine.riseGLSL : ""}
 float levelAt(ivec2 node){
  return (float(texelFetch(levelMap,clamp(node,ivec2(0),ivec2(${(pack.size - 1) / 2})),0).r)*${pack.demScale.toFixed(6)}-${pack.datum.toFixed(3)})*${EXAGGERATION.toFixed(2)};
 }
 // The height on the same triangles as the drawn ground, from their corners.
 vec4 corners(vec2 at,out vec2 f){
  vec2 spotted=(at+${pack.radius}.)/${(2 * pack.spacing).toFixed(1)};
  ivec2 node=ivec2(floor(spotted));
  f=fract(spotted);
  return vec4(levelAt(node),levelAt(node+ivec2(1,0)),levelAt(node+ivec2(0,1)),levelAt(node+1));
 }
 float between(vec4 c,vec2 f){
  return f.x+f.y<1.
   ?c.x*(1.-f.x-f.y)+c.y*f.x+c.z*f.y
   :c.w*(f.x+f.y-1.)+c.y*(1.-f.y)+c.z*(1.-f.x);
 }
 // The size of a pixel at a place, in meters.
 float pixelAt(vec2 at){
  return distance(cameraPosition,vec3(at.x,levelAt(ivec2((at+${pack.radius}.)/${(2 * pack.spacing).toFixed(1)})),at.y))/focal;
 }
 vec2 aim(float angle){return vec2(cos(angle),sin(angle));}
 void main(){
  int piece=int(first)+int(spot.z);
  ivec2 from=ivec2(piece%${ROW}*${texels},piece/${ROW});
  vec4 ends=vec4(texelFetch(pieceMap,from,0)),rest=vec4(texelFetch(pieceMap,from+ivec2(1,0),0));
  kind=int(rest.z); reach=rest.w;
  if(kind==${PIECE.nothing}){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 a=ends.xy*.5,b=ends.zw*.5,at;
  float along=spot.y/${ALONG - 1}.;
  current=vec2(1.,0.);
  side=spot.x; part=0.;
  ${texels > 2 ? laid : ""}
  if(kind==${PIECE.lake}){
   // A triangle. One side of the patch closes to its third corner. Each of its own
   // sides has one point halfway, as that of its neighbor has.
   float down=floor(along+.25)*.5+floor(along+.75)*.5;
   at=mix(mix(a,b,down),rest.xy*.5,spot.x*.5+.5);
   ${texels > 2 ? "stands=mix(mix(more.x,more.y,down),more.z,spot.x*.5+.5)*.125;" : ""}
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
   side*=kind==${PIECE.shore}?(side>0.?reach:${BANK}.):${texels > 2 ? "1.25*bed.x+3.4" : "8.8"}+min(9.,1.3*pixel);
   float facing=dot(turn,square);
   ${texels > 2 ? "athwart=turn;" : ""}
   at+=turn*side/(facing<0.?min(-.4,facing):max(.4,facing));
   // Pieces that meet agree to the last digit, or the snow would shine through.
   at=floor(at*16.+.5)/16.;
   part=kind==${PIECE.intoA}?1.-along:kind==${PIECE.intoB}?along:0.;
  }
  ${
    texels > 2
      ? `if(look==${FLOWING}.&&kind>=${PIECE.shore})
   current=aim((kind==${PIECE.lake}?reach:more.w)*${(Math.PI / 32767).toExponential(6)});`
      : ""
  }
  // The height on the drawn ground, and how it leans.
  vec2 f;
  vec4 c=corners(at,f);
  float nw=c.x,ne=c.y,sw=c.z,se=c.w;
  loc=vec3(at.x,between(c,f),at.y);
  ${texels > 2 ? sunk : ""}
  slopeSun=max(0.,dot(normalize(vec3(nw+sw-ne-se,${4 * pack.spacing}.,nw+ne-sw-se)),toSun));
  ${fine ? "loc.y+=rise(at);" : ""}
  // Warnings about steep ground stay on top of a stream.
  uint flags=texelFetch(reliefMap,ivec2(clamp((at/${(2 * pack.radius).toFixed(1)}+.5)*${pack.size - 1}.+.5,0.,${pack.size - 1}.)),0).r;
  clear=(flags&15u)>0u?1.-steepOn:1.;
  sunSpot=sunView*vec4(loc,1.);
  eyeward=cameraPosition-loc;
  ${
    texels > 2
      ? `
  // Tangent of the horizon along the reflected bearing. Read the same
  // height grid as the bed, at the near and far walls of the valley.
  vec2 dir=-eyeward.xz/max(length(eyeward.xz),.001);
  vec2 cell=(at+${pack.radius}.)/${(2 * pack.spacing).toFixed(1)};
  dir/=${(2 * pack.spacing).toFixed(1)};
  ridge=max(0.,max((levelAt(ivec2(cell+dir*720.))-loc.y)/720.,
                    (levelAt(ivec2(cell+dir*2600.))-loc.y)/2600.));`
      : ""
  }
  vec4 mvPosition=viewMatrix*vec4(loc,1.);
  // The ground bends a little between these points. Draw the ribbon at the same
  // place of the picture, but this much closer to the eye, so that it covers it.
  float far=length(mvPosition.xyz),nearer=3.+.0015*far${fine ? "+3.*surveyed(at)" : ""};
  mvPosition.xyz*=1.-min(.5,nearer/far);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
 }
`;

/** What the shaders of water that tells its kind share. */
const told = `
 varying float ridge; varying vec4 bed;
 varying vec2 athwart;
 flat varying float look;
`;
/** What a piece of water that tells its kind is like, at a vertex. */
const laid = `
  vec4 more=vec4(texelFetch(pieceMap,from+ivec2(2,0),0));
  float stands=0.;
  // Half the width, how far the water lies below this point, and the ice.
  bed=vec4(${SHALLOWS}.,0.,0.,1.); athwart=vec2(0.,1.);
  look=kind==${PIECE.lake}?more.w:more.z;
  if(kind<${PIECE.shore}){
   vec2 deep=vec2(mod(more.z,256.),floor(more.z/256.)),ice=vec2(mod(more.w,256.),floor(more.w/256.));
   bed.xyz=vec3(mix(more.x,more.y,along)/${BED.width}.,mix(deep.x,deep.y,along)/${BED.depth}.,mix(ice.x,ice.y,along)/${BED.ice}.);
   // Small streams have smaller bays and ledges.
   bed.w=clamp(bed.x/3.,.22,1.4);
   look=${FLOWING}.;
  }else bed.z=look>=${FLOWING}.?0.:look/127.;
`;
/** How far the level water lies below this point of the ground. */
const sunk = `
  if(kind==${PIECE.lake})loc.y=stands;
  else if(kind==${PIECE.shore})
   bed.y=clamp(loc.y-mix(more.x,more.y,along)*.125,0.,${SHORE_WALL}.)+${SUNK};
  else{
   vec2 g;
   vec4 middle=corners(mix(a,b,along),g);
   bed.y=max(.2,loc.y-between(middle,g)+bed.y);
  }
`;

/**
 * Where the water ends. Both the water and its ripples begin with this. Water that
 * tells its kind lies level between its banks. The ribbon follows the ground, so
 * look down along the line of sight to where it meets the water.
 */
const edgeGLSL = (rich) => `
 float pixel=length(eyeward)/focal,over=side;
 vec2 p=loc.xz;
 ${
   rich
     ? `vec2 down=eyeward.xz/max(eyeward.y,.2*pixel*focal)*bed.y*(1.-smoothstep(1.,${BARE}.,pixel));
 p-=down; over-=dot(down,athwart);`
     : ""
 }
 float aa=clamp(pixel*.72,.018,5.),detail=1.-smoothstep(.2,1.2,pixel);
 float chips=${rich ? "soft" : "bumps"}(p*.87)*detail,shelf=${rich ? "soft" : "bumps"}(p*.28);
 bool lake=kind>=${PIECE.shore};
 // How far the land is from the water, negative inside it.
 ${
   rich
     ? `float small=bed.w,frayed=small*(.9*shelf+.45*chips);
 float most=bed.x*(1.+.34*soft(p*.073))+max(small,.55)*min(4.,pixel*.58);
 float edge=(lake?-over:abs(over)-most)+frayed;
 // The same at the top of the banks, straight below the eye.
 float brink=(lake?-side:abs(side)-most-.25)+frayed;
 // Snow bridges the stream here and there, and closes it where it is steep or high.
 float closed=lake?0.:mix(smoothstep(-.05,.05,bed.z*1.2-.6+.95*soft(p*.052)+.4*soft(p*.17)),bed.z,smoothstep(3.,9.,pixel));`
     : `float edge=lake
  ?.9*shelf+.45*chips-side
  :abs(side)-3.05-min(4.,pixel*.58)-1.9*bumps(p*.073)-1.54*shelf-.68*chips;`
 }
`;
/** Stones on the banks of streams that do not tell how wide they are. */
const slate = `
  // Slate with a cap of snow stands here and there along the bank.
  vec2 tile=p*.34,id=floor(tile);
  float seed=hash(id);
  if(detail>0.&&seed>.74&&layer==0.){
   vec2 rock=(fract(tile)-.5)*vec2(2.85,3.55);
   rock.x+=rock.y*(hash(id+9.)-.5);
   rock+=vec2(.15*chips,.23*shelf);
   float radius=.41+.34*hash(id+4.);
   float d=max(max(abs(rock.x),abs(rock.y)),dot(abs(rock),vec2(.71)))+chips*.32;
   cap=1.-smoothstep(0.,.13+aa,d-radius+.12+rock.y*.39);
   stones=detail*smoothstep(.74,.94,seed)*(1.-smoothstep(.35,1.55,abs(edge)))*(1.-smoothstep(radius-aa,radius+aa,d));
  }
`;
/** A dark cut under the lip of the bank, and broken ice. */
const lips = `
  float shelfWidth=.65+still*1.7+shelf*.93+chips*.48;
  float ice=1.-smoothstep(.05,shelfWidth+aa+.25,abs(edge+.31+shelf*1.2+chips*.45));
  pool=mix(pool,crust*vec3(.78,.95,1.),ice*(.61+.3*still)*(1.-farView)*(1.-layer));
  vec3 lip=mix(crust*vec3(.41,.55,.68),crust*1.08,smoothstep(.05,.65,edge+chips*.38));
`;
/** The same where the banks are drawn on their own. */
const ledge = `
  float ice=1.-smoothstep(.05,1.1+1.7*still+aa+shelf,abs(edge+.32+1.5*frayed));
  pool=mix(pool,crust*vec3(.76,.94,1.),ice*(.68+.24*still)*(1.-farView)*(1.-layer));
  vec3 lip=crust*mix(vec3(.5,.68,.8),vec3(1.05),smoothstep(.05,.6,edge));
`;
/** Where a stream runs below the snow, only a dent shows. */
const bridged = `
  alpha*=(1.-closed)*mix(1.,clamp(bed.x/1.7,.38,1.),farView);
  float dent=layer>0.||lake?0.:.75*closed*(1.-smoothstep(.2,1.,abs(side)/(bed.x+1.1+min(4.,pixel))))*(1.-smoothstep(.7,.95,bed.z));
  float hollow=dent/max(.001,max(alpha,dent));
  alpha=max(alpha,dent);
`;
/** Ice and blown snow on a lake. High ones are white, with some bare ice. */
const rime = `
  if(still>0. && bed.z>.1){
  float sheet=smoothstep(-.14,.14,bed.z*1.35-.8+.8*soft(p*.011)+.32*soft(p*.043));
  pool=mix(pool,crust*mix(vec3(.5,.7,.81),vec3(.83,.92,1.),smoothstep(-.2,.3,soft(p*vec2(.021,.052))+.4*soft(p*.13))),sheet);
  }
`;
/** The bank across the water: snow above, its shade, and ice at the waterline. */
const banks = `
  float below=clamp(-brink/max(.05,max(edge,0.)-brink),0.,1.);
  vec3 bank=mix(vec3(1.05,1.06,1.08),vec3(.34,.5,.64),smoothstep(0.,.85,below));
  bank*=1.-.22*below*sign(lake?-1.:side)*dot(athwart,toSun.xz);
  tone=mix(tone,crust*mix(bank,vec3(.55,.74,.85),smoothstep(.82,.9,below)),cut*(1.-wet));
  tone=mix(tone,crust*mix(vec3(.36,.59,.76),vec3(.72,.87,.97),.45+1.1*soft(p*.21)),hollow);
`;
// The two slopes of the existing wind-wave texture, at different wavelengths.
// Advection stays in world meters, including where the river turns.
const waves = `
 uniform mediump sampler2DArray grainMap;
 uniform float shaped;
 vec3 waveNormal(vec2 p,vec2 drift,float still){
  vec2 a=texture(grainMap,vec3((p-drift)/26.,0.)).rg-.50196;
  vec2 b=texture(grainMap,vec3((p-drift*.63).yx/11.,0.)).gr-.50196;
  vec2 tilt=(a+.63*b)*mix(.45,.18,still)*shaped;
  return normalize(vec3(tilt.x,1.,tilt.y));
 }
`;
// In the palette of the ground, with the sun and the reflected sky in the
// direction of the tilted normal. The ice and snow go over both.
const optics = `
  vec3 normal=waveNormal(p,vec2(0.),still);
  vec3 ray=reflect(-eye,normal);
  float fresnel=.02+.98*pow(1.-clamp(dot(eye,normal),0.,1.),5.);
  vec3 horizon=mix(distant*.88,mix(haze,mid,smoothstep(.12,.6,ray.y)),smoothstep(ridge-.012,ridge+.012,ray.y));
  vec3 pool=mix(vec3(.064,.225,.395),vec3(.19,.70,.70),exp2(-depth*4.2));
  pool*=.76+.36*sun+.25*shelf+.52*normal.z;
  if(night)pool*=vec3(.35,.48,.74);
  pool=sqrt(mix(pool*pool,horizon*horizon,fresnel));
  pool+=snow*pow(max(0.,dot(ray,toSun)),480.)*sun*(1.-cloudiness);
`;
const fragmentShader = (common, airGLSL, rich) => `
 ${common}
 ${rich ? waves : ""}
 uniform sampler2DShadow sunDepth;
 uniform float brightness,layer;
 varying vec4 sunSpot;
 varying float part,slopeSun,clear;
 #include <common>
 #include <fog_pars_fragment>
 void main(){
  ${edgeGLSL(rich)}
  float farView=smoothstep(.5,7.,pixel);
  // Snow and ice along the bank, over the ground beside the water.
  ${
    rich
      ? `float rim=(1.-smoothstep(.3,1.+small*(1.05+shelf+.5*chips),brink))*(1.-smoothstep(1.,${BARE}.,pixel));
  // What lies between the banks is water, or the far bank above it.
  float cut=1.-smoothstep(-aa,aa,brink),wet=cut*(1.-smoothstep(-aa,aa,edge));`
      : `float rim=(1.-smoothstep(.65,2.05+shelf+.5*chips,edge))*(1.-smoothstep(1.,${BARE}.,pixel));
  float wet=1.-smoothstep(-aa,aa,edge),cut=wet;`
  }
  float stones=0.,cap=0.;
  ${rich ? "" : slate}
  float alpha=max(mix(rim,1.,cut),stones);
  // Open water comes once more, over the ice and banks of a stream that it meets.
  if(layer>0.){alpha=${rich ? "cut*smoothstep(.15,.45,-edge/max(.5,min(3.,bed.x)))" : "smoothstep(.4,1.2,-edge)"};stones=0.;}
  ${rich ? bridged : ""}
  if(lake&&kind!=${PIECE.lake})alpha*=1.-smoothstep(max(0.,reach-3.),reach,side);
  alpha*=(1.-smoothstep(.1,.8,part))*clear;
  if(alpha<.004)discard;
  vec3 at=sunSpot.xyz/sunSpot.w;
  bool lit=all(greaterThan(at,vec3(0.)))&&all(lessThan(at,vec3(1.)));
  float shadow=clamp(brightness*slopeSun*(lit?texture(sunDepth,vec3(at.xy,at.z-.0012)):1.),0.,1.);
  float sun=smoothstep(.01,.85,shadow)*.65+shadow*.35;
  bool night=styleId==3.;
  vec3 eye=normalize(eyeward),crust=mix(shade,snow,.24+.62*sun);
  float still=lake${rich ? `&&look<${FLOWING}.` : ""}?1.:0.;
  float depth=smoothstep(0.,mix(${rich ? "min(3.,.35+.8*bed.x)" : "3."},${SHALLOWS - 1}.,still),-edge);
  ${
    rich
      ? optics
      : `  vec3 pool=mix(vec3(.20,.49,.52),mix(vec3(.075,.29,.37),vec3(.077,.265,.37),still),depth);
  pool*=.72+.32*sun+.19*bumps(p*.047)+.12*chips;
  float sheen=smoothstep(.1,.42,bumps(p*(lake?vec2(.29,1.32):vec2(1.8)))+.24*chips)*detail;
  float reflection=pow(max(0.,dot(reflect(-toSun,vec3(0.,1.,0.)),eye)),18.);
  pool+=haze*(.04+.22*pow(1.-abs(eye.y),3.)+(.24+.54*sheen)*reflection*(1.-cloudiness));
  pool+=mix(shade,snow,.55)*.09*sheen*(1.-.45*still);
  if(night)pool*=vec3(.57,.65,.92);
`
  }
  ${rich ? rime : ""}
  vec3 tone=pool;
  ${rich ? `if(kind!=${PIECE.lake}){` : ""}
  ${rich ? ledge : lips}
  tone=mix(lip,pool,wet/max(.001,mix(rim,1.,cut)));
  ${rich ? banks + "}" : ""}
  ${rich ? "" : "tone=mix(tone,mix(mix(woodsDark,shade,.34),crust*1.04,cap),stones);"}
  float elev=loc.y/${EXAGGERATION.toFixed(2)}+frame.y;
  ${airGLSL}
  gl_FragColor=vec4(pow(max(vec3(.012),tone),vec3(2.28))*.92,alpha);
  #include <fog_fragment>
 }
`;
// The moving part of the surface: light that two overlapping cycles carry along.
const ripplesGLSL = (common, rich) => `
 ${common}
 ${rich ? waves : ""}
 varying float part,clear;
 uniform float flowTime;
 void main(){
  float near=1.-smoothstep(${RIPPLES[0]}.,${RIPPLES[1]}.,length(eyeward));
  if(near<=0.)discard;
  ${edgeGLSL(rich)}
  float within=smoothstep(.3,1.3,-edge)*near*detail*(1.-smoothstep(.1,.5,part))*clear;
  if(lake&&kind!=${PIECE.lake})within*=1.-smoothstep(max(0.,reach-3.),reach,side);
  ${rich ? `within=(lake?within*(1.-smoothstep(.3,.6,bed.z)):smoothstep(.1,.5,-edge/max(.5,min(3.,bed.x)))*near*detail*(1.-smoothstep(.1,.5,part))*clear*(1.-closed))*step(brink,0.);` : ""}
  if(within<=0.)discard;
  ${
    rich
      ? `
  float still=lake&&look<${FLOWING}.?1.:0.;
  vec2 drift=mix(current*1.15,vec2(.09,.28),still)*flowTime;
  vec3 ray=reflect(-normalize(eyeward),waveNormal(p,drift,still));
  float sheen=smoothstep(.012,.095,ray.y-normalize(eyeward).y);
  vec3 glint=haze*(.072+.45*pow(max(0.,dot(ray,toSun)),320.)*(1.-cloudiness));
  `
      : `  float phase=fract(flowTime*.23);
  vec2 run=lake?vec2(.24,.97)*.34:current*1.6,scale=lake?vec2(.29,1.32):vec2(1.8);
  float ripple=mix(bumps((p-run*phase)*scale),bumps((p-run*fract(phase+.5))*scale),
   smoothstep(.04,.46,abs(phase-.5)));
  float sheen=smoothstep(.2,.42,ripple+.24*chips);
  float reflection=pow(max(0.,dot(reflect(-toSun,vec3(0.,1.,0.)),normalize(eyeward))),18.);
  vec3 glint=haze*.5*reflection*(1.-cloudiness)+mix(shade,snow,.55)*.16;
  if(styleId==3.)glint*=vec3(.3,.36,.55);
`
  }
  gl_FragColor=vec4(glint*sheen*within,1.);
 }
`;

/**
 * The water of a pack, from what \`shapeWater\` made. \`uniforms\` are those of the
 * ground, \`fine\` is its streamed survey or null, and \`air\` the haze over both.
 */
export function water(pack, made, { uniforms, fine, sun, pars, air }) {
  // Outlined rivers lose their centerlines when the channel is clipped.
  // A triangle has no reach and a shore has a spare last component.
  if (made.texels > 2 && made.sets.ponds.length) {
    let angle;
    const data = made.pieces;
    for (let i = 0; i < data.length; i += 12) {
      const triangle = data[i + 6] === PIECE.lake;
      if (!triangle && data[i + 6] !== PIECE.shore) continue;
      if (data[i + (triangle ? 11 : 10)] !== FLOWING) continue;
      angle ??= riverCurrent(pack);
      const x = (data[i] + data[i + 2]) / 4,
        z = (data[i + 1] + data[i + 3]) / 4;
      const bearing = angle(x, z);
      data[i + (triangle ? 7 : 11)] = Math.round(
        ((bearing ?? 0) * 32767) / Math.PI,
      );
    }
  }
  const { radius } = pack,
    rich = made.texels > 2,
    heights = levels(pack),
    pieces = whole(
      made.pieces,
      made.texels * ROW,
      T.RGBAIntegerFormat,
      T.ShortType,
    ),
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
 ${rich ? told : ""}
`;
  const vertex = vertexShader(pack, fine, made.texels);
  // The layers share one program, because only a number differs.
  const surface = (layer) =>
    new T.ShaderMaterial({
      uniforms: { ...shared, layer: { value: layer } },
      vertexShader: vertex,
      fragmentShader: fragmentShader(common, air, rich),
      transparent: true,
      forceSinglePass: rich,
      depthWrite: false,
      side: T.DoubleSide,
      fog: true,
    });
  const shimmer = new T.ShaderMaterial({
    uniforms: { ...shared, layer: { value: 0 } },
    vertexShader: vertex,
    fragmentShader: ripplesGLSL(common, rich),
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
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4(),
    bounds = new T.Box3();
  function inView(camera) {
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    const { pieces: data, texels } = made;
    for (let i = 0; i < data.length; i += texels * 4) {
      const kind = data[i + 6],
        pond = kind === PIECE.lake;
      if (!kind || kind === PIECE.shore) continue;
      if (
        rich &&
        pond &&
        data[i + 11] < FLOWING &&
        data[i + 11] >= 0.6 * BED.ice
      )
        continue;
      const pad = pond
        ? 0
        : rich
          ? Math.max(data[i + 8], data[i + 9]) / BED.width + 2
          : 6;
      const x = data[i] * 0.5,
        z = data[i + 1] * 0.5;
      if (
        !pond &&
        (Math.abs(camera.position.x - x) > RIPPLES[1] + pad + LONG ||
          Math.abs(camera.position.z - z) > RIPPLES[1] + pad + LONG)
      )
        continue;
      bounds.makeEmpty();
      for (let k = 0; k < (pond ? 3 : 2); k++) {
        const x = data[i + 2 * k] * 0.5,
          z = data[i + 2 * k + 1] * 0.5;
        const y = rich && pond ? data[i + 8 + k] * 0.125 : pack.height(x, z);
        bounds.min.min(point.set(x - pad, y - 5, z - pad));
        bounds.max.max(point.set(x + pad, y + 5, z + pad));
      }
      if (
        bounds.distanceToPoint(camera.position) < RIPPLES[1] &&
        frustum.intersectsBox(bounds)
      )
        return true;
    }
    return false;
  }
  const point = new T.Vector3(),
    blocks = [];
  let view;
  const seen = new T.Matrix4();
  // A wet cell can be behind a ridge or under ice. Ask once when the
  // picture changes. Never wait for a result or read pixels back.
  let gl, visible, checked;
  const queries = [];
  function reset() {
    for (const query of queries) gl.deleteQuery(query);
    queries.length = 0;
    visible = checked = undefined;
  }
  function watch(mesh) {
    let measuring = false;
    mesh.onBeforeRender = (renderer) => {
      if (checked !== undefined || measuring) return;
      gl = renderer.getContext();
      const query = gl.createQuery();
      if (!query) return;
      queries.push(query);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, query);
      measuring = true;
    };
    mesh.onAfterRender = () => {
      if (measuring) gl.endQuery(gl.ANY_SAMPLES_PASSED);
      measuring = false;
    };
  }
  function shows() {
    if (checked !== undefined) return checked;
    if (!queries.length) return true;
    if (
      queries.some((q) => !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))
    )
      return false;
    checked = queries.some((q) => gl.getQueryParameter(q, gl.QUERY_RESULT));
    for (const query of queries) gl.deleteQuery(query);
    queries.length = 0;
    return checked;
  }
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
      blocks.push({
        g,
        first: block.first,
        boxes: Array.from(g.attributes.first.array, (start) =>
          bundleBounds(pack, made, start),
        ),
      });
      const moving = new T.Mesh(g, shimmer);
      watch(moving);
      moving.renderOrder = -1;
      ripples.add(moving);
    }
  return {
    group,
    ripples,
    /** Light the water like the ground. Goes after the sun has moved. */
    light() {
      brightness.value = (sun.intensity / Math.PI) * sun.color.r;
    },
    /** Leave out what the shader would drop anyway, seen from this eye. */
    thin(eye) {
      reset();
      if (view) {
        frustum.setFromProjectionMatrix(
          matrix.multiplyMatrices(
            view.projectionMatrix,
            view.matrixWorldInverse,
          ),
        );
        for (const { g, first, boxes } of blocks) {
          const starts = g.attributes.first;
          let n = 0,
            changed = false;
          for (let k = 0; k < boxes.length; k++)
            if (frustum.intersectsBox(boxes[k])) {
              const start = (first + k) * BUNDLE;
              if (starts.array[n] !== start) {
                starts.array[n] = start;
                changed = true;
              }
              n++;
            }
          g.instanceCount = n;
          if (changed) starts.needsUpdate = true;
        }
      }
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
    tick(clock, focus, range, camera) {
      if (camera && !seen.equals(camera.matrixWorld)) {
        reset();
        seen.copy(camera.matrixWorld);
      }
      view = camera;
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
      if (ripples.visible && camera) {
        visible ??= inView(camera);
        ripples.visible = visible && shows();
      }
      return ripples.visible;
    },
    dispose() {
      reset();
      heights.dispose();
      pieces.dispose();
      for (const material of [...materials, shimmer]) material.dispose();
      for (const { geometry } of group.children) geometry.dispose();
    },
  };
}

// Reproject the rendered valley about each level triangle. At view depth D
// the reflected ray is a straight line in 1/D. Two depth reads refine the
// intersection. Off screen and on the back of a ridge the horizon takes over.
export function reflections(water, target, portion) {
  if (water.texels !== 3 || !water.sets.ponds.length) return;
  const scene = new T.Scene(),
    p = water.pieces;
  const material = new T.ShaderMaterial({
    uniforms: {
      picture: { value: target.texture },
      mirrorDepth: { value: target.depthTexture },
      portion,
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
   varying vec3 incident;
   varying float openWater;
   attribute float strength;
   void main(){
     vec3 point=position*vec3(.5,.125,.5);
     incident=point-cameraPosition;
     vec4 camera=viewMatrix*vec4(point,1.);
     openWater=strength/127.;
     camera.xyz*=1.-min(.5,3./length(camera.xyz)+.0015);
     gl_Position=projectionMatrix*camera;
   }`,
    fragmentShader: `
   varying vec3 incident;
   varying float openWater;
   uniform sampler2D picture;
   uniform highp sampler2D mirrorDepth;
   uniform vec4 portion;
   uniform mat4 projectionMatrix;
   float rangeAt(vec2 uv){
    float z=texture2D(mirrorDepth,clamp(uv*portion.xy,vec2(0.),portion.zw)).r;
    return projectionMatrix[3].z/(2.*z-1.+projectionMatrix[2].z);
   }
   void main(){
    float d=length(incident),angle=-incident.y/d;
    float weight=openWater*(1.-smoothstep(450.,1150.,d))*smoothstep(.0,.05,angle)*(1.-smoothstep(.24,.48,angle));
    if(weight<=0.)discard;
    vec3 eye=mat3(viewMatrix)*incident;
    vec3 reflected=mat3(viewMatrix)*(incident*vec3(1.,-1.,1.));
    vec2 scale=.5*vec2(projectionMatrix[0].x,projectionMatrix[1].y);
    vec2 base=.5+scale*eye.xy/(-eye.z);
    vec2 shift=.5+scale*reflected.xy/max(.001,-reflected.z)-base;
    vec2 hit=base+shift*.62;
    float z=rangeAt(hit);
    hit=base+shift*(1.+eye.z/max(-eye.z,z));
    z=rangeAt(hit);
    hit=base+shift*(1.+eye.z/max(-eye.z,z));
    vec2 edge=min(hit,1.-hit);
    weight*=smoothstep(0.,.09,min(edge.x,edge.y))*smoothstep(1.,1.12,z/(-eye.z));
    vec2 positionXZ=incident.xz+cameraPosition.xz;
    float ripple=sin(dot(positionXZ,vec2(.78,2.9))+3.*sin(positionXZ.x*.48+positionXZ.y*1.2));
    hit.y+=ripple*.003;
    vec3 color=texture2D(picture,hit*portion.xy).rgb;
    gl_FragColor=vec4(color,weight*pow(1.-angle,4.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  });
  const tiles = new Map();
  for (const block of water.sets.ponds) {
    const end = (block.first + block.bundles) * BUNDLE * 12;
    for (let i = block.first * BUNDLE * 12; i < end; i += 12) {
      if (p[i + 6] !== PIECE.lake) continue;
      const look = p[i + 11],
        strength =
          look === FLOWING ? 1 : 1 - T.MathUtils.smoothstep(look, 15, 60);
      if (!strength) continue;
      const rise =
        Math.max(p[i + 8], p[i + 9], p[i + 10]) -
        Math.min(p[i + 8], p[i + 9], p[i + 10]);
      const span = Math.max(
        Math.hypot(p[i] - p[i + 2], p[i + 1] - p[i + 3]),
        Math.hypot(p[i] - p[i + 4], p[i + 1] - p[i + 5]),
      );
      const level =
        strength * (1 - T.MathUtils.smoothstep(rise / (4 * span), 0.025, 0.09));
      if (!level) continue;
      const key = Math.floor(p[i] / 800) * 256 + Math.floor(p[i + 1] / 800);
      if (!tiles.has(key)) tiles.set(key, []);
      const tile = tiles.get(key);
      for (let k = 0; k < 3; k++)
        tile.push(p[i + 2 * k], p[i + 8 + k], p[i + 2 * k + 1], level * 127);
    }
  }
  for (const tile of tiles.values()) {
    const geometry = new T.BufferGeometry(),
      data = new T.InterleavedBuffer(new Int16Array(tile), 4);
    geometry.setAttribute(
      "position",
      new T.InterleavedBufferAttribute(data, 3, 0),
    );
    geometry.setAttribute(
      "strength",
      new T.InterleavedBufferAttribute(data, 1, 3),
    );
    geometry.computeBoundingSphere();
    geometry.boundingSphere.center.multiply(new T.Vector3(0.5, 0.125, 0.5));
    geometry.boundingSphere.radius *= 0.5;
    scene.add(new T.Mesh(geometry, material));
  }
  scene.onBeforeRender = (_, __, camera) => {
    for (const mesh of scene.children) {
      const { center, radius } = mesh.geometry.boundingSphere;
      mesh.visible = center.distanceTo(camera.position) < 1150 + radius;
    }
  };
  return scene;
}
