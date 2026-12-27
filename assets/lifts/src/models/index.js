import {gondola} from './gondola.js'
import {chair} from './chair.js'
import {tower,terminal} from './line.js'
import {batch} from './parts.js'
export const names=['K-1 Express Gondola','Snowdon Six Express','Skye Peak Express']
export function carrier(i){return i===0?gondola():chair(i===1?6:4)}
export function model(i,part){
  return batch(({carrier,tower,terminal})[part](i))
}
