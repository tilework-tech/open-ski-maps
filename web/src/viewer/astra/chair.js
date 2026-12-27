import {Group, Mesh, MeshStandardMaterial, Vector3, CylinderGeometry, TubeGeometry,
  BoxGeometry, CatmullRomCurve3, BufferGeometry, Float32BufferAttribute, DoubleSide} from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

const vec = a => new Vector3(...a)
const mat = (color, metalness, roughness) => new MeshStandardMaterial({color, metalness, roughness})
const zinc = mat(0xb8c3cd, .62, .36)
const steel = mat(0x667381, .72, .31)
const rubber = mat(0x14191f, .08, .58)
const vinyl = mat(0x343943, .11, .47)
const trim = mat(0x232932, .31, .31)
const white = mat(0xf4f7fb, .21, .33)
const glass = new MeshStandardMaterial({color:0x085af8, transparent:true, opacity:.61,
  metalness:.14, roughness:.14, side:DoubleSide, depthWrite:false})

function add(parent, object, pos) {
  object.position.set(...pos)
  parent.add(object)
  return object
}
function group(parent, name, pos) {
  const g=add(parent,new Group(),pos)
  g.name=name
  return g
}
function box(parent, material, pos, size, radius=0, angle=0) {
  const geometry = radius ? new RoundedBoxGeometry(...size,1,radius) : new BoxGeometry(...size)
  const mesh = add(parent,new Mesh(geometry,material),pos)
  mesh.rotation.z=angle
  return mesh
}
function rod(parent, material, start, end, radius, sides=10) {
  const delta=vec(end).sub(vec(start))
  const geometry=new CylinderGeometry(radius,radius,delta.length(),sides)
  const mesh=add(parent,new Mesh(geometry,material),vec(start).lerp(vec(end),.5).toArray())
  mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),delta.normalize())
  return mesh
}
function pipe(parent, material, points, radius, segments) {
  const path=new CatmullRomCurve3(points.map(vec))
  const geometry=new TubeGeometry(path,segments,radius,10,false)
  return add(parent,new Mesh(geometry,material),[0,0,0])
}

function hanger(root, width) {
  const assembly=group(root,'Grip and suspension',[0,0,0])
  box(assembly,steel,[0,.005,0],[.41,.132,.13],.024)
  rod(assembly,zinc,[0,0,-.075],[0,0,.29],.073,16)
  rod(assembly,steel,[0,.02,.09],[0,.24,.47],.033)
  // Spring stack on the detachable grip actuator
  for(let i=0;i<9;i++) {
    const z=.184+i*.031, y=.02+(z-.09)*.579
    rod(assembly, rubber,[0,y,z],[0,y+.011,z+.019],.078,12)
  }
  rod(assembly,steel,[0,-.02,.21],[0,-.02,.6],.026)
  rod(assembly,rubber,[-.042,-.02,.6],[.042,-.02,.6],.061,14)
  for(const s of [-1,1]) {
    rod(assembly,zinc,[s*.145,.04,0],[s*.385,.04,0],.023)
    rod(assembly,rubber,[s*.307,.022,-.045],[s*.307,.022,.045],.063,14)
    rod(assembly,steel,[s*.307,.022,-.05],[s*.307,.022,.05],.029)
  }
  pipe(assembly,zinc,[[0,0,.22],[0,-.25,.42],[0,-.55,.44],[0,-.77,.34],[0,-.916,0]],.065,18)
  rod(assembly,steel,[-.12,-.916,0],[.12,-.916,0],.09,16)
  rod(assembly,zinc,[-.135,-.916,0],[.135,-.916,0],.043,6)
  for(const s of [-1,1]) {
    box(assembly,steel,[s*.069,-.48,.43],[.018,.135,.111],.007)
    for(const y of [-.518,-.442]) rod(assembly,zinc,[s*.075,y,.43],[s*.09,y,.43],.018,6)
  }
  const bracket=width*.62
  box(assembly,steel,[0,-1.058,0],[.093,.065,bracket*2])
  for(const s of [-1,1]) {
    box(assembly,zinc,[0,-.99,s*bracket*.5],[.111,.11,bracket+.04]).rotation.x=s*Math.atan(.15/bracket)
    box(assembly,steel,[0,-1.103,s*bracket],[.165,.208,.153],.014)
    for(const y of [-1.046,-1.166]) rod(assembly,zinc,[-.09,y,s*bracket],[.09,y,s*bracket],.028,6)
  }
  pipe(assembly,rubber,[[.064,-.145,.35],[.067,-.63,.45],[.07,-.922,.55],
    [.074,-1.022,width-.26],[.073,-1.17,width],[0,-1.61,width+.045],[-.26,-2.12,width]],.009,30)
}

function canopy(root, width) {
  const hood=group(root,'Hood',[-.26,-2.12,0])
  // Sweep an elliptical section across the cabin, curling it around each hinge.
  const side=[[.019,width],[.57,width],[.81,width-.003],[.89,width-.016],[.95,width-.049],
    [.98,width-.099],[.995,width-.174],[1,width-.31]]
  const rows=[...side.map(([r,z])=>[r,-z]),[1.017,-.81],[1.023,0],[1.017,.81],...side.reverse()]
  const steps=24, vertices=[], indices=[]
  const point=([r,z],i)=>{
    const angle=-.72+2.36*i/steps
    return [.89*r*Math.cos(angle),.835*r*Math.sin(angle),z]
  }
  for(let j=0;j<rows.length;j++) {
    for(let i=0;i<=steps;i++) {
      vertices.push(...point(rows[j],i))
      if(i && j) {
        const k=j*(steps+1)+i
        indices.push(k-steps-2,k-steps-1,k,k-steps-2,k,k-1)
      }
    }
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  add(hood,new Mesh(geometry,glass),[0,0,0])
  for(const edge of [0,steps]) pipe(hood,rubber,rows.map(row=>point(row,edge)),edge ? .019 : .026,42)
  for(const s of [-1,1]) {
    const z=s*width
    rod(hood,trim,[0,0,z-.038],[0,0,z+.038],.107,16)
    rod(hood,steel,[0,0,z-.051],[0,0,z+.051],.063,16)
    rod(hood,zinc,[0,0,z-.062],[0,0,z+.062],.029,6)
  }
}

function bench(root, count, pitch, accent) {
  const six=count===6
  const span=count*pitch
  box(root,trim,[0,-2.795,0],[.59,.089,span+.075],.035)
  for(const x of [-.215,.213]) rod(root,zinc,[x,-2.84,-span/2-.08],[x,-2.84,span/2+.08],.034)
  for(const y of [-2.5,-2.087]) {
    const x=-.35-(y+2.5)*.18
    rod(root,steel,[x,y,-span/2-.06],[x,y,span/2+.06],.031)
  }
  for(let i=0;i<count;i++) {
    const z=(i+.5-count/2)*pitch
    const seat=group(root,'Seat '+(i+1),[0,-2.707,z])
    const cushion=box(seat,vinyl,[.019,0,0],[.59,.134,pitch-.008],.048,.055)
    const back=box(seat,vinyl,[-.281,.337,0],[.129,.677,pitch-.008],.049,.18)
    for(const part of [cushion,back]) {
      const p=part.geometry.attributes.position
      for(let j=0;j<p.count;j++) {
        const rise=.026*Math.pow(2*p.getZ(j)/pitch,4)
        if(part===back) p.setX(j,p.getX(j)+rise)
        else p.setY(j,p.getY(j)+rise)
      }
      part.geometry.computeVertexNormals()
    }
    box(seat,trim,[-.344,.687,0],[.14,.149,pitch-.006],.041,.18)
    box(seat,accent,[-.275,.638,0],[.009,.016,pitch-.061],0,.18)
    if(!six) {
      for(const side of [-1,1]) {
        const z=side*(pitch/2-.054)
        box(seat,trim,[-.223,.343,z],[.063,.56,.067],.029,.18)
        box(seat,trim,[.04,.067,z],[.479,.041,.067],.018,.055)
      }
    }
    box(seat,rubber,[.308,.023,0],[.034,.068,pitch-.031],.016)
  }
  // Backboard with a geometric mountain shield and two stripes
  const board=group(root,'Backboard',[-.442,-2.316,0])
  board.rotation.z=.18
  box(board,trim,[0,0,0],[.049,six ? .573 : .36,span],.024)
  for(const s of [-1,1]) {
    box(board,accent,[-.026,0,s*span*.277],[.007,.032,span*.396])
    box(board,white,[-.031,.022,s*.051],[.008,.028,.137]).rotation.x=s*.61
    box(board,accent,[-.031,-.036,s*.051],[.008,.037,.137]).rotation.x=s*.61
  }
}

function restraint(root,count,pitch) {
  const half=count*pitch/2+.02
  const bar=group(root,'Bar',[-.26,-2.12,0])
  pipe(bar,steel,[[0,0,-half],[.21,-.15,-half],[.604,-.229,-half],[.68,-.23,-half+.091],
    [.68,-.23,0],[.68,-.23,half-.091],[.604,-.229,half],[.21,-.15,half],[0,0,half]],.024,40)
  for(let i=0;i<count/2;i++) {
    const z=Math.min(2*i+1-count/2,count/2-1)*pitch
    rod(bar,steel,[.68,-.23,z-.048],[.68,-.23,z+.048],.047,16)
    pipe(bar,zinc,[[.68,-.23,z],[.676,-.54,z],[.714,-.67,z],[.85,-1.13,z]],.021,10)
    rod(bar,steel,[.85,-1.13,z-.04],[.85,-1.13,z+.04],.036,12)
    rod(bar,steel,[.85,-1.13,z-.3],[.85,-1.13,z+.3],.022)
    for(const s of [-1,1]) {
      rod(bar,rubber,[.68,-.23,z+s*.055],[.68,-.23,z+s*(pitch-.055)],.037)
      box(bar,rubber,[.85,-1.123,z+s*.164],[.142,.042,.293],.016)
      for(let j=-1;j<=1;j++) box(bar,trim,[.85+j*.04,-1.1,z+s*.164],[.012,.007,.25])
    }
  }
}

export function chair(n, bubble=n===6) {
  const six=n===6,pitch=six ? .54 : .545,half=n*pitch/2,width=half+.173
  const root=new Group()
  root.name=six?'Snowdon Six':'Skye Peak Express'
  const accent=mat(six?0x1883ea:0xe43632,.13,.33)
  hanger(root,width)
  rod(root,zinc,[0,-1.142,-width+.329],[0,-1.142,width-.329],.05)
  for(const s of [-1,1]) {
    const z=s*width
    pipe(root,zinc,[[0,-1.142,z-s*.33],[0,-1.166,z-s*.178],[0,-1.258,z-s*.065],
      [-.025,-1.432,z],[-.26,-2.12,z],[-.33,-2.51,z],[-.276,-2.74,z-s*.021],
      [-.164,-2.835,z-s*.123],[.213,-2.84,z-s*.123]],.05,32)
    rod(root,steel,[-.26,-2.12,z-s*.173],[-.26,-2.12,z+s*.069],.043)
    rod(root,zinc,[-.26,-2.12,z+s*.07],[-.26,-2.12,z+s*.084],.031,6)
    for(const y of [-1.774,-1.888]) {
      const x=-.025-(Math.abs(y)-1.432)*.334
      rod(root,steel,[x+.009,y+.027,z],[x-.009,y-.027,z],.062,16)
      rod(root,zinc,[x,y,z+s*.055],[x,y,z+s*.072],.018,6)
    }
    const inner=s*(half+.047)
    box(root,trim,[.008,-2.612,inner],[.596,.325,.081],.04)
    box(root,rubber,[.008,-2.45,inner],[.616,.071,.104],.034)
    rod(root,steel,[-.26,-2.12,inner],[-.258,-2.52,inner],.03)
    for(const x of [-.19,.16]) rod(root,steel,[x,-2.59,inner],[x,-2.59,inner+s*.05],.018,6)
  }
  bench(root,n,pitch,accent)
  restraint(root,n,pitch)
  if(bubble) canopy(root,width-.092)
  return root
}
