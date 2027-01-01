// Trails and routes as paint on the snow. They keep their width on the screen,
// like lines on a paper map, but lie on the ground: whatever stands in front of
// them covers them. routes.js decides how each line looks.
//
// world.js draws this scene after the ground, the forest and the buildings, whose
// depth is on the canvas by then, and before the lifts and riders. Lines leave no
// depth of their own, so everything that comes later lies on top of them.
import * as T from "three";
import { drape } from "./lines.js";
import { gladeStyle, paintRoutes, shown, teethStyle } from "./routes.js";

/** Points in a row of their texture. Each takes two texels. */
const ROW = 512;
/** An instance holds a segment in its lower bits, and a look above them. */
const SEGMENTS = 20;
/** Most looks that can be in the picture at once, before those of areas. */
const LOOKS = 255;
/** How far the path and the ground may lie from the line drawn, in meters. */
const WITHIN = 0.4;
/** Streamed ground has more shape, so lines on it have a point this often. */
const APART = 5;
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
/** What buildings leave in the stencil. Nothing paints over them. */
const SOLID_MARK = 255;
/** Meters between two places where a glade can have a tree, and its picture. */
const STEP = 12;
/** Anything closer to the eye than this is cut off, in meters. */
const NEAR = 4;

const SOLID = 0,
  ROUND = 1,
  BUTT = 2,
  TEETH = 3;

/**
 * The inside of an area as triangles on the drawn ground. `outline` is a closed
 * ring of [x, z], and `ground` is straight within the halves of squares `step`
 * wide that start at `origin`. Returns points as x, y and z, and an index.
 */
export function patch(outline, ground, step, origin) {
  const position = [],
    index = [],
    known = new Map();
  const corner = ([x, z]) => {
    const key = x + "/" + z;
    if (!known.has(key)) {
      known.set(key, position.length / 3);
      position.push(x, ground(x, z), z);
    }
    return known.get(key);
  };
  const size = (ring) =>
    ring.reduce((sum, [x, z], i) => {
      const [a, b] = ring[(i + 1) % ring.length];
      return sum + x * b - a * z;
    }, 0) / 2;
  /** The part of a ring where `side` is not negative. It has to be linear. */
  const cut = (ring, side) => {
    const out = [];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length],
        [a, b] = [side(p), side(q)];
      if (a >= 0) out.push(p);
      if (a * b < 0) {
        const t = a / (a - b);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    return out;
  };
  const flat = (ring) => {
    if (ring.length < 3 || Math.abs(size(ring)) < 1e-3) return;
    const corners = ring.map(corner),
      faces = T.ShapeUtils.triangulateShape(
        ring.map((p) => new T.Vector2(...p)),
        [],
      );
    for (const face of faces) index.push(...face.map((k) => corners[k]));
  };
  /** Halve a square until the area fills it, or it is as small as the ground's. */
  const split = (ring, x, z, wide) => {
    if (ring.length < 3) return;
    const half = wide / 2;
    if (wide <= step) {
      const beyond = ([u, v]) => u - x + (v - z) - wide;
      flat(cut(ring, (p) => -beyond(p)));
      flat(cut(ring, beyond));
      return;
    }
    for (const [near, a] of [
      [cut(ring, ([u]) => x + half - u), x],
      [cut(ring, ([u]) => u - x - half), x + half],
    ]) {
      split(
        cut(near, ([, v]) => z + half - v),
        a,
        z,
        half,
      );
      split(
        cut(near, ([, v]) => v - z - half),
        a,
        z + half,
        half,
      );
    }
  };
  const ring = outline.slice(0, -1),
    range = (k) => {
      const all = ring.map((p) => p[k]);
      return [Math.min(...all), Math.max(...all)];
    },
    [[west, east], [north, south]] = [range(0), range(1)],
    snap = (v) => Math.floor((v - origin) / step) * step + origin,
    [x, z] = [snap(west), snap(north)],
    cells = Math.ceil(Math.max(east - x, south - z) / step);
  split(ring, x, z, step * 2 ** Math.ceil(Math.log2(Math.max(1, cells))));
  return { position, index };
}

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
// by more far away, where depth is coarse and a pixel spans many meters.
float lift(float away){return ${fine ? "1.4" : ".9"}+.0013*away+smoothstep(${YIELD[0]}.,${YIELD[1]}.,away)*${WOODS}.;}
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
in uint entry;
flat out vec4 paint,look;
flat out vec2 ends;
out vec4 run;
out float scale;
vec4 point(int i,int k){
 int t=2*i+k;
 return texelFetch(points,ivec2(t%${2 * ROW},t/${2 * ROW}),0);
}
void main(){
 int a=int(entry&${(1 << SEGMENTS) - 1}u),b=a+1,row=int(entry>>${SEGMENTS}u);
 look=texelFetch(looks,ivec2(0,row),0);
 paint=texelFetch(looks,ivec2(1,row),0);
 vec4 more=texelFetch(looks,ivec2(2,row),0);
 vec4 A=point(a,0),B=point(b,0);
 vec3 from=stand(A.xyz),to=stand(B.xyz);
 gl_Position=vec4(2.,2.,2.,1.);
 if(max(from.z,to.z)>-${NEAR}.&&min(from.z,to.z)>-${NEAR}.)return;
 // Cut off what lies behind the eye.
 vec2 part=vec2(0.,1.);
 float cut=(from.z+${NEAR}.)/(from.z-to.z);
 if(from.z>-${NEAR}.)part.x=cut;
 if(to.z>-${NEAR}.)part.y=cut;
 vec3 first=mix(from,to,part.x),last=mix(from,to,part.y);
 vec2 p=seen(first),q=seen(last);
 // Half the width, with room to fade out.
 float wide=look.x*view.z+1.;
 vec2 edge=.5*view.xy+wide;
 if(any(lessThan(max(p,q),-edge))||any(greaterThan(min(p,q),edge)))return;
 float size=distance(p,q);
 if(size<.01)return;
 vec2 dir=(q-p)/size,normal=vec2(-dir.y,dir.x);
 bool start=position.x<.5;
 vec3 here=start?first:last,along=(to-from)/max(B.w-A.w,.01);
 vec2 place=start?p:q;
 vec4 facts=point(start?a:b,1);
 // Two segments share the corner between them, unless the line turns sharply.
 vec2 reach=normal*position.y*wide+dir*(start?-wide:wide);
 if((start?facts.z:facts.w)>.5&&(start?part.x==0.:part.y==1.)){
  vec4 O=point(start?a-1:b+1,0);
  vec3 other=stand(O.xyz);
  if(other.z<-${NEAR}.){
   vec2 turn=start?place-seen(other):seen(other)-place;
   float far=length(turn);
   if(far>.01){
    vec2 middle=normal+vec2(-turn.y,turn.x)/far;
    float share=dot(middle,middle)*.5;
    // \`share\` is 2 straight on and 0 for a full turn.
    if(share>.6){
     middle/=share;
     reach=normal*position.y*wide+dir*clamp(dot(middle,dir)*position.y*wide,-size,size);
     along=.5*(along+(start?here-other:other-here)/max(abs(O.w-(start?A.w:B.w)),.01));
    }
   }
  }
 }
 vec2 corner=place+reach;
 ends=vec2(size,wide-1.);
 float s=dot(corner-p,dir),t=s/size;
 vec2 near=1./-vec2(first.z,last.z),meters=mix(vec2(A.w),vec2(B.w),part);
 // Distance along the ground is straight on the screen only when divided by depth.
 float deep=max(mix(near.x,near.y,t),.1*min(near.x,near.y));
 run=vec4(position.y*wide,s,mix(meters.x*near.x,meters.y*near.y,t),deep);
 // Pixels per meter along the line, as a power of two.
 float ahead=-.02*here.z/max(length(along),.01);
 scale=log2(max(distance(seen(here+along*ahead),place)/ahead,1e-6));
 vec3 up=mat3(viewMatrix)*vec3(facts.x,sqrt(max(0.,1.-dot(facts.xy,facts.xy))),facts.y);
 float away0=-here.z,pixel=away0/(.5*view.y*projectionMatrix[1][1]);
 gl_Position=at(corner,away(here,up,corner,lift(away0)+more.x,wide*pixel));
}`;

const lineFragment = `
uniform vec3 view;
uniform float glow;
flat in vec4 paint,look;
flat in vec2 ends;
in vec4 run;
in float scale;
out vec4 color;
float cover(float inside){return clamp(inside+.5,0.,1.);}
void main(){
 float side=abs(run.x),beyond=max(max(-run.y,run.y-ends.x),0.),half_=ends.y,seen;
 if(look.w<.5)seen=cover(half_-length(vec2(beyond,side)));
 else{
  // Marks lie at fixed places on the snow. Where a step is a power of two times
  // as long, every second mark has shrunk away, so none jumps or slides when the
  // view moves. They stay within 1.41 times the distance that the look asks for.
  float s=run.z/run.w,pixel=max(length(vec2(dFdx(s),dFdy(s))),1e-6);
  float level=log2(look.z*view.z*1.4142)-scale,step_=exp2(floor(level)),less=1.-smoothstep(0.,1.,fract(level));
  float pair=2.*step_,even=abs(s-pair*round(s/pair))/pixel,odd=abs(s-pair*floor(s/pair)-step_)/pixel;
  float reach=.5*look.y*view.z;
  if(look.w<1.5){
   seen=cover(half_-length(vec2(max(even-reach,0.),side)));
   if(less>.02)seen=max(seen,cover(half_*less-length(vec2(max(odd-reach*less,0.),side))));
  }else if(look.w<2.5)seen=max(cover(reach-even),cover(reach*less-odd)*step(.02,less))*cover(half_-side);
  else{
   // Teeth point to the right of the way that the line goes.
   float out_=-run.x,tall=max(half_*less,.01);
   seen=max(cover(.89*(reach*(1.-out_/half_)-even)),cover(.89*(reach*less*(1.-out_/tall)-odd))*step(.1,less))*cover(out_);
  }
  seen*=step(beyond,half_);
 }
 color=vec4(paint.rgb,abs(paint.a)*seen*(paint.a<0.?glow:1.));
 if(color.a<.004)discard;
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
 gl_Position=at(place,-v.z-min(${2 * WOODS}.+lift(-v.z),-.5*v.z));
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
 * The lines of a pack. `ground` gives the height of the drawn ground, and `fine`
 * is the streamed one, if any. `solid` holds the buildings.
 */
export function snowLines(pack, ground, fine, solid) {
  const { trails, offmap, navigation, radius, spacing } = pack,
    scene = new T.Scene(),
    lines = new Map(),
    places = [],
    facts = [],
    // How many strokes every segment may need, so that nothing grows later.
    demand = { lines: 0, longest: 0, lamps: 0, trees: 0 };
  scene.name = "Snow lines";

  /** The direction that the ground faces, over some meters. */
  const facing = (x, z) => {
    const r = spacing,
      a = ground(x - r, z) - ground(x + r, z),
      b = ground(x, z - r) - ground(x, z + r),
      size = Math.hypot(a, 2 * r, b);
    return [a / size, b / size];
  };
  /** Keep the points of a line, and return where they are. */
  function store({ points, stops }, wooded) {
    const line = {
      first: places.length / 4,
      count: points.length,
      stops,
      wooded,
    };
    let s = 0;
    points.forEach(([x, y, z], i) => {
      if (i) s += Math.hypot(x - points[i - 1][0], z - points[i - 1][2]);
      places.push(x, y, z, s);
      facts.push(...facing(x, z), +(i > 0), +(i < points.length - 1));
    });
    return line;
  }
  function lay(path, strokes, wooded) {
    const line = store(drape(path, ground, { within: WITHIN }), wooded);
    let segments = line.count - 1;
    if (fine) {
      // On streamed ground the line takes more points, but only there.
      line.close = store(drape(path, ground, { apart: APART }), wooded);
      segments = line.close.count - 1;
      const range = (k) => {
        const all = path.map((p) => p[k]);
        return [Math.min(...all), Math.max(...all)];
      };
      line.box = [range(0), range(1)];
    }
    demand.lines += segments * strokes * (wooded ? 2 : 1);
    demand.longest = Math.max(demand.longest, segments * 2);
    return line;
  }
  for (const f of trails) {
    const line = lay(f.path, f.glade || f.area ? 3 : 5, f.glade);
    lines.set(f, line);
    if (f.lit) demand.lamps += (line.close ?? line).count - 1;
    if (f.glade) {
      line.trees = signs(line);
      demand.trees += line.trees.length;
    }
  }
  for (const f of [
    ...offmap,
    ...(navigation?.corridors ?? []),
    ...(navigation?.cutback ?? []),
  ]) {
    const line = lay(f.path, f.type === "cutback" ? 3 : 2, true);
    if (f.approach) line.approach = lay(f.approach, 2, true);
    lines.set(f, line);
  }
  /**
   * Places for the trees along a glade: one in its middle, and others at regular
   * steps from there. Each has a rank, and the last ranks show only close up.
   */
  function signs({ first, count }) {
    const out = [],
      at = (i, k) => places[(first + i) * 4 + k],
      length = at(count - 1, 3),
      most = Math.floor(length / 2 / STEP);
    let i = 0;
    for (let n = -most; n <= most; n++) {
      const s = length / 2 + n * STEP;
      while (i < count - 2 && at(i + 1, 3) < s) i++;
      const wide = at(i + 1, 3) - at(i, 3) || 1,
        t = (s - at(i, 3)) / wide,
        rank = n ? 31 - Math.clz32(n & -n) : 31;
      out.push([
        ...[0, 1, 2].map((k) => at(i, k) + (at(i + 1, k) - at(i, k)) * t),
        rank,
        ...[0, 1, 2].map((k) => (at(i + 1, k) - at(i, k)) / wide),
        // Trees of one rank take turns on both sides.
        (n >> rank) & 2 ? 1 : -1,
      ]);
    }
    return out;
  }

  const count = places.length / 4,
    rows = Math.max(1, Math.ceil(count / ROW)),
    data = new Float32Array(rows * ROW * 8);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 4; k++) {
      data[i * 8 + k] = places[i * 4 + k];
      data[i * 8 + 4 + k] = facts[i * 4 + k];
    }
  if (count >= 1 << SEGMENTS) throw new Error("This map has too many lines");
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
  const areas = trails.filter((f) => f.area),
    styles = new Float32Array((LOOKS + 1 + areas.length) * 12),
    points = table(data, 2 * ROW, rows),
    looks = table(styles, 3, LOOKS + 1 + areas.length);
  places.length = facts.length = 0;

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
      // The stencil has to hold less than the reference.
      stencilWrite: true,
      stencilFunc: T.GreaterStencilFunc,
      stencilRef: SOLID_MARK - 1,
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
  /** Something that is drawn many times. `attributes` are [array, size] by name. */
  function many(name, attributes, paint, order) {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", quad.corners);
    geometry.setIndex(quad.index);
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
  const stroke = material(lineVertex(fine), lineFragment),
    strokes = many(
      "Lines",
      { entry: [new Uint32Array(demand.lines + 2 * demand.longest), 1] },
      stroke,
      2,
    );
  // Runs glow once where they meet themselves or each other, or the soft light
  // would add up to spots. The stencil remembers where each ring of it has been.
  const lamps = demand.lamps
    ? [1, 2, 3].map((ring) => {
        const paint = stroke.clone();
        paint.uniforms = uniforms;
        Object.assign(paint, {
          stencilRef: ring,
          stencilZPass: T.ReplaceStencilOp,
        });
        return many(
          "Lamps",
          { entry: [new Uint32Array(demand.lamps), 1] },
          paint,
          1,
        );
      })
    : [];
  const trees =
    demand.trees > 0 &&
    many(
      "Signs of glades",
      {
        foot: [new Float32Array(demand.trees * 4), 4],
        way: [new Float32Array(demand.trees * 4), 4],
      },
      material(treeVertex(fine), treeFragment),
      3,
    );
  if (areas.length) {
    const position = [],
      row = [],
      index = [];
    areas.forEach((f, k) => {
      const base = row.length,
        made = patch(f.path, ground, 2 * spacing, -radius);
      lines.get(f).row = LOOKS + 1 + k;
      for (const v of made.position) position.push(v);
      for (const i of made.index) index.push(base + i);
      for (let i = 0; i < made.position.length / 3; i++)
        row.push(LOOKS + 1 + k);
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(position, 3),
    );
    geometry.setAttribute("row", new T.Uint16BufferAttribute(row, 1));
    geometry.setIndex(index);
    const mesh = new T.Mesh(geometry, material(fillVertex(fine), fillFragment));
    mesh.name = "Areas";
    mesh.frustumCulled = false;
    mesh.renderOrder = 0;
    scene.add(mesh);
  }

  // Mark the places where the picture shows a building. They are all it takes,
  // because ground in front of one would cover it there.
  const marks = new T.Group(),
    mark = new T.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: SOLID_MARK,
      stencilZPass: T.ReplaceStencilOp,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -16,
    });
  for (const part of solid.children) {
    const { geometry, isInstancedMesh, count, instanceMatrix } = part,
      copy = isInstancedMesh
        ? new T.InstancedMesh(geometry, mark, 0)
        : new T.Mesh(geometry, mark);
    if (isInstancedMesh) {
      if (!count) continue;
      Object.assign(copy, {
        count,
        instanceMatrix,
        boundingSphere: part.boundingSphere,
      });
    }
    marks.add(copy);
  }
  scene.add(marks);

  /** Fills the numbers of a mesh from the start, and sends them if any changed. */
  function writer(mesh, names) {
    const { geometry } = mesh,
      targets = names.map((name) => geometry.attributes[name]);
    let n = 0,
      moved = false;
    return {
      add(...values) {
        targets.forEach(({ array, itemSize }, k) => {
          for (let i = 0; i < itemSize; i++) {
            const value = values[k * itemSize + i];
            if (array[n * itemSize + i] === value) continue;
            array[n * itemSize + i] = value;
            moved = true;
          }
        });
        n++;
      },
      end() {
        geometry.instanceCount = n;
        mesh.visible = n > 0;
        if (!moved) return;
        for (const target of targets) {
          target.clearUpdateRanges();
          target.addUpdateRange(0, n * target.itemSize);
          target.needsUpdate = true;
        }
      },
    };
  }
  const ink = new T.Color(),
    known = new Map();
  function style(row, numbers) {
    numbers.forEach((value, k) => {
      // The array has fewer digits than the number.
      if (styles[row * 12 + k] === Math.fround(value)) return;
      styles[row * 12 + k] = value;
      looks.needsUpdate = true;
    });
  }
  const paintOf = (hex, alpha) => [
    ...ink.setStyle(hex, T.LinearSRGBColorSpace).toArray(),
    alpha,
  ];
  /** The row of a look. Lines that look the same share one. */
  function rowOf({ width, ink, alpha = 1, dash, butt, kind }, over, share) {
    const shape = [
        width / 2,
        ...(dash ? [dash[0], dash[0] + dash[1]] : [0, 1]),
        kind ?? (!dash ? SOLID : butt ? BUTT : ROUND),
      ],
      paint = [ink, alpha * share],
      key = [shape, paint, over].join();
    if (!known.has(key)) {
      if (known.size > LOOKS) throw new Error("Lines have too many looks");
      const row = known.size;
      style(row, [...shape, ...paintOf(...paint), over, 0, 0, 0]);
      known.set(key, row);
    }
    return known.get(key);
  }
  /** Whether any of a line lies on the streamed ground, which reaches so far. */
  const onFine = ({ box: [[west, east], [north, south]] }) => {
    const { x, y, z: reach } = fine.uniforms.disc.value;
    return (
      reach > 0 &&
      Math.hypot(
        x - T.MathUtils.clamp(x, west, east),
        y - T.MathUtils.clamp(y, north, south),
      ) < reach
    );
  };
  let state;
  /** Take the points that a line needs now. Returns whether any line changed. */
  function choose() {
    let changed = false;
    if (fine)
      for (const line of lines.values())
        for (const part of [line, line.approach]) {
          if (!part) continue;
          const now = onFine(part);
          if (part.near !== now) changed = true;
          part.near = now;
        }
    return changed;
  }
  /** What to draw of a line: its few points, or those for streamed ground. */
  const drawnOf = (line) => (line.near ? line.close : line);
  /** Paint the lines for what the map shows now. */
  function update(next) {
    state = next;
    choose();
    known.clear();
    areas.forEach((f) =>
      style(lines.get(f).row, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    );
    const line = writer(strokes, ["entry"]),
      rings = lamps.map((mesh) => writer(mesh, ["entry"])),
      tree = trees && writer(trees, ["foot", "way"]);
    const trace = (to, line, row) => {
      const { first, count } = drawnOf(line);
      const look = (row << SEGMENTS) >>> 0;
      for (let i = first; i < first + count - 1; i++) to.add(look + i);
    };
    const stroke = (on, looks) => {
      // Woods hide most of a line that leads through them, so a fainter copy of
      // it shows through the trees. Anything taller still covers both.
      for (const through of on.wooded ? [true, false] : [false])
        for (const look of looks)
          if (look)
            trace(
              line,
              on,
              rowOf(look, through ? WOODS : 0, through ? THROUGH : 1),
            );
    };
    paintRoutes(
      {
        stroke,
        // A negative alpha says that the light fades close up.
        lamps: (on, looks) =>
          looks.forEach((look, k) => trace(rings[k], on, rowOf(look, 0, -1))),
        fill: ({ row }, hex, alpha) =>
          style(row, [0, 0, 0, 0, ...paintOf(hex, alpha), 0, 0, 0, 0]),
        teeth: (on, ink) =>
          stroke(on, [
            {
              width: 2 * teethStyle.size,
              dash: [teethStyle.size, teethStyle.every - teethStyle.size],
              ink,
              kind: TEETH,
            },
          ]),
        trees({ trees }, shut) {
          for (const [x, y, z, rank, a, b, c, side] of trees)
            tree.add(x, y, z, rank, a, b, c, shut ? 2 * side : side);
        },
        part(line, from, to) {
          const { first, stops } = drawnOf(line);
          return {
            first: first + stops[from],
            count: stops[to] - stops[from] + 1,
            wooded: line.wooded,
          };
        },
      },
      new Map(shown(pack, state).map((f) => [f, lines.get(f)])),
      state.highlight,
      state,
    );
    for (const one of [line, ...rings, ...(tree ? [tree] : [])]) one.end();
  }
  return {
    scene,
    update,
    /** `glow` from 0 to 1 is how much of the lamps' light the lines must draw. */
    look({ width, height }, ratio, glow) {
      uniforms.view.value.set(width, height, ratio);
      uniforms.glow.value = glow;
      marks.visible = solid.visible;
      if (choose()) update(state);
    },
    dispose() {
      points.dispose();
      looks.dispose();
    },
  };
}
