import * as T from 'three'
import { parts, group, release, sides, PI } from './parts.js'

// The undead of 屍王古墓: infected raiders, burial ghouls and the zombie king
// in Qing court robes. Like the soldiers, each kind shares one template and
// every instance only clones the joint hierarchy.
const {damp, lerp, clamp} = T.MathUtils
const khaki = 0x6f6046, torn = 0x8a7b5c, leather = 0x3a2f23, blood = 0x4a0806, gore = 0x6b0d0a

function talismanTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 160
  const x = c.getContext('2d')
  x.fillStyle = '#d6b23e'
  x.fillRect(0, 0, 64, 160)
  x.strokeStyle = '#a3170f'
  x.lineWidth = 3
  x.strokeRect(4, 4, 56, 152)
  x.fillStyle = '#a3170f'
  x.font = '700 22px "Kaiti TC","STKaiti","KaiTi",serif'
  x.textAlign = 'center'
  for (const [i, ch] of ['敕', '令', '鎮', '屍'].entries()) x.fillText(ch, 32, 34 + i * 30)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function rig(root) {
  const pivot = group(root)
  pivot.name = 'pivot'
  const hips = group(pivot, 0, 0.92, 0)
  hips.name = 'hips'
  const chest = group(hips, 0, 0.1, 0)
  chest.name = 'chest'
  const head = group(chest, 0, 0.5, -0.02)
  head.name = 'head'
  const joints = { pivot, hips, chest, head }
  for (const s of sides) {
    const shoulder = group(chest, s * 0.21, 0.4, 0)
    shoulder.name = 'shoulder' + s
    const elbow = group(shoulder, 0, -0.29, 0)
    elbow.name = 'elbow' + s
    const thigh = group(hips, s * 0.1, -0.04, 0)
    thigh.name = 'thigh' + s
    const shin = group(thigh, 0, -0.43, 0)
    shin.name = 'shin' + s
    Object.assign(joints, { ['shoulder' + s]: shoulder, ['elbow' + s]: elbow, ['thigh' + s]: thigh, ['shin' + s]: shin })
  }
  return joints
}

// Infected raider: torn khaki, grey skin, a dead headlamp and a bloody jaw.
function raider(j, material, glow) {
  const skin = 0x8c9884
  let b = parts()
  b.box(khaki, 0, 0, 0, 300, 190, 210, 40)
  b.box(leather, 0, 80, 0, 320, 50, 225, 10)
  b.mesh(j.hips, material)
  b = parts()
  b.box(torn, 0, 210, 0, 370, 330, 230, 60)
  b.box(skin, 50, 250, -112, 150, 150, 20, 10)
  b.box(blood, 20, 290, -118, 200, 120, 14, 6)
  b.box(gore, -60, 150, -116, 90, 140, 14, 6)
  b.box(leather, -120, 230, -118, 40, 300, 16, 6)
  b.box(leather, 120, 230, -118, 40, 300, 16, 6)
  b.box(0x3c3a2b, 0, 230, 140, 280, 300, 110, 30)
  b.rod(skin, [0, 360, 0], [0, 470, -10], 60, 55)
  b.mesh(j.chest, material)
  b = parts()
  b.oval(skin, 0, 50, 0, 190, 230, 210)
  b.oval(0x1e1a16, 0, 110, 30, 205, 160, 210)
  b.box(0x2a1a14, 0, -40, -70, 110, 70, 90, 20, 0.35)
  b.box(0x260404, 0, -22, -100, 80, 30, 20)
  b.box(gore, 0, -58, -96, 130, 40, 40, 10)
  b.box(0x2a2a2a, 0, 120, 0, 215, 30, 215, 8)
  b.box(0x3a3a3a, 0, 120, -105, 60, 45, 30, 6)
  b.box(0x101010, 0, 120, -121, 40, 30, 6)
  b.mesh(j.head, material)
  const eyes = parts()
  for (const s of sides) eyes.oval(0xfff2b8, s * 42, 52, -96, 34, 20, 14)
  eyes.mesh(j.head, glow)
  for (const s of sides) {
    b = parts()
    b.rod(torn, [0, 20, 0], [0, -280, 0], 62, 52)
    b.oval(torn, 0, 0, 0, 140, 140, 140)
    b.mesh(j['shoulder' + s], material)
    b = parts()
    b.rod(skin, [0, 0, 0], [0, -250, 0], 48, 38)
    b.box(gore, 0, -90, -30, 60, 80, 30, 6)
    b.oval(skin, 0, -290, -10, 90, 120, 50)
    for (const f of [-30, 0, 30]) b.rod(0xd8d2b0, [f, -340, -10], [f, -400, -30], 10, 4)
    b.mesh(j['elbow' + s], material)
    b = parts()
    b.rod(khaki, [0, 0, 0], [0, -420, 0], 80, 66)
    b.box(blood, s * 50, -250, -50, 40, 120, 30)
    b.mesh(j['thigh' + s], material)
    b = parts()
    b.rod(khaki, [0, 0, 0], [0, -330, 0], 64, 56)
    b.box(leather, 0, -410, -40, 130, 120, 250, 30)
    b.mesh(j['shin' + s], material)
  }
}

// Burial ghoul: shrunken brown skin over bone, rags of shroud and white hair.
function ghoul(j, material, glow) {
  const skin = 0x54483a, bone = 0xbfb49a, shroud = 0xa89e82
  let b = parts()
  b.box(shroud, 0, 0, 0, 260, 200, 180, 40)
  for (let i = 0; i < 6; i++) b.box(shroud, -110 + i * 44, -170, (i % 2) * 30 - 15, 36, 260 + (i % 3) * 80, 12, 0, 0.05 * (i - 3), 0)
  b.mesh(j.hips, material)
  b = parts()
  b.box(skin, 0, 200, 0, 300, 330, 170, 60)
  for (let i = 0; i < 5; i++) b.box(bone, 0, 300 - i * 46, -84, 240 - i * 12, 18, 14, 5)
  b.rod(bone, [0, 120, -86], [0, 330, -86], 14, 14)
  b.box(shroud, 90, 260, 0, 120, 360, 190, 10, 0, 0, 0.3)
  b.rod(skin, [0, 360, 0], [0, 470, -20], 45, 40)
  b.mesh(j.chest, material)
  b = parts()
  b.oval(skin, 0, 40, 0, 170, 220, 190)
  b.oval(0x1a1410, 0, 40, -86, 120, 60, 30)
  b.box(0x0e0a08, 0, -46, -84, 70, 60, 30, 8)
  for (const s of sides) b.box(bone, s * 18, -30, -96, 12, 22, 8)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2
    b.rod(0xd9d6cc, [Math.sin(a) * 80, 120, Math.cos(a) * 80], [Math.sin(a) * 120, -260 - (i % 3) * 60, Math.cos(a) * 110 + 40], 12, 6)
  }
  b.oval(0xd9d6cc, 0, 120, 20, 185, 110, 200)
  b.mesh(j.head, material)
  const eyes = parts()
  for (const s of sides) eyes.oval(0x8dffc8, s * 38, 44, -96, 22, 14, 10)
  eyes.mesh(j.head, glow)
  for (const s of sides) {
    b = parts()
    b.rod(skin, [0, 20, 0], [0, -290, 0], 42, 34)
    b.oval(skin, 0, -290, 0, 70, 70, 70)
    b.box(shroud, 0, -120, 0, 90, 200, 90, 10, 0.1)
    b.mesh(j['shoulder' + s], material)
    b = parts()
    b.rod(skin, [0, 0, 0], [0, -250, 0], 34, 28)
    b.oval(skin, 0, -280, -10, 70, 110, 40)
    for (const f of [-24, 0, 24]) b.rod(0x2a221a, [f, -320, -10], [f, -420, -40], 9, 3)
    b.mesh(j['elbow' + s], material)
    b = parts()
    b.rod(skin, [0, 0, 0], [0, -420, 0], 50, 40)
    b.box(shroud, 0, -150, 0, 110, 240, 110, 10)
    b.mesh(j['thigh' + s], material)
    b = parts()
    b.rod(skin, [0, 0, 0], [0, -380, 0], 38, 30)
    b.box(0x3a3026, 0, -420, -40, 90, 70, 200, 20)
    b.mesh(j['shin' + s], material)
  }
}

// The zombie king: Qing official robe with a rank badge, court beads, the
// round hat with a red fringe, long nails and a talisman over the face.
function king(j, material, glow, paper) {
  const skin = 0x7c8c80, robe = 0x172036, trim = 0xb08a2c, black = 0x141414
  let b = parts()
  b.box(robe, 0, -60, 0, 360, 260, 250, 60)
  // The robe falls to the ankles around both legs.
  b.rod(robe, [0, -150, 0], [0, -850, 10], 230, 300, 14)
  b.rod(trim, [0, -800, 10], [0, -860, 12], 302, 306, 14)
  b.rod(0x5a1a14, [0, -700, 12], [0, -740, 12], 290, 296, 14)
  b.mesh(j.hips, material)
  b = parts()
  b.box(robe, 0, 220, 0, 430, 360, 260, 70)
  b.box(trim, 0, 230, -134, 210, 210, 12, 4)
  b.box(0x8d1b17, 0, 230, -142, 160, 160, 8, 2)
  b.box(0x2a4a8a, -30, 210, -147, 60, 90, 6)
  b.box(0xe8dcc0, 30, 260, -147, 50, 40, 6)
  b.box(trim, 0, 390, -60, 300, 40, 150, 10)
  b.rod(skin, [0, 380, 0], [0, 480, -20], 62, 58)
  for (let i = 0; i < 22; i++) {
    const a = -PI * 0.42 + (i / 21) * PI * 0.84
    b.oval(i % 7 === 0 ? 0xd9c27a : 0x5c1a12, Math.sin(a) * 150, 390 - Math.cos(a) * 260, -150 + Math.cos(a) * 20, 34, 34, 34)
  }
  b.mesh(j.chest, material)
  b = parts()
  b.oval(skin, 0, 50, 0, 200, 240, 220)
  b.box(0x2a3a30, 0, 40, -100, 140, 40, 20, 6)
  b.box(0x1a100c, 0, -40, -98, 90, 34, 20, 6)
  for (const s of sides) b.rod(0xf2ecd8, [s * 26, -26, -104], [s * 26, -66, -104], 10, 2)
  b.rod(black, [0, 120, 0], [0, 150, 0], 210, 210, 18)
  b.rod(black, [0, 150, 0], [0, 180, 0], 160, 150, 18)
  b.oval(0x9a1418, 0, 200, 0, 300, 120, 300)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * PI * 2
    b.rod(0xa8161c, [Math.sin(a) * 40, 250, Math.cos(a) * 40], [Math.sin(a) * 160, 150, Math.cos(a) * 160], 14, 8)
  }
  b.oval(0xc21c1a, 0, 268, 0, 60, 60, 60)
  b.oval(0xd9c27a, 0, 250, 0, 34, 30, 34)
  b.box(0x1f5e5a, 0, 170, 200, 40, 20, 200, 6, -0.6)
  b.oval(0x2f7a8a, 0, 120, 300, 50, 30, 60)
  b.mesh(j.head, material)
  const eyes = parts()
  for (const s of sides) eyes.oval(0xff3a20, s * 46, 62, -100, 36, 18, 12)
  eyes.mesh(j.head, glow)
  // The talisman hangs from the hat brim over the face.
  const charm = new T.Mesh(new T.PlaneGeometry(0.11, 0.27), paper)
  charm.position.set(0, 0.03, -0.122)
  charm.rotation.x = 0.05
  charm.name = 'charm'
  j.head.add(charm)
  for (const s of sides) {
    b = parts()
    b.rod(robe, [0, 30, 0], [0, -280, 0], 92, 110)
    b.oval(robe, 0, 0, 0, 200, 190, 200)
    b.rod(trim, [0, -280, 0], [0, -300, 0], 112, 112)
    b.mesh(j['shoulder' + s], material)
    b = parts()
    b.rod(robe, [0, 0, 0], [0, -200, 0], 100, 120)
    b.rod(0x3a4f8a, [0, -200, 0], [0, -250, -10], 124, 128)
    b.oval(skin, 0, -290, -10, 90, 110, 50)
    for (const f of [-32, -10, 12, 34]) b.rod(black, [f, -330, -10], [f * 1.2, -470, -40], 9, 2)
    b.mesh(j['elbow' + s], material)
    b = parts()
    b.rod(robe, [0, 0, 0], [0, -420, 0], 80, 70)
    b.mesh(j['thigh' + s], material)
    b = parts()
    b.rod(robe, [0, 0, 0], [0, -330, 0], 66, 60)
    b.box(black, 0, -410, -40, 120, 120, 270, 30)
    b.box(0xe6e0d0, 0, -460, -40, 126, 20, 276, 6)
    b.mesh(j['shin' + s], material)
  }
}

function shadowDisc(root) {
  const data = new Uint8Array(32 * 32 * 4)
  for (let i = 0; i < 32 * 32; i++) {
    const x = i % 32 - 15.5, y = Math.floor(i / 32) - 15.5
    data[i * 4 + 3] = 150 * Math.max(0, 1 - (x * x + y * y) / 228) ** 2
  }
  const map = new T.DataTexture(data, 32, 32)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const disc = new T.Mesh(new T.PlaneGeometry(1.2, 1.2), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
  disc.rotation.x = -PI / 2
  disc.position.y = 0.02
  disc.name = 'contact'
  root.add(disc)
}

function template(kind) {
  const root = new T.Group()
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  const glow = new T.MeshBasicMaterial({ vertexColors: true, fog: false })
  const paper = new T.MeshLambertMaterial({ map: talismanTexture(), side: T.DoubleSide })
  const j = rig(root)
  if (kind === 'king') king(j, material, glow, paper)
  else if (kind === 'ghoul') ghoul(j, material, glow)
  else raider(j, material, glow)
  if (kind === 'king') root.scale.setScalar(1.08)
  root.traverse(o => { if (o.isMesh) o.castShadow = true })
  shadowDisc(root)
  return root
}

const shared = new Map()
export function createUndead(kind) {
  let assets = shared.get(kind)
  if (!assets) {
    assets = { root: template(kind), refs: 0 }
    shared.set(kind, assets)
  }
  assets.refs++
  const root = assets.root.clone()
  const get = name => root.getObjectByName(name)
  const pivot = get('pivot'), hips = get('hips'), chest = get('chest'), head = get('head')
  const limbs = sides.map(s => ({ s, shoulder: get('shoulder' + s), elbow: get('elbow' + s), thigh: get('thigh' + s), shin: get('shin' + s) }))
  const shadow = get('contact'), charm = get('charm')
  const isKing = kind === 'king', isGhoul = kind === 'ghoul'
  let cycle = Math.random() * 6, gait = 0, fall = 0, attack = 1, twitch = 0, clock = Math.random() * 10
  let disposed = false
  // rise: 0 lying in the coffin, 1 standing. hop: the king's bounce.
  function update(dt, { moving = 0, pitch = 0, down = false, rise = 1, flash = 0, feeding = false } = {}) {
    clock += dt
    gait = damp(gait, down ? 0 : moving, 10, dt)
    fall = damp(fall, down ? 1 : 0, down ? 7 : 2.4, dt)
    attack = Math.min(1, attack + dt / (isKing ? 0.45 : 0.38))
    const strike = Math.sin(Math.min(1, attack) * PI)
    cycle += dt * (isKing ? 7.5 : isGhoul ? 9 : 12.5) * Math.max(gait, 0.15)
    twitch = Math.max(0, twitch - dt)
    const jerk = (Math.sin(clock * 23) * Math.sin(clock * 3.1)) * (0.12 + twitch)
    // Falls pivot around the feet, as do the king's stiff rise and his hops.
    const lying = Math.max(fall, 1 - rise)
    pivot.rotation.x = PI / 2 * lying * (isKing && rise < 1 ? 1 : 0.94)
    pivot.position.y = isKing && rise < 1 ? -0.85 * (1 - rise) : -0.05 * fall
    pivot.position.z = 0
    shadow.visible = lying < 0.5
    if (isKing) {
      // Legs together, arms straight out: hop instead of walking.
      const hop = Math.abs(Math.sin(cycle)) * gait
      pivot.position.y += hop * 0.34
      pivot.rotation.x -= 0.12 * gait * Math.cos(cycle * 2) * (1 - lying)
      hips.rotation.set(0, 0, 0)
      chest.rotation.set(-0.06 * gait - strike * 0.3, 0, jerk * 0.15)
      head.rotation.set(clamp(pitch, -0.4, 0.4) * 0.5 + strike * 0.25, 0, jerk * 0.3)
      for (const { s, shoulder, elbow, thigh, shin } of limbs) {
        shoulder.rotation.set(PI / 2 - 0.08 + strike * (0.5 - s * 0.1) + Math.sin(clock * 1.3 + s) * 0.04, 0, s * 0.04)
        elbow.rotation.set(-0.06 - strike * 0.7, 0, 0)
        thigh.rotation.set(-0.04 + hop * 0.25, 0, s * 0.02)
        shin.rotation.set(-hop * 0.4, 0, 0)
      }
      if (charm) charm.rotation.x = 0.05 + Math.sin(clock * 9) * 0.08 * gait + strike * 0.5
    } else {
      const lean = isGhoul ? -0.55 : -0.42
      hips.position.y = 0.92 + Math.sin(cycle * 2) * 0.035 * gait - (isGhoul ? 0.08 : 0)
      hips.rotation.set(0, Math.sin(cycle) * 0.12 * gait, 0)
      chest.rotation.set(lerp(-0.15, lean, gait) - strike * 0.35 + (feeding ? -0.5 : 0), -hips.rotation.y * 1.4 + jerk * 0.3, Math.cos(cycle) * 0.08 * gait + jerk * 0.2)
      head.rotation.set(clamp(pitch, -0.5, 0.6) * 0.6 + 0.3 * gait + strike * 0.4 + (feeding ? 0.6 : 0), jerk * 0.6, jerk * 0.5)
      for (const { s, shoulder, elbow, thigh, shin } of limbs) {
        const stride = Math.sin(cycle) * s * gait
        const lift = Math.max(0, Math.cos(cycle) * s) * gait
        const reach = isGhoul ? 1.25 : 1.45
        shoulder.rotation.set(lerp(0.25, reach, Math.max(gait, 0.3)) + Math.sin(cycle * 2 + s) * 0.22 * gait + strike * 0.45 - (feeding ? 0.4 : 0), 0, s * (0.18 - strike * 0.25))
        elbow.rotation.set(0.35 + Math.sin(cycle + s) * 0.2 * gait + strike * 0.3, 0, 0)
        thigh.rotation.set(0.1 + stride * 0.85 + lift * 0.4, 0, s * 0.06)
        shin.rotation.set(-0.2 - lift * 1.2, 0, 0)
      }
    }
    if (fall > 0.01) {
      for (const { s, shoulder, thigh, shin } of limbs) {
        shoulder.rotation.x = lerp(shoulder.rotation.x, 2.6, fall)
        shoulder.rotation.z = lerp(shoulder.rotation.z, s * 0.9, fall)
        thigh.rotation.x = lerp(thigh.rotation.x, 0.2, fall)
        shin.rotation.x = lerp(shin.rotation.x, -0.3, fall)
      }
    }
    if (flash > 0) twitch = Math.max(twitch, flash)
  }
  update(0, {})
  return {
    root, update,
    fire() { attack = 0 },
    hurt() { twitch = 0.6 },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      if (!--assets.refs) {
        release(assets.root)
        shared.delete(kind)
      }
    },
  }
}
