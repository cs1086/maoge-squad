import * as T from 'three'
import { parts, group, PI, ink, rubber, steel, gunmetal, amber, alloy } from './parts.js'

export const equipment = ['knife', 'frag', 'flash']
export const isEquipment = type => equipment.includes(type)

function blade(b, detail) {
  b.rod(ink, [0,0,73], [0,0,-67], 22, 21, 12)
  for (let z=-53; z<66; z+=13) b.rod(gunmetal,[0,0,z],[0,0,z+7],23,24,10)
  b.box(steel,0,0,71,54,37,17,5)
  b.box(amber,0,0,61,49,39,5,2)
  b.box(gunmetal,0,0,-72,90,29,14,4)
  b.box(amber,0,0,-65,65,26,5,2)
  b.box(ink,0,0,-82,52,17,10,3)
  // Cross sections from guard to point form separate bevels down each side.
  const sections = [[-83, -21, -11, 11, 24, 5],[-182,-21,-11,11,24,5],[-226,-15,-6,5,13,3],[-283,0,0,0,0,0]]
  const profile = ([z,a,c,d,e,h]) => [[a,0,z],[c,h,z],[d,h,z],[e,0,z],[d,-h,z],[c,-h,z]]
  for (let i=0; i<sections.length-1; i++) {
    const front = profile(sections[i]), back = profile(sections[i+1])
    const colors = [0xf0f2f3, steel, alloy, steel, gunmetal, 0xc1ccd4]
    for (let j=0; j<6; j++) {
      const k = (j+1)%6
      const face = [front[j],front[k],back[j]]
      if (i<2) face.push(front[k],back[k],back[j])
      const g = new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(face.flat(),3))
      g.setAttribute('uv',new T.BufferAttribute(new Float32Array(face.length*2),2))
      g.computeVertexNormals()
      b.add(g,colors[j],0,0,0)
    }
  }
  if (!detail) return
  b.box(ink,4,5,-144,5,1.5,79,0.6)
  for (let i=0; i<9; i++) b.box(steel,24,0,-99-i*7,4,4,4,0,0,0.53)
  for (let i=0; i<3; i++) b.box(amber,-5,5.1,-106-i*6,10,1.6,3,0,0,0.38)
  b.ring(steel,-41,0,-72,9,2.7,PI/2)
}

function grenade(b, flash, detail) {
  const band = (color, y, h, r, end=r) => b.rod(color,[0,y,0],[0,y+h,0],r,end)
  if (flash) {
    band(ink,-50,109,29)
    for (let y=-47; y<60; y+=23) band(alloy,y,6,34)
    for (let i=0; i<10; i++) {
      const a = i*PI/5
      b.box(0xcbd1d4,31*Math.sin(a),2,31*Math.cos(a),11,101,5,0,0,a)
    }
    for (const y of [-56,47]) {
      band(gunmetal,y,14,38)
      band(0x58ccff,y+3,5,39)
    }
    band(steel,61,9,34,23)
  } else {
    band(0x485429,-42,12,24,39)
    band(0x3e4825,-30,59,39)
    band(0x6b743c,29,25,39,23)
    band(amber,34,7,36,32)
    band(ink,53,6,24)
    if (detail) {
      for (let i=0; i<12; i++) {
        const a = i*PI/6
        for (let y=-22; y<30; y+=18) b.box(0x687340,38*Math.sin(a),y,38*Math.cos(a),18,16,7,2,0,a)
      }
    }
  }
  const top = flash ? 70 : 59
  band(steel,top,12,22,19)
  b.box(gunmetal,0,top+18,0,34,27,39,5)
  b.box(alloy,7,top+32,0,62,9,26,2)
  b.box(steel,38,top+10,0,9,50,26,2,0,0,0.24)
  b.box(steel,44,top-27,0,9,41,26,2)
  b.rod(ink,[0,top+19,-21],[0,top+19,21],9)
  b.rod(amber,[0,top+19,20],[0,top+19,25],5)
  b.ring(alloy,-17,top+12,25,18,2.4,0,0.16,0)
}

export function makeEquipment(parent, type, material, detail) {
  const root = group(parent)
  const b = parts(detail)
  if (type === 'knife') blade(b,detail)
  else grenade(b,type==='flash',detail)
  b.mesh(root,material)
  return root
}
