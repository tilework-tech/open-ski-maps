import * as T from "three";

// Index the vectors instead of building a second copy of the terrain. The
// same fragment covers snow and water, even while survey tiles are moving.
const CELL = 64,
  MARGIN = 16,
  WIDTH = 1024;
export function downhill(path, height) {
  return height(...path[0]) < height(...path.at(-1)) ? path.toReversed() : path;
}

// Each texel holds either a cell header (offset, counts and lake winding) or
// both ends of a line. Keep the half-meter coordinates exact in both tests
// for crossings. An off-grid origin avoids rays lying along a shoreline.
function index(pack, side, origin) {
  const cells = Array(side * side),
    winding = new Int16Array(side * side);
  const cell = (x) => Math.floor((x - origin) / CELL);
  let entries = cells.length;
  function edge(a, b, lake) {
    if (a[0] === b[0] && a[1] === b[1]) return;

    const [x, z] = a,
      dx = b[0] - x,
      dz = b[1] - z;
    const bottom = Math.max(0, cell(Math.min(z, b[1]) - MARGIN)),
      top = Math.min(side - 1, cell(Math.max(z, b[1]) + MARGIN));
    for (let j = bottom; j <= top; j++) {
      const y = origin + j * CELL;
      // At the center of each cell count crossings of a ray to the right.
      if (
        lake &&
        y + CELL / 2 >= Math.min(z, b[1]) &&
        y + CELL / 2 < Math.max(z, b[1])
      ) {
        const end = Math.min(
          side,
          Math.ceil((x + (dx * (y + CELL / 2 - z)) / dz - origin) / CELL - 0.5),
        );
        for (let i = 0; i < end; i++) winding[j * side + i] += Math.sign(dz);
      }
      const at = (h) => x + dx * Math.max(0, Math.min(1, (h - z) / dz));
      const left = dz ? at(y - MARGIN) : x,
        right = dz ? at(y + CELL + MARGIN) : b[0];
      const first = Math.max(0, cell(Math.min(left, right) - MARGIN)),
        last = Math.min(side - 1, cell(Math.max(left, right) + MARGIN));
      for (let i = first; i <= last; i++) {
        const list = (cells[j * side + i] ??= { streams: [], banks: [] });
        (lake ? list.banks : list.streams).push(a, b);
        entries++;
      }
    }
  }
  for (const feature of pack.water) {
    const { lake, path } = feature;
    if (path.length < 2) continue;
    const points = (lake ? path : downhill(path, pack.height)).map(([x, z]) => [
      Math.round(x * 2) / 2,
      Math.round(z * 2) / 2,
    ]);
    // Align rings so two entries for a pond still fill it.
    if (lake) {
      let area = 0,
        prev = points.at(-1);
      for (const next of points) {
        area += prev[0] * next[1] - prev[1] * next[0];
        prev = next;
      }
      if (area < 0) points.reverse();
    }
    for (let k = 1; k < points.length; k++)
      edge(points[k - 1], points[k], lake);
    if (lake) edge(points.at(-1), points[0], true);
  }
  const rows = Math.ceil(entries / WIDTH),
    data = new Uint16Array(WIDTH * rows * 4);
  let offset = cells.length;
  for (let i = 0; i < cells.length; i++) {
    const list = cells[i];
    // The low 24 bits address the segment list. The high byte stores
    // the signed number of rings covering the center, including repeats.
    data[i * 4 + 1] = winding[i] << 8;
    if (!list) continue;
    data[i * 4] = offset;
    data[i * 4 + 1] |= offset >>> 16;
    data[i * 4 + 2] = list.streams.length / 2;
    data[i * 4 + 3] = list.banks.length / 2;
    for (const points of [list.streams, list.banks]) {
      for (const [x, z] of points) {
        data[offset * 4] = x * 2 + 32768;
        data[offset * 4 + 1] = z * 2 + 32768;
        offset += 0.5;
      }
    }
  }
  const texture = new T.DataTexture(
    data,
    WIDTH,
    rows,
    T.RGBAIntegerFormat,
    T.UnsignedShortType,
  );
  texture.needsUpdate = true;
  return texture;
}

export function water(pack) {
  const origin = -pack.radius - 0.125,
    side = Math.ceil((pack.radius - origin) / CELL);
  const texture = index(pack, side, origin),
    time = { value: 0 };
  return {
    uniforms: {
      waterLines: { value: texture },
      waterGrid: { value: new T.Vector2(origin, side) },
      flowTime: time,
    },
    // The ground is cached between camera moves. Refresh it at a modest rate
    // only when the ripples resolve and there is water near the focal point.
    tick(clock, focus, range) {
      if (range > 320 || clock - time.value * 1000 < 110) return false;
      time.value = clock * 0.001;
      const data = texture.image.data;
      const cell = (x) => Math.floor((x - origin) / CELL);
      for (
        let j = Math.max(0, cell(focus.z - range));
        j <= Math.min(side - 1, cell(focus.z + range));
        j++
      )
        for (
          let i = Math.max(0, cell(focus.x - range));
          i <= Math.min(side - 1, cell(focus.x + range));
          i++
        ) {
          const k = (j * side + i) * 4;
          if (data[k + 2] || data[k + 3] || data[k + 1] >= 256) return true;
        }
      return false;
    },
    dispose: () => texture.dispose(),
  };
}

export const waterParsGLSL = `
 uniform highp usampler2D waterLines;
 uniform vec2 waterGrid;
 uniform float flowTime;
 ivec4 waterRecord(int i){
  return ivec4(texelFetch(waterLines,ivec2(i%${WIDTH},i/${WIDTH}),0));
 }
 float cross2(vec2 a,vec2 b){return a.x*b.y-a.y*b.x;}
 vec3 waterTone(vec3 ground, vec2 p,float pixel, float sun, vec3 toSun, vec3 sight){
  vec3 eye=normalize(sight);
  ivec2 cell=ivec2(floor((p-waterGrid.x)/${CELL}.));
  ivec4 entry=waterRecord(cell.x+cell.y*int(waterGrid.y));
  if(entry.z+entry.w==0 && entry.y<256)return ground;
  int start=entry.x+65536*(entry.y%256);
  int winding=(entry.y+32768)%65536/256-128;
  int count=entry.z+entry.w;
  vec2 center=waterGrid.x+(vec2(cell)+.5)*${CELL}.;
  float channel=256.,bank=256.;
  vec2 current=vec2(1.,0.);
  for(int i=0;i<count;i++){
   vec4 ends=(vec4(waterRecord(start+i))-32768.)*.5;
   vec2 a=ends.xy,b=ends.zw,v=b-a,q=p-a;
   vec2 off=q-v*clamp(dot(v,q)/dot(v,v),0.,1.);
   float d=dot(off,off);
   if(i<entry.z){
    if(d<channel){channel=d;current=v;}
   }else{
    bank=min(bank,d);
    // Follow the short ray from the center, counting entries and exits.
    if((cross2(p-center,a-center)>0.)!=(cross2(p-center,b-center)>0.)){
     float side=cross2(v,center-a);
     bool from=side>0. || (side==0. && v.y<0.);
     winding+=int(cross2(v,q)>0.)-int(from);
    }
   }
  }
  float aa=clamp(pixel*.72,.018,5.);
  float farView=smoothstep(.5,7.,pixel);
  float width=3.05+min(4.,pixel*.58);
  float shore=sqrt(bank)*(winding!=0?-1.:1.);
  float stream=sqrt(channel)-width;
  if(min(shore,stream)>3.6+aa)return ground;
  float detail=1.-smoothstep(.2,1.2,pixel);
  float chips=bumps(p*.87)*detail, shelf=bumps(p*.28);
  stream-=1.9*bumps(p*.073)+1.54*shelf+.68*chips;
  shore+=.9*shelf+.45*chips;
  float edge=min(stream,shore);
  float lake=smoothstep(-1.,2.,stream-shore);
  float depth=smoothstep(0.,mix(3.,12.,lake),-edge);
  vec2 dir=mix(normalize(current),vec2(.24,.97),lake);
  // Advect the surface in two overlapping cycles. World coordinates
  // keep wave crests together where two reaches of a channel meet.
  float phase=fract(flowTime*.23);
  vec2 run=dir*mix(1.6,.34,lake)*(1.-smoothstep(210.,310.,length(sight)));
  vec2 scale=mix(vec2(1.8),vec2(.29,1.32),lake);
  float ripple=mix(bumps((p-run*phase)*scale),bumps((p-run*fract(phase+.5))*scale),
    smoothstep(.04,.46,abs(phase-.5)));
  float sheen=smoothstep(.23,.42,ripple+.24*chips)*detail;
  float reflection=pow(max(0.,dot(reflect(-toSun,vec3(0.,1.,0.)),eye)),18.);
  vec3 deep=mix(vec3(.075,.29,.37),vec3(.077,.265,.37),lake);
  vec3 pool=mix(vec3(.20,.49,.52),deep,depth);
  pool*=.72+.32*sun+.19*bumps(p*.047)+.12*chips;
  pool+=haze*(.04+.22*pow(1.-abs(eye.y),3.)+(.24+.54*sheen)*reflection*(1.-cloudiness));
  pool+=mix(shade,snow,.55)*((.14*sheen+.055*ripple*detail)*(1.-.45*lake));
  if(styleId==3.)pool*=vec3(.57,.65,.92);
  // A dark cut under the lip, broken ice and scalloped wind-packed snow.
  vec3 crust=mix(shade,snow,.24+.62*sun);
  float shelfWidth=.65+lake*1.7+shelf*.93+chips*.48;
  float ice=1.-smoothstep(.05,shelfWidth+aa+.25,abs(edge+.31+shelf*1.2+chips*.45));
  pool=mix(pool,crust*vec3(.78,.95,1.),ice*(.61+.3*lake)*(1.-farView));
  vec3 lip=mix(crust*vec3(.41,.55,.68),crust*1.08,smoothstep(.05,.65,edge+chips*.38));
  float rim=(1.-smoothstep(.65,2.05+shelf+.5*chips,edge))*(1.-farView);
  vec3 color=mix(mix(ground,lip,rim),pool,1.-smoothstep(-aa,aa,edge));
  // Stagger snow caps along the bank, with slate showing on the water side.
  vec2 tile=p*.34, id=floor(tile);
  float seed=hash(id);
  vec2 rock=(fract(tile)-.5)*vec2(2.85,3.55);
  rock.x+=rock.y*(hash(id+9.)-.5);
  rock+=vec2(.15*chips,.23*shelf);
  float radius=.41+.34*hash(id+4.);
  float d=max(max(abs(rock.x),abs(rock.y)),dot(abs(rock),vec2(.71)))+chips*.32;
  float cap=1.-smoothstep(0.,.13+aa,d-radius+.12+rock.y*.39);
  vec3 stone=mix(mix(woodsDark,shade,.34),crust*1.04,cap);
  return mix(color,stone,detail*smoothstep(.74,.94,seed)*(1.-smoothstep(.35,1.55,abs(edge)))*
   (1.-smoothstep(radius-aa,radius+aa,d)));
 }
`;
export const waterGLSL = `
 if(waterOn>0.) tone=waterTone(tone,loc.xz,pixel,sun,toSun,cameraPosition-loc);
`;
