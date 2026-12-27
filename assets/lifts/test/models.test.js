import {test} from 'vitest'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {gondola} from '../src/models/gondola.js'
import {chair} from '../src/models/chair.js'
import {tower,terminal} from '../src/models/line.js'
import {route,span} from '../src/span.js'
import {triangles} from '../src/models/parts.js'
const builds=[gondola,()=>chair(6),()=>chair(4)]
for(const [i,build] of builds.entries()){
 test('carrier '+i+' is scaled in metres below a grip at the origin',()=>{
   const model=build(),bounds=new Box3().setFromObject(model),size=bounds.getSize(new Vector3())
   assert.ok(bounds.containsPoint(new Vector3()))
   assert.ok(size.y>2.3&&size.y<5.2)
   assert.ok(size.z>[1.7,3,2][i]&&size.z<[3,4.1,3][i])
   assert.ok(triangles(model)<24000 && triangles(model)>1000)
   if(i){const seats=[];model.traverse(n=>{if(n.name.startsWith('Seat '))seats.push(n.getWorldPosition(new Vector3()).z)})
   assert.equal(new Set(seats).size,i===1?6:4)}
 })
 test('infrastructure and moving line '+i,()=>{
   const mast=tower(i),station=terminal(i)
   const box=new Box3().setFromObject(mast)
   assert.ok(box.max.z>=3&&box.min.z<=-3&&box.min.y<=-7.9)
   assert.ok(new Box3().setFromObject(station).max.y>0)
   const demo=span(i)
   demo.update(0)
   const p=demo.cars[0].position.clone(),q=demo.wheels[0].quaternion.clone()
   demo.update(1)
   assert.ok(p.distanceTo(demo.cars[0].position)>0.8)
   assert.ok(q.angleTo(demo.wheels[0].quaternion)>0.01)
   for(let t=0;t<1;t+=.01)assert.ok(route(t).distanceTo(route(t+.001))<.22)
   assert.ok(route(0).distanceTo(route(1))<.001)
   assert.ok(route(.35).y>route(.1).y+3)
   assert.ok(demo.cars.every(c=>Math.abs(c.position.z)<=3.001))
 })
}
test('hood lifts clear of the passenger space',()=>{
 const c=chair(6),h=c.getObjectByName('Hood')
 const low=new Box3().setFromObject(h).min.y
 h.rotation.z+=1.3
 assert.ok(new Box3().setFromObject(h).min.y>low+.25)
})
test('drive wheels advance in both terminals and the closed loop repeats',()=>{
  const demo=span(0),drives=[]
  demo.group.traverse(o=>{if(o.name==='Bullwheel')drives.push(o)})
  assert.equal(drives.length,2)
  const start=demo.cars[0].position.clone()
  const before=drives.map(d=>d.quaternion.clone())
  demo.update(1)
  assert.ok(drives.every((d,i)=>before[i].angleTo(d.quaternion)>.1))
  demo.update(demo.period)
  assert.ok(demo.cars[0].position.distanceTo(start)<.001)
})
