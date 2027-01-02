// The status of each lift as a line on its own cable, with a mark on both ends.
// They keep their width on the screen, but stand in the 3D map like the lifts:
// ground, woods, buildings and nearer lifts cover them. ribbons.js decides how
// they look, here and on the 2D relief.
//
// Both meshes are transparent, so three.js draws them after the lifts of their
// scene, when everything that can cover them has left its depth.
import * as T from "three";
import { bends } from "./lines.js";
import { marksGLSL } from "./snowlines.js";
import { FADE, liftLook, statusStyle } from "./ribbons.js";

/** How far a line may cut a corner of its cable, in meters. */
const WITHIN = 0.7;
/**
 * Longest piece of a line, in meters. A piece that starts behind the eye must end
 * where lines have faded, because its width on the screen means nothing there.
 */
const LONGEST = 200;
/** Nothing closer to the eye than this has a place on the screen, in meters. */
const NEAR = 4;
/** No part of a station is farther than this from the end of its cable, in meters. */
const STATION = 45;
/** Room around a mark for its light, in CSS pixels. */
const LIGHT = 8;

const { casing, core, end, border, dash, glow } = statusStyle;
const number = (v) => v.toFixed(4);
const color = (hex) => {
  const { r, g, b } = new T.Color().setStyle(hex, T.LinearSRGBColorSpace);
  return `vec3(${[r, g, b].map(number).join()})`;
};
const size = ([close, more]) => `(${number(close)}+${number(more)}*near)`;

const placeGLSL = `
// Size of the picture in its own pixels, and how many make a CSS pixel.
uniform vec3 view;
in vec4 paint;
flat out vec4 ink;
out float near;
float remoteness(float away){return smoothstep(${FADE[0]}.,${FADE[1]}.,away);}
vec4 seen(vec3 p){return projectionMatrix*viewMatrix*vec4(p,1.);}
// The same place of the picture, but some meters nearer to the eye.
vec4 nearer(vec4 place,float by){
 float away=max(place.w-min(by,.5*place.w),.01);
 place.z=(projectionMatrix[3][2]-projectionMatrix[2][2]*away)/away*place.w;
 return place;
}
`;
const coverGLSL = `
uniform vec3 view;
flat in vec4 ink;
in float near;
out vec4 color;
float cover(float inside){return clamp(inside+.5,0.,1.);}
// Lines are as good as solid long before they have their full width.
float shown(){return min(1.,2.*near);}
`;

const lineVertex = `
${placeGLSL}
// Three points in a row. three.js measures the mesh by 'position', the first.
in vec3 place,after;
in float run;
out float side,meters,scale;
vec2 spot(vec4 at){return at.xy/at.w*.5*view.xy;}
/** The way from one place to another on the screen, as far as the eye sees it. */
vec2 way(vec4 from,vec4 to){
 if(from.w<${NEAR}.||to.w<${NEAR}.)return vec2(0.);
 vec2 d=spot(to)-spot(from);
 float far=length(d);
 return far>.001?d/far:vec2(0.);
}
void main(){
 ink=paint;
 vec4 here=seen(place);
 near=remoteness(distance(place,cameraPosition));
 vec2 a=way(seen(position),here),b=way(here,seen(after)),dir=a+b;
 if(dot(a,a)<.5)a=b;
 // The two sides of a bend share its corner.
 dir=dot(dir,dir)>.01?normalize(dir):dot(a,a)>.5?a:vec2(1.,0.);
 float reach=.5*${size(casing)}*view.z+1.;
 side=sign(run)*reach;
 meters=abs(run);
 // Pixels per meter along the line, as a power of two.
 vec3 ahead=normalize(after-position)*.02*max(here.w,${NEAR}.);
 vec4 next=seen(place+ahead);
 scale=here.w>${NEAR}.&&next.w>${NEAR}.?log2(max(distance(spot(next),spot(here))/length(ahead),1e-6)):0.;
 // Before the heads of its own towers, and by more where depth is coarse.
 gl_Position=nearer(here,8.+.0015*here.w);
 gl_Position.xy+=vec2(-dir.y,dir.x)*side/max(dot(dir,a),.5)/(.5*view.xy)*here.w;
}`;
const lineFragment = `
${coverGLSL}
${marksGLSL}
in float side,meters,scale;
void main(){
 float off=abs(side),inner=.5*${size(core)}*view.z,outer=.5*${size(casing)}*view.z,fill,rim;
 if(ink.a>.5){
  vec3 mark=marks(meters,${dash[0] + dash[1]}.*view.z,scale);
  float reach=${number(dash[0] / 2)}*view.z,some=step(.02,mark.z);
  float a=length(vec2(max(mark.x-reach,0.),off)),b=length(vec2(max(mark.y-reach*mark.z,0.),off));
  fill=max(cover(inner-a),some*cover(inner*mark.z-b));
  rim=max(cover(outer-a),some*cover(outer*mark.z-b));
 }else{
  fill=cover(inner-off);
  rim=cover(outer-off);
 }
 rim*=${number(casing[2])};
 float all=fill+rim*(1.-fill);
 // What is as good as clear must not cover a line farther away.
 if(all*shown()<.04)discard;
 color=vec4(mix(${color(statusStyle.edge)},ink.rgb,fill/all),all*shown());
}`;

const endVertex = `
${placeGLSL}
// How deep the picture of the ground is, which has woods and buildings but no lifts.
uniform highp sampler2D ground;
// The share of it that holds the picture.
uniform vec4 portion;
in vec2 corner;
out vec2 spot;
flat out float open;
// How much around the middle of a mark is in view, from 0 to 1.
float inView(vec4 here){
 vec4 front=nearer(here,8.+.0015*here.w);
 vec2 middle=(front.xy/front.w*.5+.5)*view.xy;
 float deep=front.z/front.w*.5+.5,free=0.;
 for(int i=0;i<9;i++){
  vec2 at=middle+vec2(i%3-1,i/3-1)*3.*view.z;
  free+=step(deep,texelFetch(ground,ivec2(clamp(at,vec2(0.),view.xy-1.)*portion.xy),0).r);
 }
 return free/9.;
}
void main(){
 ink=paint;
 vec4 here=seen(position);
 near=remoteness(distance(position,cameraPosition));
 spot=corner*(${size(end)}+${number(border + LIGHT)});
 gl_Position=vec4(2.,2.,2.,1.);
 open=0.;
 if(here.w<${NEAR}.||near<=0.)return;
 // A mark hides as a whole, or its light would show beside a crest or a tree.
 open=smoothstep(.2,.7,inView(here));
 if(open<=0.)return;
 // It stands before the roof of its own station, from every side, and before the
 // part of its own line that it covers, which can come straight at the eye.
 float pixel=here.w/(.5*view.y*projectionMatrix[1][1])*view.z;
 gl_Position=nearer(here,${STATION}.+4.*${size(end)}*pixel);
 gl_Position.xy+=spot*view.z/(.5*view.xy)*gl_Position.w;
}`;
const endFragment = `
${coverGLSL}
in vec2 spot;
flat in float open;
void main(){
 float off=length(spot),shut=step(.5,ink.a),radius=${size(end)},half_=${number(border / 2)};
 float disc=cover((radius-off)*view.z),ring=cover((half_-abs(off-radius))*view.z);
 float bar=shut*cover((half_-length(vec2(max(abs(spot.x)-${number(end[2])},0.),spot.y)))*view.z);
 vec3 tone=mix(ink.rgb,${color(statusStyle.shutFill)},shut),line=mix(${color(statusStyle.openRim)},${color(statusStyle.shutRim)},shut);
 float mark=max(disc,ring),drawn=max(ring,bar);
 float past=max(off-radius,0.)/${number(glow / 2)};
 float light=(1.-shut)*.35*exp(-.5*past*past)*(1.-smoothstep(${number(LIGHT / 2)},${number(LIGHT)},off-radius));
 float all=mark+light*(1.-mark);
 float alpha=all*shown()*open;
 if(alpha<.004)discard;
 color=vec4(mix(ink.rgb,mix(tone,line,drawn),mark/all),alpha);
}`;

/** The points of a cable that its line needs, as [x, y, z]. */
function thin(points) {
  const at = points.flatMap(({ x, y, z }) => [x, y, z]),
    kept = bends(at, WITHIN, []),
    out = [points[0]];
  for (let i = 1, last = 0; i < points.length; i++) {
    if (!kept[i]) continue;
    const n = Math.ceil(points[last].distanceTo(points[i]) / LONGEST);
    for (let k = 1; k <= n; k++)
      out.push(points[last].clone().lerp(points[i], k / n));
    last = i;
  }
  return out.map((p) => p.toArray());
}

/**
 * Lines for `paths`, which are lifts with the `points` of their cables. Returns a
 * group to draw with the lifts.
 */
export function liftLines(paths) {
  const group = new T.Group(),
    // Both sides of each point as x, y, z and meters along the line, where the
    // sign tells the side. A corner reads the points before and after it from the
    // same numbers, so the first and the last of each line are there twice.
    places = [],
    along = [],
    ends = [],
    corners = [],
    marks = [],
    ranges = new Map();
  group.name = "Lift lines";
  for (const path of paths) {
    const points = thin(path.points),
      first = places.length / 4,
      mark = ends.length / 3;
    let meters = 1;
    [points[0], ...points, points.at(-1)].forEach((p, i, all) => {
      if (i) meters += Math.hypot(...p.map((v, k) => v - all[i - 1][k]));
      places.push(...p, -meters, ...p, meters);
    });
    for (let i = 1; i < points.length; i++) {
      const k = first + 2 * i;
      along.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
    for (const p of [points[0], points.at(-1)]) {
      const k = ends.length / 3;
      for (const corner of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        ends.push(...p);
        corners.push(...corner);
      }
      marks.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    ranges.set(path, [
      [first, 2 * points.length],
      [mark, 8],
    ]);
  }
  const uniforms = {
    view: { value: new T.Vector3(1, 1, 1) },
    ground: { value: null },
    portion: { value: new T.Vector4(1, 1, 1, 1) },
  };
  const paints = [];
  function mesh(
    name,
    attributes,
    index,
    vertexShader,
    fragmentShader,
    depthWrite,
  ) {
    const geometry = new T.BufferGeometry(),
      paint = new T.BufferAttribute(
        new Uint8Array(4 * attributes.position.count),
        4,
        true,
      );
    for (const [key, attribute] of Object.entries({ ...attributes, paint }))
      geometry.setAttribute(key, attribute);
    geometry.setIndex(index);
    paints.push(paint);
    const material = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite,
      side: T.DoubleSide,
    });
    // Shared, where the constructor would make copies.
    material.uniforms = uniforms;
    const made = new T.Mesh(geometry, material);
    made.name = name;
    made.frustumCulled = false;
    // After whatever else is transparent there, and ends over lines.
    made.renderOrder = 9 + paints.length;
    group.add(made);
  }
  const shared = new T.InterleavedBuffer(new Float32Array(places), 4),
    read = (size, from) => new T.InterleavedBufferAttribute(shared, size, from);
  // Where two lines cross, the nearer one covers the other.
  mesh(
    "Status lines",
    {
      position: read(3, 0),
      place: read(3, 8),
      run: read(1, 11),
      after: read(3, 16),
    },
    along,
    lineVertex,
    lineFragment,
    true,
  );
  mesh(
    "Status ends",
    {
      position: new T.Float32BufferAttribute(ends, 3),
      corner: new T.Int16BufferAttribute(corners, 2),
    },
    marks,
    endVertex,
    endFragment,
    false,
  );

  const ink = new T.Color(),
    shown = new Map();
  return {
    group,
    /** Show the status of one lift. One that stays the same sends nothing. */
    style(path, status) {
      const { color, shut } = liftLook(status),
        key = color + shut;
      if (shown.get(path) === key) return;
      shown.set(path, key);
      const rgba = [
        ...ink.setStyle(color, T.LinearSRGBColorSpace).toArray(),
        shut ? 1 : 0,
      ];
      ranges.get(path).forEach(([first, count], i) => {
        for (let k = first; k < first + count; k++)
          paints[i].setXYZW(k, ...rgba);
        paints[i].addUpdateRange(4 * first, 4 * count);
        paints[i].needsUpdate = true;
      });
    },
    /**
     * Fit the lines to a picture, with `ratio` of its pixels in a CSS pixel. The
     * picture of the ground has its `depth` in a `portion` of a texture.
     */
    look({ width, height }, ratio, { depth, portion }) {
      uniforms.view.value.set(width, height, ratio);
      uniforms.ground.value = depth;
      uniforms.portion.value = portion.value;
    },
  };
}
