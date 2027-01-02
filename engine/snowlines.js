// Trails and routes as paint on the snow. They keep their width on the screen,
// like lines on a paper map, but lie on the ground: whatever stands in front of
// them covers them. routes.js decides how each line looks.
//
// world.js draws this scene after the ground, the forest and the buildings, whose
// depth is on the canvas by then, and before the lifts and riders. Lines leave no
// depth of their own, so everything that comes later lies on top of them.
import * as T from "three";
import { lined, ROW, STEP } from "./linework.js";
import { gladeStyle, paintRoutes, shown, teethStyle } from "./routes.js";

/** An instance holds a segment in its lower bits, and a look above them. */
const SEGMENTS = 20;
/** Most looks that can be in the picture at once, before those of areas. */
const LOOKS = 255;
/** Streamed ground has more shape. Close up, lines on it bend this often. */
const PIECE = 5;
/** They take on that shape between these distances from the eye. */
const SHAPE = [780, 620];
/**
 * Numbers in an instance of lines. The GPU is slow with very many tiny things, so
 * each instance holds several entries. A spare place holds `NONE`.
 */
const BUNDLE = 16,
  NONE = 0xffffffff;
/** Room for the pieces of lines close up. Without any left, lines stay straight. */
const PIECES = 24000,
  LAMP_PIECES = 3000;
/** How high woods reach over the ground, in meters. */
const WOODS = 34;
/**
 * Trees cover lines close up. From an angle they would cut a distant line into
 * pieces, which would look like the line of a glade, so they make way for it
 * between these distances from the eye.
 */
const YIELD = [450, 1350];
/** How strongly routes through woods show behind trees close up. */
const THROUGH = 0.5;
/** Anything closer to the eye than this is left out, in meters. */
const NEAR = 4;

const SOLID = 0,
  ROUND = 1,
  BUTT = 2,
  TEETH = 3;

/** Finds places on the screen, and how deep the ground lies there. */
const placeGLSL = (fine) => `
precision highp sampler2D;
uniform sampler2D points,looks;
// Size of the picture in its own pixels, and how many make a CSS pixel.
uniform vec3 view;
${fine?.riseGLSL ?? ""}
vec3 stand(vec3 p){
 ${fine ? "p.y+=rise(p.xz);" : ""}
 return (viewMatrix*vec4(p,1.)).xyz;
}
vec2 seen(vec3 v){
 return vec2(projectionMatrix[0][0]*v.x+projectionMatrix[2][0]*v.z,projectionMatrix[1][1]*v.y+projectionMatrix[2][1]*v.z)/-v.z*.5*view.xy;
}
// Ground and lines are never quite the same, so lines win by about a meter, and
// by more far away, where depth is coarse and a pixel spans many meters. Woods
// make way there too, by as much as woods says.
float lift(float away,float woods){return ${fine ? "1.4" : ".9"}+.0013*away+woods*${WOODS}.*smoothstep(${YIELD[0]}.,${YIELD[1]}.,away);}
// Put a place of the screen at some distance. Without perspective, because what
// reaches the pixels is straight on the screen.
vec4 at(vec2 place,float away){
 away=max(away,${NEAR}.01);
 return vec4(place/(.5*view.xy),(projectionMatrix[3][2]-projectionMatrix[2][2]*away)/away,1.);
}
// How far the ground is at a place beside \`v\`, if it goes on as steep as there.
// Half a line would sink into a slope if all of it were as far as its middle.
float away(vec3 v,vec3 up,vec2 place,float over,float aside){
 vec3 ray=vec3((place/(.5*view.xy)+vec2(projectionMatrix[2][0],projectionMatrix[2][1]))/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-1.);
 float slant=-dot(up,ray)/length(ray),most=12.*(over+aside);
 if(slant<.04)return -v.z-most*clamp(slant/.04,0.,1.);
 return clamp((dot(up,v)+over)/dot(up,ray),-v.z-most,-v.z+most);
}
`;

const lineVertex = (fine) => `
${placeGLSL(fine)}
in uvec4 entry0,entry1,entry2,entry3;
flat out vec4 paint,under,look;
flat out vec3 ends;
out vec4 run;
out float scale,bare;
vec4 point(int i,int k){
 int t=2*i+k;
 return texelFetch(points,ivec2(t%${2 * ROW},t/${2 * ROW}),0);
}
${
  fine
    ? `
// A place between two points, on the streamed ground if that is close enough to
// see. Farther away it lies straight between them.
vec3 between(vec4 a,vec4 b,float t,vec2 heights){
 vec3 p=mix(a.xyz,b.xyz,t);
 float straight=mix(heights.x,heights.y,t);
 if(t>0.&&t<1.)straight=mix(straight,rise(p.xz),smoothstep(${SHAPE[0]}.,${SHAPE[1]}.,distance(p,cameraPosition)));
 p.y+=straight;
 return (viewMatrix*vec4(p,1.)).xyz;
}`
    : ""
}
void main(){
 uvec4 entries[4]=uvec4[4](entry0,entry1,entry2,entry3);
 int place0=int(position.z);
 ${
   fine
     ? `uvec4 pair=entries[place0>>1];
 uvec2 entry=(place0&1)==0?pair.xy:pair.zw;
 uint what=entry.x;`
     : "uint what=entries[place0>>2][place0&3];"
 }
 if(what==${NONE}u){gl_Position=vec4(2.,2.,2.,1.);return;}
 int a=int(what&${(1 << SEGMENTS) - 1}u),b=a+1,row=int(what>>${SEGMENTS}u);
 vec4 A=point(a,0),B=point(b,0);
 ${
   fine
     ? `
 // Which piece of how many this is.
 int piece=int(entry.y&65535u),pieces=int(entry.y>>16u);
 vec2 cut2=vec2(piece,piece+1)/float(pieces);
 vec2 heights=vec2(rise(A.xz),rise(B.xz));
 vec3 from=between(A,B,cut2.x,heights),to=between(A,B,cut2.y,heights);
 vec2 along2=mix(vec2(A.w),vec2(B.w),cut2);`
     : `
 vec3 from=stand(A.xyz),to=stand(B.xyz);
 vec2 along2=vec2(A.w,B.w);`
 }
 gl_Position=vec4(2.,2.,2.,1.);
 if(min(from.z,to.z)>-${NEAR}.)return;
 look=texelFetch(looks,ivec2(0,row),0);
 vec4 more=texelFetch(looks,ivec2(2,row),0);
 // Leave out what lies behind the eye.
 vec2 part=vec2(0.,1.);
 float cut=(from.z+${NEAR}.)/(from.z-to.z);
 if(from.z>-${NEAR}.)part.x=cut;
 if(to.z>-${NEAR}.)part.y=cut;
 vec3 first=mix(from,to,part.x),last=mix(from,to,part.y);
 vec2 p=seen(first),q=seen(last);
 // Half the width, with room to fade out.
 float wide=max(look.x,more.y)*view.z+1.;
 vec2 edge=.5*view.xy+wide;
 if(any(lessThan(max(p,q),-edge))||any(greaterThan(min(p,q),edge)))return;
 float size=distance(p,q);
 if(size<.01)return;
 vec2 dir=(q-p)/size,normal=vec2(-dir.y,dir.x);
 bool start=position.x<.5;
 vec3 here=start?first:last,along=(to-from)/max(along2.y-along2.x,.01);
 vec2 place=start?p:q;
 vec4 facts=point(start?a:b,1);
 // Two segments share the corner between them, unless the line turns sharply.
 vec2 reach=normal*position.y*wide+dir*(start?-wide:wide);
 // 1 at the start of a line, 2 at its end, and 3 on one that is a point.
 bool goesOn=${fine ? "(start?piece>0:piece<pieces-1)||" : ""}mod(floor(facts.z/(start?1.:2.)),2.)<.5;
 bare=goesOn&&start?1.:0.;
 if(goesOn&&(start?part.x==0.:part.y==1.)){
  float step_;
  vec3 other;
  ${
    fine
      ? `
  if(start?piece>0:piece<pieces-1){
   other=between(A,B,(float(piece)+(start?-1.:2.))/float(pieces),heights);
   step_=(B.w-A.w)/float(pieces);
  }else{
   vec4 O=point(start?a-1:b+1,0),N=start?A:B;
   float far=abs(O.w-N.w),count=pieces>1?max(1.,ceil(far/${PIECE}.)):1.;
   other=between(N,O,1./count,vec2(start?heights.x:heights.y,rise(O.xz)));
   step_=far/count;
  }`
      : `
  vec4 O=point(start?a-1:b+1,0);
  other=stand(O.xyz);
  step_=abs(O.w-(start?A.w:B.w));`
  }
  if(other.z<-${NEAR}.){
   vec2 turn=start?place-seen(other):seen(other)-place;
   float far=length(turn);
   if(far>.01){
    vec2 middle=normal+vec2(-turn.y,turn.x)/far;
    float share=dot(middle,middle)*.5;
    // 2 straight on, and 0 for a full turn.
    if(share>.6){
     middle/=share;
     bare=0.;
     reach=normal*position.y*wide+dir*clamp(dot(middle,dir)*position.y*wide,-size,size);
     along=.5*(along+(start?here-other:other-here)/max(step_,.01));
    }
   }
  }
 }
 vec2 corner=place+reach;
 ends=vec3(size,more.y*view.z,more.z);
 float s=dot(corner-p,dir),t=s/size;
 vec2 near=1./-vec2(first.z,last.z),meters=mix(along2.xx,along2.yy,part);
 // Distance along the ground is straight on the screen only when divided by depth.
 float deep=max(mix(near.x,near.y,t),.1*min(near.x,near.y));
 run=vec4(position.y*wide,s,mix(meters.x*near.x,meters.y*near.y,t),deep);
 // Pixels per meter along the line, as a power of two.
 float ahead=-.02*here.z/max(length(along),.01);
 scale=look.w>.5?log2(max(distance(seen(here+along*ahead),place)/ahead,1e-6)):0.;
 vec3 up=mat3(viewMatrix)*vec3(facts.x,sqrt(max(0.,1.-dot(facts.xy,facts.xy))),facts.y);
 float away0=-here.z,pixel=away0/(.5*view.y*projectionMatrix[1][1]);
 // Fetch colors after the join so they occupy no registers during terrain sampling.
 paint=texelFetch(looks,ivec2(1,row),0);
 under=texelFetch(looks,ivec2(3,row),0);
 gl_Position=at(corner,away(here,up,corner,lift(away0,facts.w)+more.x*facts.w,wide*pixel));
}`;

/**
 * Places of marks along a line: how many pixels `s` is from the closest even one
 * and from the closest odd one, and how much is left of the odd ones.
 *
 * Marks lie at fixed places of the map. Where a step is a power of two times as
 * long, every second mark has shrunk away, so none jumps or slides when the view
 * moves. They stay within 1.5 times the distance `every` that a look asks for.
 * `scale` is how many pixels a meter has along the line, as a power of two.
 */
export const marksGLSL = `
vec3 marks(float s,float every,float scale){
 float pixel=max(length(vec2(dFdx(s),dFdy(s))),1e-6);
 float level=log2(every*1.2)-scale,step_=exp2(floor(level)),pair=2.*step_;
 return vec3(abs(s-pair*round(s/pair))/pixel,abs(s-pair*floor(s/pair)-step_)/pixel,1.-smoothstep(.35,.65,fract(level)));
}`;
const lineFragment = `
${marksGLSL}
uniform vec3 view;
uniform float glow;
flat in vec4 paint,under,look;
flat in vec3 ends;
in vec4 run;
in float scale,bare;
out vec4 color;
float cover(float inside){return clamp(inside+.5,0.,1.);}
void main(){
 float side=abs(run.x),beyond=max(max(-run.y,run.y-ends.x),0.),half_=look.x*view.z;
 float solid=length(vec2(beyond,side)),seen=cover(half_-solid),rim=under.a*cover(ends.y-solid);
 if(look.w>.5){
  vec3 mark=marks(run.z/run.w,look.z*view.z,scale);
  float even=mark.x,odd=mark.y,less=mark.z;
  float reach=.5*look.y*view.z;
  if(look.w<1.5){
   float a=length(vec2(max(even-reach,0.),side)),b=length(vec2(max(odd-reach*less,0.),side)),some=step(.02,less);
   seen=max(cover(half_-a),some*cover(half_*less-b));
   if(ends.z>.5)rim=under.a*max(cover(ends.y-a),some*cover(ends.y*less-b));
  }else if(look.w<2.5){
   float marks=max(cover(reach-even),cover(reach*less-odd)*step(.02,less));
   seen=marks*cover(half_-side);
   if(ends.z>.5)rim=under.a*marks*cover(ends.y-side);
  }else{
   // Teeth point to the right of the way that the line goes.
   float out_=-run.x,tall=max(half_*less,.01);
   seen=max(cover(.89*(reach*(1.-out_/half_)-even)),cover(.89*(reach*less*(1.-out_/tall)-odd))*step(.1,less))*cover(out_);
  }
  seen*=step(beyond,half_);
 }
 // Where a line turns sharply, the segment before this one has the round end.
 if(bare>.001&&run.y<0.)rim=0.;
 seen*=abs(paint.a)*(paint.a<0.?glow:1.);
 float all=seen+rim*(1.-seen);
 if(all<.004)discard;
 color=vec4(mix(under.rgb,paint.rgb,seen/all),all);
}`;

const fillVertex = (fine) => `
${placeGLSL(fine)}
in float row;
flat out vec4 paint;
out float away_;
void main(){
 paint=texelFetch(looks,ivec2(1,int(row)),0);
 vec3 v=stand(position);
 gl_Position=paint.a>0.?projectionMatrix*vec4(v,1.):vec4(2.,2.,2.,1.);
 away_=-v.z;
 if(paint.a>0.&&away_>${2 * NEAR}.){
  // Nearer by some meters, in the same place of the picture.
  float closer=away_-min(4.*(1.+.0013*away_),.5*away_);
  gl_Position.z=(projectionMatrix[3][2]-projectionMatrix[2][2]*closer)/closer*gl_Position.w;
 }
}`;
const fillFragment = `
flat in vec4 paint;
in float away_;
out vec4 color;
// From within an area, its shade would only make all of the snow darker.
void main(){color=vec4(paint.rgb,paint.a*smoothstep(150.,600.,away_));}`;

const treeVertex = (fine) => `
${placeGLSL(fine)}
in vec4 foot,way;
out vec2 spot;
flat out float shut;
void main(){
 gl_Position=vec4(2.,2.,2.,1.);
 vec3 v=stand(foot.xyz);
 if(v.z>-${3 * NEAR}.)return;
 vec2 place=seen(v);
 float ahead=-.02*v.z;
 vec2 turn=seen(v+mat3(viewMatrix)*way.xyz*ahead)-place;
 float pace=length(turn);
 // A tree shows once those of its rank are far enough apart.
 float grown=foot.w>30.?1.:smoothstep(20.,28.,exp2(foot.w)*${STEP}.*pace/ahead/view.z);
 if(grown<=0.)return;
 turn/=max(pace,1e-6);
 shut=step(1.5,abs(way.w));
 spot=vec2(13.*position.x-6.5,mix(-2.,13.,.5+.5*position.y));
 place+=(vec2(-turn.y,turn.x)*9.*sign(way.w)-vec2(0.,5.)+spot*grown)*view.z;
 // Real trees around it do not hide it.
 gl_Position=at(place,-v.z-min(${2 * WOODS}.,-.5*v.z));
}`;
const color = (hex) =>
  `vec3(${new T.Color()
    .setStyle(hex, T.LinearSRGBColorSpace)
    .toArray()
    .map((v) => v.toFixed(4))
    .join()})`;
const treeFragment = `
uniform vec3 view;
in vec2 spot;
flat in float shut;
out vec4 color;
float edge(vec2 p,vec2 a,vec2 b){
 vec2 d=b-a;
 return distance(p,a+d*clamp(dot(p-a,d)/dot(d,d),0.,1.));
}
void main(){
 vec2 p=vec2(abs(spot.x),spot.y);
 float wide=p.y>5.6?3.4*(11.-p.y)/5.4:1.9+2.7*(5.6-p.y)/5.6;
 float off=min(min(edge(p,vec2(0.,11.),vec2(3.4,5.6)),edge(p,vec2(3.4,5.6),vec2(1.9,5.6))),min(edge(p,vec2(1.9,5.6),vec2(4.6,0.)),edge(p,vec2(4.6,0.),vec2(0.))));
 float inside=(p.y>0.&&p.x<wide?off:-off)*view.z;
 float tree=clamp(inside+.5,0.,1.)*mix(1.,.5,shut),rim=clamp(inside+1.3*view.z+.5,0.,1.)*mix(.9,.2,shut);
 float all=tree+rim*(1.-tree);
 color=vec4(mix(${color(gladeStyle.edge)},mix(${color(gladeStyle.tree)},${color(gladeStyle.faded)},shut),tree/max(all,.001)),all);
 if(all<.004)discard;
}`;

/**
 * The lines of a pack, laid out by `layLines`. `fine` is the streamed ground, if
 * any.
 */
export function snowLines(
  pack,
  { lines: laid, points: data, rows, areas: shapes },
  fine,
) {
  const scene = new T.Scene(),
    lines = new Map(lined(pack).map((f, i) => [f, laid[i]])),
    // The most that could ever be drawn, so that nothing grows later.
    demand = { lines: 0, lamps: 0, signs: 0 };
  scene.name = "Snow lines";
  for (const [f, line] of lines) {
    // Ribs, a casing with its ink, and a stripe. A chosen line has a halo more, and
    // still fits, because one stroke paints two looks.
    const strokes =
      f.type === "trail" && !f.area
        ? 3
        : f.type === "trail" || f.type === "cutback"
          ? 2
          : 1;
    for (const part of [line, line.approach]) {
      if (!part) continue;
      demand.lines += (part.count - 1) * strokes * (part.wooded ? 2 : 1);
    }
    if (f.lit) demand.lamps += line.count - 1;
    demand.signs += line.signs?.length ?? 0;
  }
  if (rows * ROW >= 1 << SEGMENTS)
    throw new Error("This map has too many lines");
  const table = (data, width, height) => {
    const texture = new T.DataTexture(
      data,
      width,
      height,
      T.RGBAFormat,
      T.FloatType,
    );
    texture.needsUpdate = true;
    return texture;
  };
  const areas = pack.trails.filter((f) => f.area),
    styles = new Float32Array((LOOKS + 1 + areas.length) * 16),
    points = table(data, 2 * ROW, rows),
    looks = table(styles, 4, LOOKS + 1 + areas.length);

  const uniforms = {
    points: { value: points },
    looks: { value: looks },
    view: { value: new T.Vector3(1, 1, 1) },
    glow: { value: 0 },
    ...fine?.uniforms,
  };
  const material = (vertexShader, fragmentShader) => {
    const made = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    });
    // Shared, where the constructor would make copies.
    made.uniforms = uniforms;
    return made;
  };
  const quad = {
    corners: new T.BufferAttribute(
      new Int8Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]),
      3,
    ),
    index: new T.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1),
  };
  // On streamed ground, an entry also names a piece of its segment.
  const wide = fine ? 2 : 1,
    each = BUNDLE / wide,
    several = {
      // The third number says which entry of the instance a corner belongs to.
      corners: new T.BufferAttribute(
        Int8Array.from({ length: each * 12 }, (_, k) =>
          k % 3 === 2 ? Math.floor(k / 12) : quad.corners.array[k % 12],
        ),
        3,
      ),
      index: new T.BufferAttribute(
        Uint16Array.from(
          { length: each * 6 },
          (_, k) => quad.index.array[k % 6] + 4 * Math.floor(k / 6),
        ),
        1,
      ),
    };
  /** Lines that are drawn from `count` entries at most. */
  function strands(name, count, paint, order) {
    const mesh = many(name, {}, paint, order, several),
      buffer = new T.InstancedInterleavedBuffer(
        new Uint32Array(Math.ceil((count * wide) / BUNDLE) * BUNDLE),
        BUNDLE,
      ).setUsage(T.DynamicDrawUsage);
    for (let k = 0; k < 4; k++)
      mesh.geometry.setAttribute(
        "entry" + k,
        new T.InterleavedBufferAttribute(buffer, 4, 4 * k),
      );
    mesh.userData.entries = buffer;
    return mesh;
  }
  /** Something that is drawn many times. `attributes` are [array, size] by name. */
  function many(name, attributes, paint, order, shape = quad) {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", shape.corners);
    geometry.setIndex(shape.index);
    for (const [key, [array, size]] of Object.entries(attributes))
      geometry.setAttribute(
        key,
        new T.InstancedBufferAttribute(array, size).setUsage(
          T.DynamicDrawUsage,
        ),
      );
    geometry.instanceCount = 0;
    const mesh = new T.Mesh(geometry, paint);
    mesh.name = name;
    mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  }
  const room = (n, pieces = PIECES) => (fine ? n + pieces : n),
    stroke = material(lineVertex(fine), lineFragment),
    strokes = strands("Lines", room(demand.lines), stroke, 2);
  // Runs glow once where they meet themselves or each other, or the soft light
  // would add up to spots. The stencil remembers where each ring of it has been.
  const lamps = demand.lamps
    ? [1, 2, 3].map((ring) => {
        const paint = stroke.clone();
        paint.uniforms = uniforms;
        Object.assign(paint, {
          stencilWrite: true,
          stencilRef: ring,
          stencilFunc: T.NotEqualStencilFunc,
          stencilZPass: T.ReplaceStencilOp,
        });
        return strands("Lamps", room(demand.lamps, LAMP_PIECES), paint, 1);
      })
    : [];
  const trees =
    demand.signs > 0 &&
    many(
      "Signs of glades",
      {
        foot: [new Float32Array(demand.signs * 4), 4],
        way: [new Float32Array(demand.signs * 4), 4],
      },
      material(treeVertex(fine), treeFragment),
      3,
    );
  if (areas.length) {
    const { position, index, rings } = shapes,
      row = new Uint16Array(position.length / 3);
    let at = 0;
    areas.forEach((f, k) => {
      lines.get(f).row = LOOKS + 1 + k;
      row.fill(LOOKS + 1 + k, at, (at += rings[k]));
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(position, 3));
    geometry.setAttribute("row", new T.BufferAttribute(row, 1));
    geometry.setIndex(new T.BufferAttribute(index, 1));
    const mesh = new T.Mesh(geometry, material(fillVertex(fine), fillFragment));
    mesh.name = "Areas";
    mesh.frustumCulled = false;
    mesh.renderOrder = 0;
    scene.add(mesh);
  }

  /**
   * Fills the numbers of a mesh from the start, and sends them if any changed.
   * Without a `name`, those of lines.
   */
  function writer(mesh, name, spare = 0) {
    const { geometry, userData } = mesh,
      target = name ? geometry.attributes[name] : userData.entries,
      { array } = target,
      size = name ? target.itemSize : BUNDLE;
    let n = 0,
      moved = false;
    return {
      spare,
      reset() {
        n = 0;
        moved = false;
        this.spare = spare;
      },
      add(value) {
        if (array[n] !== value) {
          array[n] = value;
          moved = true;
        }
        n++;
      },
      end() {
        while (n % size) this.add(NONE);
        geometry.instanceCount = n / size;
        mesh.visible = n > 0;
        if (!moved) return;
        target.addUpdateRange(0, n);
        target.needsUpdate = true;
      },
    };
  }
  const ink = new T.Color(),
    known = new Map();
  function style(row, numbers) {
    numbers.forEach((value, k) => {
      // The array has fewer digits than the number.
      if (styles[row * 16 + k] === Math.fround(value)) return;
      styles[row * 16 + k] = value;
      looks.needsUpdate = true;
    });
  }
  const paintOf = (hex, alpha) => [
    ...ink.setStyle(hex, T.LinearSRGBColorSpace).toArray(),
    alpha,
  ];
  /**
   * The row of a look, and of a wider one beneath it, if any. Lines that look the
   * same share one. A dash of the wider one is the same as that of the other.
   */
  function rowOf(look, under, over, share) {
    const { width, ink, alpha = 1, dash, butt, kind } = look,
      key = [
        width,
        ink,
        alpha,
        dash,
        butt,
        kind,
        under && [under.width, under.ink, under.alpha, !!under.dash],
        over,
        share,
      ].join("|");
    if (!known.has(key)) {
      if (known.size > LOOKS) throw new Error("Lines have too many looks");
      const row = known.size;
      style(row, [
        width / 2,
        ...(dash ? [dash[0], dash[0] + dash[1]] : [0, 1]),
        kind ?? (!dash ? SOLID : butt ? BUTT : ROUND),
        ...paintOf(ink, alpha * share),
        over,
        under ? under.width / 2 : 0,
        under?.dash ? 1 : 0,
        0,
        ...(under
          ? paintOf(under.ink, (under.alpha ?? 1) * share)
          : [0, 0, 0, 0]),
      ]);
      known.set(key, row);
    }
    return known.get(key);
  }
  // Where the eye was when lines close to it were last cut into pieces.
  const cutFrom = new T.Vector3(Infinity, 0, 0),
    SPAN = 50;
  /** How many pieces a segment needs, from its first point. */
  function piecesOf(i) {
    const k = i * 8,
      size = data[k + 11] - data[k + 3],
      x = (data[k] + data[k + 8]) / 2 - cutFrom.x,
      y = (data[k + 1] + data[k + 9]) / 2 - cutFrom.y,
      z = (data[k + 2] + data[k + 10]) / 2 - cutFrom.z,
      limit = SHAPE[0] + SPAN + size;
    return x * x + y * y + z * z < limit * limit
      ? Math.ceil(size / PIECE) || 1
      : 1;
  }
  // Moving the eye changes subdivision alone. Keep the ordered spans and their
  // paint until the routes, lighting or selection change.
  const line = writer(strokes, null, PIECES),
    rings = lamps.map((mesh) => writer(mesh, null, LAMP_PIECES)),
    pens = [line, ...rings],
    spans = [];
  function cut() {
    const close = fine?.uniforms.disc.value.z > 0;
    for (const pen of pens) pen.reset();
    for (const { to, first, end, look } of spans) {
      for (let i = first; i < end; i++) {
        if (!fine) {
          to.add(look + i);
          continue;
        }
        let n = close ? piecesOf(i) : 1;
        if (n > to.spare) n = 1;
        to.spare -= n - 1;
        for (let piece = 0; piece < n; piece++) {
          to.add(look + i);
          to.add(piece + n * 65536);
        }
      }
    }
    for (const pen of pens) pen.end();
  }
  function trace(to, { first, count }, row) {
    spans.push({
      to,
      first,
      end: first + count - 1,
      look: (row << SEGMENTS) >>> 0,
    });
  }
  let state;
  /** Paint the lines for what the map shows now. */
  function update(next) {
    state = next;
    known.clear();
    spans.length = 0;
    for (const f of areas) style(lines.get(f).row, Array(8).fill(0));
    const tree = trees && ["foot", "way"].map((name) => writer(trees, name));
    const stroke = (on, looks) => {
      // Woods hide most of a line that leads through them, so a fainter copy of
      // it shows through the trees. Anything taller still covers both.
      const layers = looks.filter(Boolean);
      for (const through of on.wooded ? [true, false] : [false])
        // One pass over a line paints two looks.
        for (let i = 0; i < layers.length; i += 2) {
          const [under, look] = layers.slice(i, i + 2);
          trace(
            line,
            on,
            rowOf(
              look ?? under,
              look && under,
              through ? WOODS : 0,
              through ? THROUGH : 1,
            ),
          );
        }
    };
    paintRoutes(
      {
        stroke,
        // A negative alpha says that the light fades close up.
        lamps: (on, looks) =>
          looks.forEach((look, k) =>
            trace(rings[k], on, rowOf(look, null, 0, -1)),
          ),
        fill: ({ row }, hex, alpha) =>
          style(row, [0, 0, 0, 0, ...paintOf(hex, alpha)]),
        teeth: (on, ink) =>
          stroke(on, [
            {
              width: 2 * teethStyle.size,
              dash: [teethStyle.size, teethStyle.every - teethStyle.size],
              ink,
              kind: TEETH,
            },
          ]),
        trees({ signs }, shut) {
          for (const [x, y, z, rank, a, b, c, side] of signs) {
            for (const v of [x, y, z, rank]) tree[0].add(v);
            for (const v of [a, b, c, shut ? 2 * side : side]) tree[1].add(v);
          }
        },
        part: ({ first, stops, wooded }, from, to) => ({
          first: first + stops[from],
          count: stops[to] - stops[from] + 1,
          wooded,
        }),
      },
      new Map(shown(pack, state).map((f) => [f, lines.get(f)])),
      state.highlight,
      state,
      uniforms.glow.value,
    );
    if (tree) for (const one of tree) one.end();
    cut();
  }
  return {
    scene,
    update,
    /** `glow` from 0 to 1 is how much of the lamps' light the lines must draw. */
    look(eye, { width, height }, ratio, glow) {
      const { glow: shown } = uniforms,
        dark = !shown.value;
      uniforms.view.value.set(width, height, ratio);
      shown.value = glow;
      const repaint = dark !== !glow;
      if (!(fine?.uniforms.disc.value.z > 0)) cutFrom.x = Infinity;
      else if (cutFrom.distanceTo(eye) > SPAN) {
        cutFrom.copy(eye);
        if (!repaint) cut();
      }
      if (repaint) update(state);
    },
    dispose() {
      points.dispose();
      looks.dispose();
    },
  };
}
