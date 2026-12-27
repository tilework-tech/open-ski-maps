import * as T from 'three'
import {model} from './models/index.js'
import {batch} from './models/parts.js'

const R=3, L=68, arc=R*Math.PI, loop=(L+arc)*2
// Two horizontal approaches, with eased slope changes clear of the sheave trains.
export function elevation(x){
  const t=Math.abs(x)
  return Math.sign(x)*.24*(t<18?t:t<22?t-(t-18)**2/8:20)
}
export function route(u){
  let s=((u%1+1)%1)*loop
  const side=s<L+arc?1:-1
  if(side<0)s-=L+arc
  if(s<L){
    const x=side*(s-L/2)
    return new T.Vector3(x,elevation(x),side*R)
  }
  const a=(s-L)/R
  return new T.Vector3(side*(L/2+R*Math.sin(a)),side*4.8,side*R*Math.cos(a))
}

function landscape(){
  const g=new T.Group()
  const snow=new T.MeshStandardMaterial({color:0xc1cee5,roughness:1,flatShading:true})
  const shade=new T.MeshStandardMaterial({color:0x28505a,roughness:.95,flatShading:true})
  let seed=325
  const rand=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296)
  function level(x,z){
    return elevation(x)-8+.22*Math.sin(x*.46+z*.32)+Math.max(0,Math.abs(z)-5)*.09*Math.sin(x*.28+z*.12)
  }
  const surface=new T.PlaneGeometry(96,44,48,22).rotateX(-Math.PI/2)
  const pos=surface.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i)
    pos.setY(i,level(x,z)+(Math.abs(z)>6?rand()*.7:0))
  }
  surface.computeVertexNormals()
  g.add(new T.Mesh(surface,snow))
  // A closed cut through the snow and rock keeps the span readable from below.
  const perimeter=[]
  for(let i=0;i<49;i++)perimeter.push(i)
  for(let j=1;j<=22;j++)perimeter.push(j*49+48)
  for(let i=47;i>=0;i--)perimeter.push(22*49+i)
  for(let j=21;j>0;j--)perimeter.push(j*49)
  const side=(depthA,depthB,color)=>{
    const verts=[]
    const at=(i,depth)=>[pos.getX(i),pos.getY(i)-depth,pos.getZ(i)]
    perimeter.forEach((i,k)=>{
      const j=perimeter[(k+1)%perimeter.length]
      verts.push(...at(i,depthA),...at(j,depthA),...at(j,depthB),...at(i,depthA),...at(j,depthB),...at(i,depthB))
    })
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
    geo.computeVertexNormals()
    g.add(new T.Mesh(geo,new T.MeshStandardMaterial({color,side:T.DoubleSide})))
  }
  side(0,.54,0xc5d5e9)
  side(.54,2.7,0x49445b)
  side(2.7,3.3,0x222838)
  const base=surface.clone()
  base.translate(0,-3.3,0)
  g.add(new T.Mesh(base,new T.MeshStandardMaterial({color:0x252739,side:T.BackSide})))
  const conifer=new T.ConeGeometry(1,1,6)
  for(let i=0;i<230;i++){
    const x=rand()*94-47,z=(rand()>.32?-1:1)*(8+rand()*13)
    const h=(z>0?2:3.5)*(.5+rand())
    for(let j=0;j<3;j++)for(const cap of [false,true]){
      const t=new T.Mesh(conifer,cap?snow:shade)
      const w=h*(.27-j*.054)*(cap?.78:1)
      t.position.set(x,level(x,z)+h*(.22+.245*j+(cap?.137:0)),z)
      t.scale.set(w,h*(cap?.336:.5),w)
      g.add(t)
    }
  }
  return batch(g)
}
// Copies use identical rigid geometry. Only their transforms change along the line.
function repeated(group,roots){
  const drawables=[]
  roots.forEach((root,i)=>{
    root.updateWorldMatrix(true,true)
    let k=0
    root.traverse(o=>{
      if(!o.isMesh)return
      if(i===0){
        const inst=new T.InstancedMesh(o.geometry,o.material,roots.length)
        inst.frustumCulled=false
        inst.castShadow=o.castShadow
        inst.receiveShadow=true
        inst.instanceMatrix.setUsage(T.DynamicDrawUsage)
        group.add(inst)
        drawables.push({inst,nodes:[]})
      }
      o.visible=false
      drawables[k++].nodes.push(o)
    })
  })
  const inverse=new T.Matrix4(),local=new T.Matrix4()
  return ()=>{
    group.updateWorldMatrix(true,true)
    inverse.copy(group.matrixWorld).invert()
    for(const {inst,nodes} of drawables){
      nodes.forEach((o,j)=>inst.setMatrixAt(j,local.multiplyMatrices(inverse,o.matrixWorld)))
      inst.instanceMatrix.needsUpdate=true
    }
  }
}

export function span(i){
  const group=new T.Group(),wheels=[],cars=[]
  const mast=model(i,'tower'),station=model(i,'terminal')
  for(const sign of [-1,1]){
    const m=mast.clone(),s=station.clone()
    m.position.set(13*sign,elevation(13*sign),0)
    s.position.set(34*sign,elevation(34*sign),0)
    if(sign<0)s.rotation.y=Math.PI
    group.add(m,s)
    m.traverse(o=>{if(o.name==='Wheel')wheels.push(o)})
  }
  const points=Array.from({length:420},(_,k)=>route(k/420))
  const path=new T.CatmullRomCurve3(points,true)
  const cable=new T.Mesh(new T.TubeGeometry(path,520,.03,6,true),new T.MeshStandardMaterial({color:0x202635}))
  group.add(cable,landscape())
  const car=model(i,'carrier')
  for(let j=0;j<10;j++){
    const c=car.clone()
    cars.push(c)
    group.add(c)
  }
  // A lower conveyor speed on the return arcs compresses spacing inside the terminals.
  const speed=3.6,slow=1.55,period=2*(L/speed+arc/slow)
  const drive=group.getObjectsByProperty('name','Bullwheel')
  const spin=wheels.map(w=>-Math.sign(w.getWorldPosition(new T.Vector3()).z)*speed/.25)
  const syncCars=repeated(group,cars)
  const syncLeft=repeated(group,wheels.filter((_,i)=>spin[i]>0))
  const syncRight=repeated(group,wheels.filter((_,i)=>spin[i]<0))
  const update=t=>{
    cars.forEach((c,j)=>{
      const time=(t+(j+.31)*period/cars.length)%period
      const leg=time%(period/2)
      const u=((time>=period/2?L+arc:0)+Math.min(L,leg*speed)+Math.max(0,leg-L/speed)*slow)/loop
      c.position.copy(route(u))
      const dir=route(u+.0001).sub(route(u-.0001))
      c.rotation.y=-Math.atan2(dir.z,dir.x)
    })
    wheels.forEach((w,j)=>{w.rotation.z=t*spin[j]})
    drive.forEach(w=>{w.rotation.y=t*speed/R})
    syncCars()
    syncLeft()
    syncRight()
  }
  update(0)
  return {group,wheels,cars,update,period}
}
