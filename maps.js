import { buildCrypt } from './crypt.js'

// Metres, x right and z south. Only the boxes listed here obstruct movement
// and fire. The decorative roofs span passages above jump height.
function makeMap(width, depth) {
  const boxes = [], spawns = { red: [], blue: [] }
  for (let i = 0; i < 9; i++) {
    const x = [0, 2.4, -2.4, 4.8, -4.8, 1.2, -1.2, 3.6, -3.6][i]
    const z = depth / 2 - (i < 5 ? 5.5 : 3)
    spawns.red.push({ x, z, yaw: 0 })
    spawns.blue.push({ x: -x, z: -z, yaw: Math.PI })
  }
  return { width, depth, spawns, boxes, sites: [], sample: null, exit: null }
}

const satellite = makeMap(66, 84)
const nerve = makeMap(62, 82)
const peng = makeMap(68, 88)
// Zombie mode: up to 12 raiders against the tomb's king and anyone he bites.
const crypt = buildCrypt()
export const maps = { satellite, nerve, peng, crypt }

function place(map) {
  return (kind, x, z, w, d, h) => map.boxes.push({ kind, x, z, w, d, h })
}

// Three ways out of each courtyard. The central tracking station splits
// lines of sight into the two capture yards. Both have a covered approach.
{
  const add = place(satellite)
  satellite.sites.push(
    { label: 'A', x: -21, z: -15, r: 3.6 },
    { label: 'B', x: 20, z: -13, r: 3.6 }
  )
  add('hall', -13, 27, 12, 10, 5.8)
  add('bay', 14, 29, 12, 9, 4.5)
  add('crate', 5, 26, 2, 3, 1.35)
  add('crate', -8.6, 35, 3, 2, 1.35)
  add('cargo', -28, 30, 10, 3, 2.9)
  add('cargo', 26, 24, 3, 10, 2.9)
  add('crate', 23, 22, 3, 3, 1.25)
  add('wall', -31, 20, 4, 4, 3)
  add('cargo', -21, 15, 9, 3, 2.9)
  add('wall', -6, 15.5, 3, 5, 2.3)
  add('crate', -3.5, 15, 2, 2, 1.2)
  add('hall', 6, 14, 9, 9, 5.4)
  add('crate', 13, 12, 5, 2, 1.35)

  add('bay', -14, 2, 9, 12, 4.6)
  add('hall', -29, 5, 8, 9, 6.8)
  add('crate', -26, -2, 2, 5, 1.25)
  add('dish', -1, 0, 8, 8, 4.8)
  add('wall', 5.5, -2, 5, 2, 1.25)
  add('bay', 14.5, 1, 5, 10, 4.5)
  add('cargo', 22, 5, 10, 3, 2.9)
  add('crate', 23, 2.5, 3, 2, 1.25)
  add('hall', 31, -2, 4, 10, 6.3)

  add('hall', -13, -14, 5, 12, 6.4)
  add('crate', -17, -10, 3, 3, 1.35)
  add('crate', -25.8, -13, 2, 4, 2.4)
  add('wall', -23, -21, 9, 2, 1.2)
  add('hall', -28, -28, 10, 9, 6.5)
  add('cargo', -2, -11, 10, 3, 2.9)
  add('bay', 8, -17, 7, 12, 5.1)
  add('crate', 14, -16, 5, 3, 1.25)
  add('cargo', 27, -17, 3, 10, 2.9)
  add('crate', 21, -8, 3, 2, 2.5)
  add('wall', 22, -23, 7, 2, 1.25)
  add('hall', 28, -32, 10, 10, 7)
  add('hall', -12, -30, 9, 10, 5.3)
  add('crate', -6, -26, 3, 3, 1.4)
  add('wall', -3, -21, 6, 1.5, 2.3)
  add('bay', 10.5, -29, 9, 6, 4.4)
  add('crate', 9, -34, 3, 4, 1.25)
}

// The exposed western ice road and eastern service corridor lead to
// opposite exits of a roofed laboratory. A zigzag lane runs through mid.
{
  const add = place(nerve)
  nerve.sample = { label: '樣本', x: 1, z: -18, r: 2.4 }
  nerve.exit = { label: '撤離', x: 0, z: 34, r: 4.2 }
  add('hall', -14, 31, 10, 11, 6.8)
  add('cargo', 13, 32, 3, 11, 2.9)
  add('crate', 10, 28, 3, 3, 1.3)
  add('wall', -5, 23, 7, 2, 1.25)
  add('bay', 5, 19, 9, 10, 5.4)
  add('crate', 11, 21, 3, 3, 1.25)
  add('hall', 25, 24, 12, 12, 6.4)
  add('cargo', -26, 23, 3, 10, 2.9)
  add('crate', -23, 21, 3, 2, 1.35)

  add('hall', -13, 9, 10, 18, 7.4)
  add('crate', -6, 7, 4, 3, 1.2)
  add('wall', -26.5, 7, 9, 2, 2.2)
  add('cargo', -23, -3, 9, 3, 2.9)
  add('bay', -4, -2, 8, 5, 4.3)
  add('wall', 3, 4, 2.5, 5, 2.45)
  add('crate', 6, 4, 3.5, 2, 1.25)
  add('hall', 14, 3, 7, 17, 6.4)
  add('crate', 19.75, 8, 4.5, 3, 1.25)
  add('bay', 27, -.5, 8, 12, 5.7)
  add('wall', 20.5, -10, 6, 2.5, 2.3)

  add('lab', -6.5, -12, 8, 4, 5.5)
  add('lab', 8.5, -12, 8, 4, 5.5)
  add('lab', -6.5, -24, 8, 4, 5.5)
  add('lab', 8.5, -24, 8, 4, 5.5)
  add('crate', 6, -20.5, 3, 3, 1.2)
  add('crate', -4, -15, 3, 2, 1.2)
  add('cargo', -16, -14, 3, 11, 2.9)
  add('crate', -19, -17, 3, 3, 1.3)
  add('hall', -27, -17, 8, 11, 6.4)
  add('hall', 25, -21, 12, 10, 7.5)
  add('wall', 17.5, -22, 3, 3, 1.3)
  add('bay', -17, -30, 13, 8, 5)
  add('crate', -8, -31, 5, 2, 1.3)
  add('cargo', 15, -32, 10, 3, 2.9)
  add('wall', 2.5, -30.5, 6, 1.5, 2)
}

// 澎島. Three routes lead from the fishing village through the beacon
// square or along the freight pier. The boarding ramp is on the east quay.
{
  const add=place(peng)
  peng.escape={x:29,z:-23,r:3.5,label:'登艇'}
  add('house',-13,31,12,10,5.5)
  add('house',13,31,10,9,4.3)
  add('wall',-4,27,6,2,1.27)
  add('crate',9,23,4,2,1.31)
  add('house',-29,27,10,14,4.2)
  add('cargo',27,30,10,3,2.9)
  add('cargo',23,18,3,10,2.9)
  add('crate',26,16,3,3,1.35)
  add('house',-14,14,10,12,4.4)
  add('wall',-25,12,7,2,2.5)
  add('house',10,13,9,11,5.9)
  add('crate',4,15,3,3,1.3)
  add('beacon',-2,1,8,8,3.5)
  add('crate',-8,0,4,3,1.4)
  add('house',-26,0,13,10,6.3)
  add('wall',-16,-1,7,2,1.24)
  add('cargo',15,1,10,3,2.9)
  add('crate',12,-2,4,3,1.3)
  add('cargo',29,5,10,3,2.9)
  add('wall',25,-4,6,2,1.21)
  add('house',-12,-14,12,12,6.2)
  add('house',-29,-15,10,10,4.7)
  add('crate',-21,-13,6,2,1.3)
  add('house',3,-13,9,9,4.5)
  add('cargo',16,-13,3,12,2.9)
  add('crate',20,-15,5,3,1.25)
  add('cargo',31,-12,6,3,2.9)
  add('wall',10,-22,6,2,1.25)
  add('cargo',20,-27,10,3,2.9)
  add('crate',28,-32,4,3,1.4)
  add('house',-22,-31,12,10,5.1)
  add('house',-6,-30,10,10,5.7)
  add('house',8,-32,8,8,4.5)
  add('crate',-14,-30,4,3,1.25)
  add('cargo',22,-38,11,3,2.9)
}
