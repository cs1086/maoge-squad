import * as T from 'three'
import { parts, group, sides, PI, ink, rubber, steel, alloy, gunmetal, amber, sand } from './parts.js'

const bronze = 0xb3894b, olive = 0x626344, tan = 0x756046
const paint = 0xe4e1cf
const specs = {
  rifle:  { name: 'AR-4',  coat: 0x484f51, hand: -265, length: 373, muzzle: -521, sight: 84 },
  smg:    { name: 'V-9',   coat: 0x949b9e, hand: -193, length: 234, muzzle: -389, sight: 78 },
  sniper: { name: 'SR-25', coat: olive,    hand: -308, length: 418, muzzle: -713, sight: 90 },
  pistol: { name: 'P-12',  coat: 0x5b646c, hand: -14,  length: 176, muzzle: -178, sight: 26 },
}

export function finishes() {
  const grain = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < grain.length; i += 4) {
    const value = 166 + Math.random() * 89
    grain.set([value, value, value, 255], i)
  }
  const map = new T.DataTexture(grain, 256, 256)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.needsUpdate = true
  return {
    metal: new T.MeshPhongMaterial({vertexColors: true, map, specular: 0x3d4247, shininess: 47}),
    cloth: new T.MeshPhongMaterial({vertexColors: true, map, specular: 0x141313, shininess: 12}),
    lens: new T.MeshBasicMaterial({color: 0x489daa, transparent: true, opacity: 0.16, depthWrite: false}),
    led: new T.MeshBasicMaterial({color: 0xff3917, toneMapped: false}),
  }
}

function stencil(parent, text, x, y, z, w, h, ry = 0) {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 88
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#eeeaca'
  ctx.textAlign = 'center'
  ctx.font = 'bold 66px monospace'
  ctx.fillText(text, 256, 69, 490)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const material = new T.MeshBasicMaterial({map, transparent: true, opacity: 0.79, depthWrite: false})
  const plane = new T.Mesh(new T.PlaneGeometry(w / 1000, h / 1000), material)
  plane.position.set(x / 1000, y / 1000, z / 1000)
  plane.rotation.y = ry
  parent.add(plane)
}

function dial(b, x, y, z, radius) {
  const side = Math.sign(x)
  b.rod(ink, [x, y, z], [x + 4 * side, y, z], radius + 1)
  b.rod(steel, [x + 4 * side, y, z], [x + 6 * side, y, z], radius - 0.8, radius - 0.8, 8)
  b.box(ink, x + 6 * side, y, z, 0.7, radius, 1.3, 0, 0.6)
}

function reflex(platform, finish, b, height, compact) {
  const z = compact ? -34 : -18
  const radius = compact ? 21 : 27
  const length = compact ? 26 : 40
  b.box(rubber, 0, 44, z, 53, 18, length + 46, 3)
  b.box(steel, 0, 52, z + 4, 62, 12, length + 24, 3)
  b.box(ink, 0, 58, z, 58, 6, length + 4, 2)
  if (compact) {
    for (let i = -2; i <= 2; i++) b.ring(i === 1 ? steel : gunmetal, 0, height, z + i * 6, radius + 2, 4.9)
  } else {
    // Wraparound shroud, beveled shoulders and a recessed inner lip.
    for (const side of sides) {
      b.box(gunmetal, 31 * side, 78, z, 7, 49, length, 2)
      b.box(gunmetal, 26 * side, 104, z, 7, 19, length, 2, 0, 0, side * 0.76)
      b.box(ink, 26.5 * side, 78, z - 5, 3.5, 43, length - 2, 1)
      b.box(steel, 31 * side, 78, z + 20, 5, 32, 1.2, 0.5)
      b.box(amber, 31 * side, 68, z + 21, 5, 3, 1)
      dial(b, side * 32, 60, z, 6)
    }
    b.box(gunmetal, 0, 110, z, 43, 7, length, 2)
    b.box(ink, 0, 105, z - 5, 39, 4, length - 2, 1)
    b.box(steel, 0, 110, z + 20, 29, 4, 2, 0.8)
    b.rod(rubber, [-32, 49, z - 24], [-32, 49, z + 24], 8)
    b.rod(bronze, [-32, 49, z + 24], [-32, 49, z + 27], 7)
  }
  const rear = z + length / 2 + 24
  b.box(ink, 0, 46, rear, 50, 16, 6, 2)
  for (const side of sides) {
    b.box(steel, 16 * side, 46, rear+3, 11, 10, 2, 1)
    b.box(paint, 16 * side, 46, rear+4, 6, 1.2, 1)
  }
  b.box(paint, 16, 46, rear+4, 1.2, 6, 1)
  b.box(amber, 0, 46, rear+4, 11, 2, 1)
  const glass = new T.Mesh(compact ? new T.CircleGeometry(0.021, 32) : new T.PlaneGeometry(0.05, 0.041), finish.lens)
  glass.position.set(0, height / 1000, z / 1000)
  platform.add(glass)
  const reticle = group(platform, 0, height / 1000, (z + 4) / 1000)
  const dot = new T.Mesh(new T.CircleGeometry(0.001, 16), finish.led)
  reticle.add(dot)
  for (let i = 0; i < 4; i++) {
    const arc = new T.RingGeometry(0.006, 0.0068, 18, 1, i * PI / 2 + 0.14, 1.29)
    reticle.add(new T.Mesh(arc, finish.led))
  }
  return reticle
}

function longSight(b, height) {
  for (const z of [14, -147]) {
    b.box(rubber, 0, 49, z, 53, 22, 30, 3)
    b.rod(gunmetal, [0, height, z - 12], [0, height, z + 12], 32)
    for (const side of sides) {
      b.box(steel, side * 31, height, z, 14, 8, 23, 1)
      dial(b, side * 25, 47, z, 7)
    }
  }
  const tube = (start, end, r1, r2 = r1, color = gunmetal) => b.rod(color, [0, height, start], [0, height, end], r1, r2, 40)
  tube(-240, 64, 25)
  tube(-256, -170, 41, 25)
  tube(-278, -239, 41, 41, rubber)
  tube(-246, -242, 42, 42, bronze)
  tube(-88, -37, 33)
  for (const [r, offset, h, color] of [[17, 22, 17, rubber],[21,39, 14,steel],[22,53,5,ink],[18,58,4, gunmetal]]) {
    b.rod(color, [0,height + offset,-62], [0,height + offset + h,-62], r, r, 16)
    b.rod(color, [-offset,height,-62], [-offset - h,height,-62], r, r, 16)
  }
  tube(42, 89, 30, 36)
  tube(55, 59, 32.8, 33, amber)
  tube(77, 101, 38, 38, rubber)
  for (let i = 0; i < 28; i++) {
    const a = PI * i / 14
    b.box(gunmetal, 38 * Math.sin(a), height + 38 * Math.cos(a), 89, 4, 4, 21, 0, 0, 0, -a)
  }
  tube(101, 108, 35, 35, ink)
  b.ring(steel, 0, height, 107, 32, 3)
  b.ring(bronze, 0, height, 107, 27, 1)
  b.oval(0x143344, 0, height, 108, 52, 52, 9)
  b.oval(0x588897, -8, height + 12, 112, 22, 8, 2, 0, 0, 0.5)
}

function longGun(type, parent, b, finish, spec) {
  const {coat, length, name, sight, muzzle} = spec
  const compact = type === 'smg'
  const dmr = type === 'sniper'
  const shroud = length - 128
  const stock = compact ? 211 : 262
  b.rod(ink, [0,0,65], [0,0,stock], 21)
  b.box(rubber, 0, -11, stock - 53, 50, 68, 115, 8)
  b.box(coat, 0, 9, stock - 71, 60, 34, 147, 7)
  for (let z = stock - 18; z > stock - 143; z -= 12) b.box(rubber, 0, 26, z, 39, 2, 5)
  b.box(ink, 0, -30, stock, 65, 128, 28, 8)
  b.box(gunmetal, 0, -6, -20, 52, 70, 212, 7)
  b.box(coat, 0, 6, -21, 54, 42, 207, 9)
  b.box(rubber, 0, -21, -96, 56, 74, 69, 5, -0.075)
  b.box(coat, 0, -25, -96, 59, 49, 76, 4)
  b.rod(steel, [0, 1, 77], [0, 1, 99], 24, 22)
  b.box(rubber, 0, 18, 82, 88, 11, 23, 3)
  b.box(steel, 0, 19, 89, 27, 12, 15, 2)
  for (const side of sides) {
    for (let i = 0; i < 4; i++) b.box(gunmetal, (20 + i * 6) * side, 19, 93, 3, 9, 3)
    b.box(rubber, 28 * side, 3, -54, 4, 16, 101, 1)
    b.box(steel, 30 * side, 3, -55, 3, 10, 75, 1)
    for (const z of [-116, -18, 54]) dial(b, 25 * side, -20, z, 5)
    b.box(bronze, 31 * side, -31, -88, 2, 4, 44)
    b.box(ink, 29 * side, 5, 33, 3, 21, 53)
    for (let i = 0; i < 7; i++) b.box(steel, 31 * side, 4, 13 + i * 6, 3, 16, 3, 0, 0.16)
  }
  stencil(parent, name + '  //  MK.I', -30, -18, -89, 60, 11, -PI/2)
  stencil(parent, '貓哥部隊', 0, 19, 97, 24, 7)
  b.box(ink, 0, -82, 16, 41, 130, 61, 7, -0.26)
  b.box(steel, 0, -79, -28, 19, 7, 76, 2)
  b.box(gunmetal, 0, -57, -27, 9, 34, 8, 2, -0.22)
  b.rod(steel, [0,0,-132], [0,0,muzzle + 22], dmr ? 14 : 10)
  b.rod(ink, [0,0,-128], [0,0,-length], 31, 29, 8)
  b.box(compact ? coat : gunmetal, 0, 0, -128 - shroud / 2, 58, 56, shroud, 10)
  for (const side of sides) {
    b.box(coat, 28 * side, -3, -128 - shroud / 2, 5, 33, shroud - 4, 2)
    for (let z = 144; z < length - 12; z += 26) {
      b.box(ink, 31 * side, -2, -z, 2, 11, 18)
      b.box(steel, 31 * side, -7, -z, 2, 1, 15)
      b.box(ink, 23 * side, 21, -z, 5, 12, 17, 0, 0, 0, 0.67 * side)
    }
    for (const z of [135, length - 13]) dial(b, side * 30, 10, -z, 4)
  }
  b.box(ink, 0, 28, (67 - length) / 2, 31, 9, length + 67)
  for (let z = 63; z > -length + 2; z -= 11) {
    b.box(z % 3 ? gunmetal : steel, 0, 34, z, 39, 5, 7, 0.8)
  }
  b.box(steel, 0, 0, -length, 58, 60, 12, 5)
  b.box(amber, 0, 0, -length + 15, 62, 57, 6, 8)
  b.rod(rubber, [0,0,-length], [0,0,12 - length - 35], 21, 18)
  b.rod(bronze, [0,0,-length - 22], [0,0,-length - 27], 18)
  if (compact) {
    b.rod(gunmetal, [0,0,-261], [0,0,muzzle], 24)
    for (let i = 0; i < 7; i++) b.rod(rubber, [0,0,-271-i*14], [0,0,-277-i*14], 25)
    b.rod(amber, [0,0,-375], [0,0,-378], 25)
  } else {
    b.rod(gunmetal, [0,0,muzzle], [0,0,muzzle + 69], 19)
    for (let i = 0; i < 4; i++) {
      b.box(ink, 0, 0, muzzle + 12 + i * 11, 39, 13, 7)
      b.box(ink, 0, 18, muzzle + 12 + i * 11, 12, 3, 7)
    }
    if (dmr) {
      longSight(b, sight)
      for (const side of sides) {
        b.rod(ink, [side * 21,-27,-385], [side * 41,-31,-615], 12, 8)
        b.rod(rubber, [side * 41,-31,-608], [side * 42,-31,-637], 12)
      }
      return null
    }
    b.box(rubber, 0, 45, -365, 32, 17, 19, 3)
    for (const side of sides) b.box(ink, side * 13, 55, -365, 4, 19, 10, 1)
    b.box(steel, 0, 55, -365, 4, 15, 7)
  }
  return reflex(parent, finish, b, sight, compact)
}

function sidearm(parent, b, finish) {
  b.box(rubber, 0, -73, 1, 45, 133, 60, 8, -0.22)
  b.box(gunmetal, 0, -22, -66, 39, 24, 204, 5)
  b.box(ink, 0, -45, -116, 36, 27, 90, 4)
  b.rod(steel, [0, -46, -155], [0, -46, -172], 14)
  b.box(steel, 0, -62, -49, 13, 7, 75, 2)
  b.box(ink, 0, -47, -45, 8, 27, 10, 2, -0.2)
  b.rod(steel, [0,0,-142], [0,0,-178], 13)
  const slide = parts(true)
  slide.box(steel, 0, 0, -66, 43, 39, 211, 6)
  slide.box(gunmetal, 0, 0, 40, 32, 30, 5, 2)
  slide.box(ink, 0, 20, -57, 24, 2, 140)
  slide.box(bronze, 0, 19, -49, 26, 5, 48, 2)
  slide.box(ink, 0, 24, -158, 5, 12, 17)
  slide.box(amber, 0, 25, -149, 3, 8, 2)
  for (const side of sides) {
    slide.box(rubber, side * 12, 23, 26, 13, 15, 14, 2)
    slide.rod(paint, [side * 11, 25, 32], [side * 11, 25, 34], 2.8)
    for (let i = 0; i < 9; i++) {
      const z = i < 6 ? 30 - i * 8 : -70 - i * 9
      slide.box(ink, side * 21, 1, z, 2, 29, 4, 0, 0.2)
    }
    slide.box(amber, side * 21, -12, -82, 3, 3, 67)
  }
  const top = slide.mesh(parent, finish.metal)
  stencil(top, 'P-12', -22, 3, -74, 47, 13, -PI/2)
  stencil(top, '貓哥部隊', 0, 0, 43, 26, 10)
  return top
}

function magazine(parent, type, finish) {
  const pistol = type === 'pistol'
  const compact = type === 'smg'
  const w = compact ? 34 : 46, h = type === 'sniper' ? 83 : 144, d = compact ? 41 : 65
  const m = parts(true)
  if (!pistol) {
    m.box(gunmetal, 0, -h/2, 0, w, h, d, 5)
    for (const side of sides) {
      for (let i = 0; i < 3; i++) m.box(rubber, side * w / 2, -h/2, (i - 1) * d * 0.25, 3, h - 16, d * 0.15, 1)
    }
    for (let i = 0; i < 4; i++) m.box(steel, 0, -26 * i - 26, 0, w + 4, 6, d + 4, 2)
  }
  m.box(ink, 0, -h, 0, w + 6, 20, d + 7, 3)
  m.box(amber, 0, -h + 5, 0, w + 7, 4, d + 8, 2)
  return m.mesh(parent, finish.metal)
}

export function weapon(parent, type, finish) {
  const root = group(parent)
  const b = parts(true)
  const spec = specs[type]
  let slide, reticle
  if (type === 'pistol') slide = sidearm(root, b, finish)
  else reticle = longGun(type, root, b, finish, spec)
  b.mesh(root, finish.metal)
  const mag = magazine(root, type, finish)
  return {root, mag, slide, reticle, ...spec}
}

// The same two glove assemblies follow each grip and moving magazine.
export function glove(parent, finish, support) {
  const b = parts(true), glove = group(parent)
  const side = support ? -1 : 1
  b.oval(rubber, side * 38, 0, 0, 60, 78, 113)
  b.box(ink, side * 54, -3, 1, 30, 50, 80, 11)
  b.box(tan, side * 67, -3, 1, 8, 42, 70, 4)
  for (let i = 0; i < 4; i++) {
    const z = -35 + i * 21
    b.oval(gunmetal, side * 65, -18, z, 24, 30, 19)
    b.rod(rubber, [side * 48, -18, z], [side * 29,-34,z], 14, 11, 12)
    b.rod(gunmetal, [side * 29,-34,z], [-side * 26,-32,z-2], 11, 10, 12)
    b.rod(rubber, [-side * 26,-32,z-2], [-side * 34,-9,z-6], 10, 9, 12)
    b.oval(rubber, -side * 34, -9, z-6, 19, 22, 18)
    b.box(ink, side * 71, 4, z, 6, 18, 11, 2)
  }
  b.rod(rubber, [side * 39,5,31], [side * 43,31,4], 20, 14, 14)
  b.oval(ink, side * 43, 30, 5, 31, 31, 35)
  b.rod(gunmetal, [side * 43,31,5], [side * 36,32,-42], 15, 12, 12)
  b.oval(rubber, side * 36, 31, -40, 25, 26, 28)
  b.oval(tan, side * 46, 40, -15, 21, 11, 39)
  const forearm = (v, r, w, color) => {
    const at = t => [side * (41 + (support ? 0.69 : 0.32) * t), -t * (support ? 0.64 : 0.35), 23 + 0.67 * t]
    b.rod(color, at(v), at(v + w), r, r + 2, 16)
  }
  forearm(0, 36, 84, rubber)
  forearm(39, 44, 36, ink)
  forearm(43, 46, 28, tan)
  forearm(72, 53, 267, gunmetal)
  if (!support) {
    // Keep the sleeve connected to the edge of the frame at full extension.
    forearm(333, 56, 380, gunmetal)
    forearm(345, 60, 28, rubber)
    forearm(383, 61, 10, tan)
  }
  for (const v of [79, 132, 194, 251, 278]) {
    forearm(v, 55, 13, rubber)
    forearm(v + 9, 58, 5, gunmetal)
  }
  if (support) {
    // A wrist display facing back along the support arm.
    const face = [-0.47,0.55,-0.75]
    b.box(ink, -60, -16, 95, 47, 51, 20, 5, ...face)
    b.box(steel, -55, -11, 103, 44, 48, 8, 3, ...face)
    b.box(ink, -52, -8, 107, 37, 42, 6, 3, ...face)
    b.box(amber, -49, -5, 111, 24, 6, 2, 1, ...face)
    b.box(sand, -55, -12, 115, 14, 3, 2, 1, ...face)
  }
  b.mesh(glove, finish.cloth)
  return glove
}
