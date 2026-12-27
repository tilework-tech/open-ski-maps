import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group,
  Mesh, MeshStandardMaterial, ShapeGeometry, Vector3
} from 'three'
import { FontLoader } from 'three/addons/loaders/FontLoader.js'
import face from 'three/examples/fonts/helvetiker_bold.typeface.json' with {type:'json'}

const font = new FontLoader().parse(face)
const paint = (color, metalness = .28, roughness = .51) =>
  new MeshStandardMaterial({ color, metalness, roughness })
const steel = paint(0xa8b6bf,.48), light = paint(0xd1d9dc,.38)
const grey = paint(0x5c707c), slate = paint(0x31414d), dark = paint(0x18242e)
const rubber = paint(0x131920,0), cement = paint(0x928d83,.02)
const amber = paint(0xffad27), white = paint(0xf9fcfa), blue = paint(0x36affe)
const pane = paint(0x234362,.38,.17), red = paint(0xff3531)
const lamp = paint(0xfff9ca)
lamp.emissive.setHex(0xffba61)
const unitY = new Vector3(0,1,0)
const sides = [-1,1]

function place(g, child, x,y,z) {
  child.position.set(x,y,z)
  g.add(child)
  return child
}
const group = (g,...xyz) => place(g,new Group(),...xyz)
const mesh = (g,m,geo,...xyz) => place(g,new Mesh(geo,m),...xyz)
const box = (g,m,x,y,z,a,b,c) => mesh(g,m,new BoxGeometry(a,b,c),x,y,z)
const round = (g,m,x,y,z,r,h,n=16,top=r) =>
  mesh(g,m,new CylinderGeometry(top,r,h,n),x,y,z)
function beam(g,m,start,end,width,depth=width) {
  const a=new Vector3(...start), b=new Vector3(...end)
  const center=a.clone().lerp(b,.5)
  const bar=box(g,m,...center.toArray(),width,a.distanceTo(b),depth)
  bar.quaternion.setFromUnitVectors(unitY,b.sub(a).normalize())
  return bar
}
function lettering(g,str,m,h,x,y,z,side,limit=Infinity) {
  const geo = new ShapeGeometry(font.generateShapes(str,h),3)
  geo.computeBoundingBox()
  const w=geo.boundingBox.max.x-geo.boundingBox.min.x
  const label=mesh(g,m,geo.center(),x,y,z)
  label.scale.x=Math.min(1,limit/w)
  if(side<0) label.rotation.y=Math.PI
}
function ladder(g,x,lo,hi) {
  for(const s of sides) {
    box(g,steel,x,(lo+hi)/2,.245*s,.057,hi-lo,.045)
    for(let y=lo+.35;y<hi-.4;y+=1.9) box(g,grey,x*.69,y,.245*s,.39,.06,.054)
  }
  for(let y=lo+.12;y<hi;y+=.305)box(g,light,x,y,0,.035,.036,.49)
}
function bogie(g,s,x) {
  const axle=(parent,mat,u,v,w,r,len,n=12)=>{
    round(parent,mat,u,v,w,r,len,n).rotation.x=Math.PI/2
  }
  const truck=group(g,x,0,0)
  const wheel=group(truck,0,0,0)
  wheel.name='Wheel'
  axle(wheel,rubber,0,0,0,.25,.125,20)
  for(const j of sides)axle(wheel,steel,0,0,.079*j,.265,.036,20)
  axle(wheel,grey,0,0,.103*s,.197,.024,16)
  axle(wheel,light,0,0,.129*s,.083,.062)
  for(let k=0;k<5;k++){
    const a=k*2*Math.PI/5
    axle(wheel,slate,.142*Math.cos(a),.142*Math.sin(a),.118*s,.034,.015,6)
  }
  axle(truck,grey,0,0,-.15*s,.064,.19)
}

export function tower(i) {
  const root=new Group()
  root.name='Line tower'
  box(root,cement,0,-7.8,0,1.53,.4,1.53)
  box(root,grey,0,-7.55,0,1,.1,1)
  round(root,steel,0,-4.01,0,.396,7.0,20,.323)
  for(const y of [-7.45,-4.65,-1.9,-.59]) round(root,grey,0,y,0,.412+(y+7.45)*(-.009),.065)
  for(const s of sides)for(const j of sides) {
    round(root,steel,.42*s,-7.44,.42*j,.055,.125,6)
    beam(root,steel,[.42*s,-7.5,.32*j],[.23*s,-7.05,.23*j],.084)
  }
  ladder(root,-.535,-7.4,1.72)
  if(i===0) round(root,rubber,0,-6.59,0,.565,1.87,20)
  box(root,steel,0,-.52,0,.54,.329,4.96)
  box(root,light,0,1.47,0,.15,.137,6.58)
  for(const s of sides) {
    box(root,grey,s*.328,-.33,0,.23,.073,4.59)
    for(const z of [-2.2,-1.12,1.12,2.2])
      box(root,light,s*.45,.212,z,.043,1.1,.043)
    for(const y of [.21,.73]) box(root,light,s*.45,y,0,.045,.04,4.44)
    beam(root,steel,[0,-.41,2.31*s],[0,1.48,2.86*s],.153)
    beam(root,steel,[0,-.4,.08*s],[0,1.45,2.64*s],.093)
    box(root,dark,0,1.34,s*2.98,.16,.145,.076)
    box(root,white,.09*s,1.285,.66,.035,.3,.4)
    const number=group(root,.115*s,1.285,.66)
    number.rotation.y=s*Math.PI/2
    lettering(number,'13',dark,.2,0,0,0,1)
    // Tread tangent to the 60 mm haul rope on the inclined span.
    const bank=group(root,0,0,s*3)
    bank.rotation.z=Math.atan(.24)
    const chassis=group(bank,0,-.28,0)
    box(chassis,grey,0,-.32,-.39*s,.29,.36,.59)
    box(chassis,slate,0,-.338,-.235*s,2.67,.166,.116)
    for(const a of sides) {
      const x=1.21*a
      box(chassis,steel,x,-.19,-.212*s,1.41,.145,.101)
      box(chassis,grey,x,-.26,-.215*s,.22,.253,.116)
      for(const b of sides) {
        const pivot=x+.605*b
        box(chassis,steel,pivot,-.032,-.195*s,.811,.165,.1)
        box(chassis,grey,pivot,-.115,-.205*s,.145,.21,.124)
        for(const c of sides)bogie(chassis,s,pivot+.293*c)
      }
      box(chassis,light,x,.254,-.55*s,2.37,.08,.32)
      for(const j of [.31,1.54,2.29]) {
        box(chassis,steel,a*j,.69,-.69*s,.042,.928,.042)
        beam(chassis,grey,[a*j,.25,-.616*s],[a*j,-.07,-.21*s],.064)
      }
    }
    for(const y of [.746,1.143])box(chassis,steel,0,y,-.69*s,4.62,.042,.045)
  }
  return root
}

// Connect successive longitudinal strips to form the vaulted roof and raked ends.
function strip(g,m,a,b,c,d) {
  const geo = new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute([...a,...b,...c,...d],3))
  const corners=[a,b,c,d].map(p=>new Vector3(...p))
  const triangles=[]
  for(const [u,v,w] of [[0,2,1],[0,3,2]]){
    if(corners[v].clone().sub(corners[u]).cross(corners[w].clone().sub(corners[u])).lengthSq()>1e-12)triangles.push(u,v,w)
  }
  geo.setIndex(triangles)
  geo.computeVertexNormals()
  return mesh(g,m,geo,0,0,0)
}
function enclosure(g,i) {
  const competition=i===0, dome=i===1
  const radius=5.29, eave=1.89
  const height=dome?2.83:competition?2.39:1.95
  const roofMaterial=dome?steel:slate
  const front=-11, rear=6, center=(front+rear)/2
  const lip=competition?0:.7
  const n=24
  box(g,steel,center,.562,0,17-2*lip,.225,10.46)
  box(g,dark,center,.742,0,17-2*lip,.138,10.52)
  box(g,dark,center,1.349,0,16.92-2*lip,1.08,10.53)
  for(const s of sides) {
    const x=center+s*8.5
    const base=x-s*lip
    strip(g,slate,[base,.63,-radius*s],[base,.63,radius*s],[x,eave,radius*s],[x,eave,-radius*s])
    for(const j of sides) {
      const z=radius*j
      beam(g,steel,[base,.612,z],[x,eave,z],.094)
      if(lip) {
        const pts=[[base,.63,z],[x,eave,z],[base,eave,z]]
        if(j*s>0) pts.reverse()
        strip(g,dark,...pts,pts[2])
      }
    }
    for(let k=0;k<n;k++){
      const profile=t=>[x,eave+height*Math.sin(t*Math.PI/n),radius*Math.cos(t*Math.PI/n)*s]
      const a=profile(k), b=profile(k+1)
      const rake=competition?0:.39
      a[0]-=s*rake*(a[1]-eave)/height
      b[0]-=s*rake*(b[1]-eave)/height
      // End glazing, trim, and curved longitudinal roof panels.
      strip(g,pane,a,b,[b[0],eave,b[2]],[a[0],eave,a[2]])
      beam(g,light,a,b,.105)
      if(s>0){
        const left=p=>[2*center-p[0],p[1],p[2]]
        strip(g,k<2||k>n-3?dark:roofMaterial,a,left(a),left(b),b)
        for(let r=1;r<14;r++) {
          const ribX=front+.5+16*r/14
          beam(g,grey,[ribX,a[1],a[2]],[ribX,b[1],b[2]],.052,.057)
        }
      }
    }
    box(g,steel,x,eave,0,.1,.112,10.6)
    for(let z=-4.5;z<=4.5;z+=.9) {
      const rise=height*Math.sqrt(1-(z/radius)**2)
      beam(g,grey,[x,eave,z],[x-(competition?0:.39)*s*rise/height,eave+rise,z],.074)
    }
    for(let row=1;row<=2;row++){
      const z=radius*Math.sqrt(1-(row/3)**2)
      box(g,grey,x-s*(competition?0:.39)*row/3,eave+height*row/3,0,.069,.071,z*2)
    }
    box(g,grey,center,eave,radius*s,17,.089,.115)
    box(g,light,center,.603,radius*s,17-2*lip,.214,.104)
    for(let u=front+lip+.09;u<rear-lip;u+=.158)
      box(g,slate,u,1.34,5.275*s,.029,1.047,.032)
    const badge=group(g,center-5.52*s,1.33,5.31*s)
    if(s<0) badge.rotation.y=Math.PI
    box(badge,white,0,.04,0,.66,.689,.05)
    box(badge,dark,0,.04,.029,.568,.593,.025)
    for(const j of sides) {
      beam(badge,white,[0,.015,.055],[j*.244,-.131,.055],.059)
      beam(badge,paint(0x83be40),[0,.183,.055],[j*.244,.044,.055],.066)
    }
    const label=['K-1 gondola','SNOWDON SIX EXPRESS','skye peak express',null,'Skyeship'][i]
    if (label) lettering(g,label,i===2?red:blue,i===1?.505:.64,center+s*[-2.43,.071,-.29,0,-2.1][i],1.33,5.34*s,s,[5.18,10.08,9.47,0,6.2][i])
  }
}

function drive(g) {
  const wheel=group(g,0,.03,0)
  wheel.name='Bullwheel'
  round(wheel,grey,0,.135,0,.51,.48,24)
  for(let k=0;k<36;k++){
    const arm=group(wheel,0,0,0)
    arm.rotation.y=k*Math.PI/18
    box(arm,grey,2.906,0,0,.134,.166,.51)
    for(const s of sides)box(arm,steel,2.9,.104*s,0,.185,.042,.508)
    if(k%3===0)box(arm,steel,1.6,0,0,2.54,.198,.139)
  }
  for(const s of sides) {
    box(g,grey,-5.45,.382,2.79*s,10.92,.128,.154)
    for(let j=0;j<18;j++){
      const x=-.33-.6*j
      round(g,rubber,x,.286,2.54*s,.252,.121)
      round(g,steel,x,.215,2.54*s,.119,.057,8)
    }
    for(const x of [-9,-5,-1,3]) {
      box(g,grey,x,.411,s*4.58,1.41,.084,.224)
      box(g,lamp,x,.36,s*4.58,1.25,.034,.171)
    }
  }
}
export function terminal(i) {
  const station=new Group()
  station.name=['Competition','Snowdon Six','Omega','Chair','Skyeship'][i]+' terminal'
  enclosure(station,i)
  drive(station)
  box(station,grey,-2.55,-4.56,0,16.8,.34,11.14)
  box(station,light,-2.55,-4.37,0,16.75,.04,11.08)
  for(const s of sides) {
    box(station,slate,-5.12,-4.345,3*s,11.48,.014,3.64)
    box(station,amber,-5.12,-4.334,4.76*s,11.44,.013,.089)
    box(station,steel,-2.55,-4.82,4.26*s,16.37,.23,.26)
    for(const x of [-9.46,-2.55,4.36]) {
      box(station,cement,x,-10.46,4.26*s,.59,11.08,.59)
      beam(station,grey,[x,-5.98,4.26*s],[x+1.28,-4.78,4.26*s],.137)
      beam(station,grey,[x,-5.98,4.26*s],[x-1.28,-4.78,4.26*s],.137)
    }
  }
  for(let j=-4;j<=4;j++)box(station,steel,5.66,-3.83,1.33*j,.065,1.06,.065)
  for(const y of [-3.79,-3.31])box(station,steel,5.66,y,0,.065,.065,10.67)
  for(const s of sides) {
    const x=-4.42+4.19*s
    const foot=x-(i===2?1.76:0)*s
    box(station,cement,foot,-10.11,0,1.67,11.78,1.71)
    box(station,grey,foot,-4.19,0,1.36,.14,1.32)
    if(i===0) round(station,steel,x,-1.996,0,.47,4.45,20)
    else beam(station,steel,[foot,-4.22,0],[x,.224,0],1.025,.93)
    box(station,grey,x,.295,0,1.62,.325,1.28)
    for(const j of sides) {
      beam(station,grey,[x,-.65,0],[x+j*1.14,.37,0],.231,.394)
      for(const k of sides)round(station,light,foot+.57*j,-4.08,.57*k,.073,.102,6)
    }
  }
  return station
}
