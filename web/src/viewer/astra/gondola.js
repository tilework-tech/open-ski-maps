import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

export function gondola(){
  const group=new T.Group()
  group.name='K-1 • Cabin 53'
  const v=(...xyz)=>new T.Vector3(...xyz)
  const coat=(color,metalness=.18,roughness=.38,extra={})=>new T.MeshStandardMaterial({color,metalness,roughness,...extra})
  const midnight=coat(0x192832), enamel=coat(0x334e60,.44,.28), edge=coat(0x597487,.48,.26)
  const rubber=coat(0x101922,.05,.65), steel=coat(0xa1b3bb,.68,.29), bright=coat(0xd4deda,.56,.24)
  const upholstery=coat(0x462f28,.08,.7,{emissive:0x371909})
  const amber=coat(0xffdf9e,0,.4,{emissive:0xffab45,emissiveIntensity:1.4})
  const glass=coat(0x2c536c,.36,.15,{transparent:true,opacity:.65,depthWrite:false,side:T.DoubleSide,emissive:0x231306})
  const shine=coat(0xa9dff3,.05,.3,{transparent:true,opacity:.12,depthWrite:false,side:T.DoubleSide})
  const white=coat(0xfff9df,.03,.4,{emissive:0x484038,side:T.DoubleSide})
  const blue=coat(0x009fea,0,.5,{side:T.DoubleSide}),green=coat(0xa2d72a,0,.5,{side:T.DoubleSide})
  function put(geo,m,pos=[0,0,0],name=''){
    const o=new T.Mesh(geo,m)
    o.position.set(...pos)
    o.name=name
    group.add(o)
    return o
  }
  function box(m,p,a,b,c,r=0,name=''){
    return put(r?new RoundedBoxGeometry(a,b,c,1,r):new T.BoxGeometry(a,b,c),m,p,name)
  }
  function rod(m,a,b,r,n=8,name=''){
    const dir=v(...b).sub(v(...a))
    const mesh=put(new T.CylinderGeometry(r,r,dir.length(),n),m,v(...a).lerp(v(...b),.5).toArray(),name)
    mesh.quaternion.setFromUnitVectors(v(0,1,0),dir.normalize())
    return mesh
  }
  function beam(m,a,b,w,d){
    const dir=v(...b).sub(v(...a))
    const mesh=box(m,v(...a).lerp(v(...b),.5).toArray(),w,dir.length()+.006,d)
    mesh.quaternion.setFromUnitVectors(v(0,1,0),dir.normalize())
  }
  const signs=[-1,1]
  // Every cross-section shares a pair of bowed radii so the glass meets the posts.
  const bulge=y=>Math.cos((y+2.5)*1.5)
  const X=y=>1.01+.142*bulge(y), Z=y=>.95+.095*bulge(y)
  const levels=[-3.68,-3.52,-3.3,-3.08,-2.86,-2.65,-2.5,-2.28,-2.08,-1.88,-1.67,-1.46,-1.32]
  const slices=(a,b)=>[a,...levels.filter(y=>a<y&&y<b),b]
  function strip(m,rows){
    const g=new T.BufferGeometry(),idx=[]
    g.setAttribute('position',new T.Float32BufferAttribute(rows.flat(2),3))
    for(let i=0;i<rows.length*2-2;i+=2)idx.push(i,i+1,i+2,i+2,i+1,i+3)
    g.setIndex(idx)
    g.computeVertexNormals()
    return put(g,m)
  }
  // Planar decals on bowed panels are mapped into the same cross-sections.
  function decal(m,xy,map){
    const shape=new T.Shape(xy.map(([x,y])=>new T.Vector2(x,y)))
    const geo=new T.ShapeGeometry(shape),p=geo.attributes.position
    for(let i=0;i<p.count;i++)p.setXYZ(i,...map(p.getX(i),p.getY(i)))
    geo.computeVertexNormals()
    put(geo,m)
  }
  function lettering(map){
    // Draw a connected, inclined wordmark with contrasting thick and fine strokes.
    function stroke(points,w){
      for(let i=1;i<points.length;i++){
        const [a,b]=points[i-1],[c,d]=points[i],len=Math.hypot(d-b,c-a)
        if(!len)continue
        const u=(d-b)*w/len,h=(a-c)*w/len
        decal(white,[[a+u,b+h],[a-u,b-h],[c-u,d-h],[c+u,d+h]],map)
      }
    }
    let offset=-.535
    const pen=(x,y)=>[offset+.021*x+.008*y,-3.165+.019*y]
    for(const ch of 'Killington'){
      const line=(w,...pts)=>stroke(pts.map(([x,y])=>pen(x,y)),w)
      const down=(x,y=5)=>line(.014,[x,y],[x,.7],[x+.8,0],[x+2,.4],[x+3,1.6])
      const oval=()=>line(.008,[4,4],[3,5],[1.5,5],[0,3.7],[0,1],[1,0],[2.4,0],[4,1.6],[4,4])
      if(ch==='K'){
        line(.014,[1,8],[0,1],[-1,0],[-2,0])
        line(.006,[-4,5],[-4,6.7],[-2.5,8],[1,8])
        line(.008,[6,8],[4.5,7.6],[1,4],[0,4])
        line(.014,[1,4],[4,0],[5,.3],[6,1.6])
      }
      if(ch==='l'||ch==='i'||ch==='t'){
        down(0,ch==='i'?5:8)
        if(ch==='t')line(.006,[-1.6,5],[2.4,5])
        if(ch==='i')line(.013,[0,6.6],[0,7.6])
      }
      if(ch==='n'){
        line(.013,[0,5],[0,0])
        line(.007,[0,2.4],[2.6,5],[3.5,5],[4,4.4])
        down(4,4.5)
      }
      if(ch==='o'||ch==='g'){
        oval()
        line(.012,[.1,3.9],[.1,1])
        if(ch==='g'){
          line(.012,[4,5],[4,-1.6],[3,-3],[1,-3])
          line(.006,[1,-3],[0,-2],[1,-1],[6,1])
        }else line(.006,[4,3],[5.5,2.5],[6.2,3])
      }
      offset+=.021*({K:7,i:3.5,l:3.5,n:7,g:7,t:4,o:6}[ch])
    }
  }
  for(const side of signs){
    // Glazed end walls and the two sliding door leaves.
    for(const end of [true,false]){
      const point=(u,y,d=0)=>end?[side*(X(y)+d),y,-side*u*Z(y)]:[side*u*X(y),y,side*(Z(y)+d)]
      const panel=(m,l,r,a,b,d=0)=>strip(m,slices(a,b).map(y=>[point(l,y,d),point(r,y,d)]))
      panel(enamel,-1,1,-3.68,-3.34)
      panel(midnight,-1,1,-3.34,-2.77)
      panel(rubber,-1,1,-2.77,-2.71)
      panel(glass,-1,1,-2.71,-1.63)
      panel(rubber,-1,1,-1.63,-1.5)
      panel(enamel,-1,1,-1.5,-1.32)
      panel(edge,-1,1,-1.35,-1.32,.004)
      panel(rubber,-1,1,-3.57,-3.55,.004)
      panel(steel,-.94,.94,-2.758,-2.735,.004)
      for(const [a,w] of [[-.67,.15],[-.48,.035],[.42,.09]]){
        strip(shine,slices(-2.70,-1.65).map(y=>{
          const u=a+(y+2.7)*.29
          return [point(u,y,.006),point(u+w,y,.006)]
        }))
      }
      if(end){
        lettering((x,y)=>point(x,y,.007))
        const badge=(x,y)=>point(x*.18-.735,y*.195-3.045,.042)
        const shield=[[-1,1],[1,1],[1,-.24],[.85,-.65],[.55,-.98],[0,-1.2],[-.55,-.98],[-.85,-.65],[-1,-.24]]
        decal(white,shield,(x,y)=>point(x*.18-.735,y*.195-3.045,.014))
        decal(midnight,shield, (x,y)=>point(x*.15-.735,y*.162-3.045,.029))
        decal(blue,[[-.52,.57],[.52,.57],[.52,.21],[0,.45],[-.52,.21]],badge)
        decal(green,[[-.52,.08],[0,.38],[.52,.08],[.52,-.25],[0,.05],[-.52,-.25]],badge)
        decal(white,[[-.52,-.58],[0,-.24],[.52,-.58]],badge)
        for(const [i,segments] of ['acdfg','abcdg'].entries()){
          const map=(x,y)=>point(.687+i*.092+x*.063,y*.09-3.666,.006)
          for(const [k,x,y,w,h] of [['a',0,.87,1,.13],['b',.84,.43,.16,.57],['c',.84,0,.16,.5],['d',0,0,1,.13],['f',0,.43,.17,.57],['g',0,.43,1,.14]])
            if(segments.includes(k))decal(white,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],map)
        }
      }else{
        for(const s of [-1,0,1]){
          const k=s*.51
          panel(enamel,k-.049,k+.049,-3.68,-1.32,.018)
          panel(rubber,k-.014,k+.014,-3.68,-1.32,.026)
          for(const y of [-1.56,-1.92,-2.71,-3.56])rod(bright,point(k+.031,y,.02),point(k+.031,y,.038),.014,6)
        }
        for(const s of signs){
          const k=s*.26
          panel(steel,k-.2,k+.2,-1.778,-1.762,.012)
          panel(rubber,k-.059,k+.059,-1.75,-1.7,.016)
        }
      }
    }
    for(const s of signs){
      const post=y=>[s*X(y),y,side*Z(y)]
      const corners=levels.map(y=>v(...post(y)))
      put(new T.TubeGeometry(new T.CatmullRomCurve3(corners),12,.078,14),enamel)
      rod(edge,post(-1.32),[s*.86,-.995,side*.835],.077)
      box(midnight,post(-2.5),.21,.33,.21,.085)
      for(const y of [-2.58,-2.43])rod(rubber,[s*1.25,y,side*1.04],[s*1.27,y,side*1.04],.027)
    }
    // Padded four-place bench, with an aisle rail and under-seat brackets.
    rod(steel,[side*.67,-3.28,-.86],[side*.67,-3.28,.86],.065)
    for(let j=0;j<4;j++){
      const z=(j-1.5)*.432
      box(upholstery,[side*.77,-3.17,z],.47,.14,.423,.055,'Seat '+(j+(side>0?5:1)))
      box(upholstery,[side*.975,-2.89,z],.11,.49,.423,.045).rotation.z=-side*.15
    }
    for(const s of signs)box(rubber,[side*.73,-3.44,s*.55],.31,.345,.07)
    // Hollow ski pockets with two rows of slots, wear strips and drainage ports.
    const x=.595*side
    for(const z of [1.075,1.206,1.337]){
      box(steel,[x,-3.398,z],.721,.48,.022).rotation.x=-.135
      box(rubber,[x,-3.145,z-.033],.746,.041,.042)
    }
    for(let i=0;i<=4;i++){
      const xx=x+(i-2)*.176
      box(bright,[xx,-3.397,1.205],.026,.51,.279).rotation.x=-.135
      box(rubber,[xx,-3.145,1.172],.034,.042,.299)
      if(i===4)continue
      for(const y of [-3.21,-3.586]){
        const z=1.354-(y+3.398)*.136
        rod(rubber,[xx+.088,y,z-.013],[xx+.088,y,z+.003],.031,6)
      }
    }
    box(bright,[x,-3.655,1.24],.74,.044,.294)
    for(const y of [-3.17,-3.57])box(steel,[x,y,1.018],.535,.052,.21)
  }
  box(rubber,[0,-3.697,0],2.02,.116,1.93,.05)
  box(edge,[0,-3.62,0],1.976,.06,1.86)
  box(steel,[0,-3.7,1.007],1.72,.07,.142,.016)
  box(midnight,[0,-1.357,0],2.08,.134,1.94,.055)
  box(enamel,[0,-1.287,0],1.91,.11,1.82,.047)
  for(const s of signs){
    box(amber,[s*.71,-1.66,0],.056,.037,1.65)
    box(midnight,[s*.71,-1.527,0],.085,.23,1.69)
    box(steel,[s*.67,-1.144,0],.105,.1,1.763)
    box(steel,[0,-1.083,s*.704],1.805,.103,.115)
    rod(bright,[-.863,-1,s*.83],[.863,-1,s*.83],.018)
    for(const t of signs){
      rod(rubber,[s*.67,-1.23,t*.704],[s*.67,-1.18,t*.704],.085)
      rod(bright,[s*.67,-1.039,t*.704],[s*.67,-1.005,t*.704],.043,6)
    }
  }
  box(edge,[0,-1.06,0],.3,.165,1.515,.035)
  // Offset forged suspension neck and pivot.
  const arm=[[0,-1.05,0],[0,-.95,.19],[0,-.79,.334],[0,-.63,.384],[0,-.48,.38],[0,-.14,.293]]
  for(let i=1;i<arm.length;i++)beam(steel,arm[i-1],arm[i],.135,.122)
  rod(edge,[-.157,-.59,.38],[.156,-.59,.38],.087,12)
  rod(bright,[-.17,-.59,.38],[.17,-.59,.38],.047,6)
  rod(steel,[0,-.59,.38],[0,-.18,.61],.023)
  box(steel,[0,-.158,.266],.248,.177,.682,.03)
  box(midnight,[0,-.045,0],.52,.215,.237,.032)
  rod(edge,[-.37,0,0],[.37,0,0],.079,12,'Grip')
  for(const s of signs){
    beam(edge,[0,.03,.192],[s*.745,-.24,.192],.09,.103)
    rod(rubber,[s*.537,-.165,.13],[s*.537,-.165,.267],.092,12)
    rod(bright,[s*.537,-.165,.115],[s*.537,-.165,.285],.038,6)
    rod(steel,[s*.218,-.064,-.14],[s*.218,-.064,.327],.041,8)
  }
  return group
}
