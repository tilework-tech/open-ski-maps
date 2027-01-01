// Bumps and rock: what the ground shader makes of the whole elevation grid.
// The mesh leaves out every second height.
import { BUMP } from "./prepare.js";
import { EXAGGERATION } from "./pack.js";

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
 float bump(uvec4 six,vec4 share){
  vec4 root=(vec4(six&63u)-32.)/31.;
  return ${BUMP.toFixed(2)}*dot(root*abs(root),share);
 }
`;
// Runs before the lights. The bumps go where a pixel is as large as they are.
export const bumpsGLSL = `
 vec4 share; uvec4 cells=nearby(loc.xz/frame.x+.5,share);
 // The size of a pixel on the ground in meters, if it faced the eye.
 float pixel=length(vViewPosition)*abs(dFdx(vViewPosition.x/vViewPosition.z));
 vec3 even=(vec4(normal,0.)*viewMatrix).xyz,up=even;
 up.xz+=vec2(bump(cells>>4,share),bump(cells>>10,share))*(1.-smoothstep(8.,24.,pixel));
 up=normalize(vec3(up.xz,sqrt(max(.01,1.-dot(up.xz,up.xz)))).xzy);
 normal=normalize((viewMatrix*vec4(up,0.)).xyz);
`;
export const rockParsGLSL = `
 // Broken stone: two random numbers for the nearest of some scattered points,
 // and how far the border to the next one is.
 vec3 facet(vec2 q){
  vec2 i=floor(q),f=q-i,who=i;
  float first=8.,second=8.;
  for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){
   vec2 c=vec2(x,y),away=c+.1+.8*vec2(hash(i+c),hash(i+c+37.))-f;
   float d=dot(away,away);
   if(d<first){second=first;first=d;who=i+c;}else second=min(second,d);
  }
  return vec3(hash(who+11.),hash(who+71.),sqrt(second)-sqrt(first));
 }
 /**
  * The color of rock, and in alpha how much of it is free of snow. Where it
  * breaks through depends on the slope alone, and the noise only frays the edge.
  * Snow lies on steps between its layers.
  */
 vec4 rocks(vec3 at,vec3 up,float cliff,float pixel,float sun,vec3 toSun){
  // No rock below 33 degrees, or 29 on a cliff.
  float run=up.y*${EXAGGERATION.toFixed(2)},climb=dot(up.xz,up.xz);
  if(climb<.3*run*run)return vec4(0.);
  float steep=degrees(atan(sqrt(climb),run))+4.*cliff;
  if(steep<33.)return vec4(0.);
  // Each size of detail goes before a pixel holds half of it.
  float coarse=1.-smoothstep(3.,8.,pixel),fine=1.-smoothstep(.7,2.,pixel);
  // Turned away from the axes, or the noise would end rock along straight lines.
  vec2 on=mat2(.8,.6,-.6,.8)*at.xz,warp=on+vec2(bumps(on/9.),bumps(on.yx/9.+7.))*5.*coarse;
  vec3 block=vec3(.5),chip=block;
  if(coarse>0.)block=mix(block,facet(warp/12.),coarse);
  if(fine>0.)chip=mix(chip,facet(warp/3.9+9.),fine);
  // Layers a few meters thick dip to one side. A break shifts them.
  float layer=(at.y+dot(at.xz,vec2(.16,-.11))+13.*bumps(on/60.)+7.*bumps(on/23.)+4.*block.x+1.6*chip.y)/8.;
  float rise=fract(layer),soft=clamp(pixel/7.,.03,.5);
  float ledge=smoothstep(0.,soft,rise)*(1.-smoothstep(.26-soft,.26+soft,rise))
   *smoothstep(-.35,.1,bumps(on/38.+17.*hash(vec2(floor(layer),5.))))*coarse;
  vec2 bent=on+22.*vec2(bumps(on/37.+3.),bumps(on.yx/37.+8.));
  float fray=8.*bumps(bent/58.)+9.*bumps(bent.yx/23.)+6.*bumps(on/9.)+5.*(block.y-.5)+2.5*(chip.x-.5);
  float bare=steep-36.5+fray*smoothstep(33.,37.,steep);
  // At most as soft as the slope is short of rock at 33 degrees.
  float edge=min(.5+1.2*pixel,3.5);
  bare=smoothstep(-edge,edge,bare-ledge*mix(15.,7.,smoothstep(42.,58.,steep)));
  if(bare<=0.)return vec4(0.);
  vec3 face=normalize(up+1.3*vec3(block.x-.5,0.,block.y-.5)*coarse+.9*vec3(chip.x-.5,0.,chip.y-.5)*fine);
  // The light of the sun is already shaded. Turn it to each face.
  float lit=clamp(sun*max(dot(face,toSun),0.)/max(dot(up,toSun),.25),0.,1.);
  vec3 tone=mix(shade*vec3(.44,.4,.4),snow*vec3(.33,.37,.45),lit);
  tone*=.8+.34*hash(vec2(floor(layer),3.))+.24*(chip.y-.5)*fine;
  // Cracks, and the shadow beneath a ledge.
  tone*=1.-.2*coarse*(1.-smoothstep(.01,.04+pixel/12.,block.z))-.16*fine*(1.-smoothstep(.01,.05+pixel/3.9,chip.z));
  tone*=1.-.4*coarse*smoothstep(.8,1.,rise);
  // Wind leaves some snow on the flatter faces.
  tone=mix(tone,mix(shade,snow,sun),.55*fine*smoothstep(.72,.9,chip.x)*(1.-smoothstep(44.,58.,steep)));
  return vec4(tone,bare);
 }
`;
