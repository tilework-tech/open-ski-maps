// Bumps and rock: what the ground shader makes of the whole elevation grid.
// The mesh leaves out heights that hardly change its shape.
import { BUMP, STEPS } from "./prepare.js";
import { EXAGGERATION } from "./pack.js";
import { COMBED, USUAL } from "./snowpack.js";

// Reads the texture of `reliefPixels`. Whole numbers cannot be blended by the
// GPU, so `nearby` gets the four around a place, and `share` the part of each.
export const reliefParsGLSL = (size) => `
 uniform highp usampler2D reliefMap;
 uvec4 nearby(vec2 uv,out vec4 share){
  // The first and last heights lie on the border of the map.
  vec2 spot=clamp(uv,0.,1.)*${size - 1}.,part=fract(spot);
  ivec2 a=ivec2(spot),b=min(a+1,${size - 1});
  share=vec4((1.-part.x)*(1.-part.y),part.x*(1.-part.y),(1.-part.x)*part.y,part.x*part.y);
  return uvec4(texelFetch(reliefMap,a,0).r,texelFetch(reliefMap,ivec2(b.x,a.y),0).r,texelFetch(reliefMap,ivec2(a.x,b.y),0).r,texelFetch(reliefMap,b,0).r);
 }
 // How steep the warnings say it is, and whether there is a rollover or a cliff.
 vec3 warnings(uvec4 cells,vec4 share){
  return vec3(dot(max(vec4(cells>>1&1u),.5*vec4(cells&1u)),share),dot(vec4(cells>>2&1u),share),dot(vec4(cells>>3&1u),share));
 }
 // How well runs hold snow here: 1 on a closed one, 2 on an open one, 3 on corduroy.
 float held(uvec4 cells,vec4 share){return dot(vec4(cells>>14),share);}
 float bump(uvec4 five,vec4 share){
  vec4 root=(vec4(five&31u)-${STEPS + 1}.)/${STEPS}.;
  return ${BUMP.toFixed(2)}*dot(root*abs(root),share);
 }
`;
// Runs before the lights. The bumps go where a pixel is as large as they are.
export const bumpsGLSL = `
 vec4 share; uvec4 cells=nearby(loc.xz/frame.x+.5,share);
 // The size of a pixel on the ground in meters, if it faced the eye.
 float pixel=length(vViewPosition)*abs(dFdx(vViewPosition.x/vViewPosition.z));
 vec3 even=(vec4(normal,0.)*viewMatrix).xyz,up=even;
 up.xz+=vec2(bump(cells>>4,share),bump(cells>>9,share))*(1.-smoothstep(8.,24.,pixel));
 // Both stay as long as 1.
 up.y=sqrt(max(.01,1.-dot(up.xz,up.xz)));
 normal=(viewMatrix*vec4(up,0.)).xyz;
 // Finish with the cells and normals early. What waits until the end takes up
 // registers until then, and phones have few.
 vec3 steep=warnings(cells,share);
 float hold=held(cells,share);
`;
export const rockParsGLSL = `
 // From how many degrees beyond the usual ones rock shows, off the runs and on
 // open ones at the base, and the same at the summit. Below the square of a
 // slope in bareLeast, nothing shows anywhere.
 uniform vec4 bareFrom; uniform float bareLeast;
 // Broken stone on an upright plane, in two sizes.
 vec4 broken(vec2 q,vec2 right,vec2 down){
  return mix(EVEN,.6*textureGrad(grainMap,vec3(q/43.,1.),right/43.,down/43.)+.4*textureGrad(grainMap,vec3(q/9.7+.37,1.),right/9.7,down/9.7),shaped);
 }
 /**
  * The color of rock, and in alpha how much of it is free of snow. Where it
  * breaks through depends on the slope, on the snow at that height and on the
  * run there. The grain only frays the edge.
  * Snow fills what lies low in the rock first: its creases and the steps between
  * its beds. Right and down say how the place changes to the next pixels.
  */
 vec4 rocks(vec3 at,vec3 right,vec3 down,vec3 up,float cliff,float hold,float pixel,float sun,vec2 blot){
  // In usual snow there is no rock below 33 degrees, or 29 on a cliff.
  float run=up.y*${EXAGGERATION.toFixed(2)},climb=dot(up.xz,up.xz);
  if(climb<bareLeast*run*run)return vec4(0.);
  // The snow of a run ends in an uneven edge. Nothing adds to that on an open one,
  // and corduroy is even.
  hold=min(hold+1.2*(blot.x-.5)*min(hold,1.)*clamp(3.-hold,0.,1.),max(hold,2.));
  vec2 from=mix(bareFrom.xy,bareFrom.zw,clamp((at.y-frame.z)/frame.w,0.,1.));
  float keeps=mix(mix(from.x,from.y,.3*min(hold,1.)+.7*clamp(hold-1.,0.,1.)),${(COMBED - USUAL).toFixed(1)},clamp(hold-2.,0.,1.));
  float steep=degrees(atan(sqrt(climb),run))+4.*cliff-keeps;
  if(steep<33.)return vec4(0.);
  float start=smoothstep(33.,37.,steep),fray=11.*(blot.x-.5)+13.*(blot.y-.5),edge=min(.9+1.6*pixel,3.5);
  if(steep-36.5+(fray+16.)*start<-edge)return vec4(0.);
  // Read it from the side that the slope faces, and from both in between.
  float side=abs(up.x)-abs(up.z),much=smoothstep(-.06,.06,side);
  const vec2 dip=vec2(.16,-.11);
  float high=at.y+dot(at.xz,dip);
  // The place has no exaggeration, and its changes still do.
  right.y=right.y/${EXAGGERATION.toFixed(2)}+dot(right.xz,dip);
  down.y=down.y/${EXAGGERATION.toFixed(2)}+dot(down.xz,dip);
  vec4 cut=vec4(0.),other=cut;
  if(much<1.)cut=broken(vec2(at.x,high),right.xy,down.xy);
  if(much>0.)other=broken(vec2(at.z,high),right.zy,down.zy);
  vec3 lean=mix(vec3(cut.rg-.50196,0.),vec3(0.,other.gr-.50196),much);
  cut=mix(cut,other,much);
  // Beds run through the whole mountain, each as long as a cliff. From afar they
  // take over from the broken stone, which would show that it repeats.
  vec4 bed=mix(EVEN,textureLod(grainMap,vec3((at.x+at.z)/810.,high/230.,1.),log2(pixel)+.3),shaped);
  float afar=smoothstep(.4,2.6,pixel);
  cut.ba=mix(cut.ba+.5*(bed.ba-.5),bed.ba+.5*(cut.ba-.5),afar);
  lean.xz*=1.-.8*afar;
  lean.y+=(bed.g-.50196)*(.4+.6*afar);
  float free=steep-36.5+(fray+24.*(cut.b-.5)+.5)*start,bare=smoothstep(-edge,edge,free);
  if(bare<=0.)return vec4(0.);
  // Only what turns a face to the side tilts it.
  lean-=up*dot(lean,up);
  vec3 face=normalize(up-7.*lean);
  // The light of the sun is already shaded. Turn it to each face.
  float lit=clamp(sun*max(dot(face,toSun),0.)/max(dot(up,toSun),.25),0.,1.);
  vec3 tone=mix(shade*vec3(.44,.41,.42),snow*vec3(.35,.375,.43),lit);
  // Faces keep their form in the shade too, where the sky lights what looks up.
  tone*=1.+.6*dot(face-up,normalize(vec3(toSun.x,.9,toSun.z)));
  tone*=(.19+1.3*cut.a+.22*cut.b)*mix(vec3(.97,1.,1.04),vec3(1.07,1.,.93),blot.y);
  float close=1.-smoothstep(.6,1.8,pixel);
  // Wind leaves snow where the rock looks up, and rock is darker beside it.
  float settled=smoothstep(.1,.3,face.y-up.y+.3*(.5-cut.b))*(1.-smoothstep(46.,62.,steep))*close;
  tone*=1.-.22*close*(1.-smoothstep(0.,4.,free));
  return vec4(mix(tone,mix(shade,snow,sun),.66*settled),bare);
 }
`;
