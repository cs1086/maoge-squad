import * as T from 'three'
import { equipment, isEquipment, makeEquipment } from './equipment.js'
import { parts, muzzle, sides, PI, ink, rubber, steel, gunmetal, amber } from './parts.js'
import { characterMaterial, glowMaterial, rigidSkin, cloneRig, releaseRig, freeTemplate } from './look.js'
import { limb, orient, track, ease, easeOut } from './rig.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// Both teams' soldiers and zombie mode's tomb raiders. Each body is one rigidly
// skinned mesh (two draw calls with its lamps) on a small IK rig: the legs step
// on procedural foot targets, both hands stay on the weapon, and the torso
// carries lean, twist, breathing and recoil between them.

const { damp, lerp, clamp } = T.MathUtils

// Red wears coyote, blue wears slate, raiders wear explorer khaki and leather.
const palettes = {
  red: {
    shirt: 0x726650, pants: 0x5d5545, carrier: 0x7e6d50, webbing: 0x5b5141, helmet: 0x6f654f, pad: 0x4b4437,
    glove: 0x3b3731, boot: 0x4a3d2e, mask: 0x3c3b35, skin: 0xb98a6c, lens: 0x1d2024,
    team: 0xe5331f, dark: 0x9c2418, light: 0xff7a3c,
  },
  blue: {
    shirt: 0x47515d, pants: 0x3a434e, carrier: 0x525d69, webbing: 0x3a434c, helmet: 0x4b5661, pad: 0x2f353c,
    glove: 0x25292d, boot: 0x2a2c2f, mask: 0x27292d, skin: 0xa87d63, lens: 0x1d2024,
    team: 0x2b7dff, dark: 0x1a46a6, light: 0x58cfff,
  },
  raider: {
    shirt: 0xb0905c, pants: 0x6f5c3e, carrier: 0x6b5234, webbing: 0x5d4b2f, helmet: 0xd2bf94, pad: 0x5d4b2f,
    glove: 0x5b4733, boot: 0x4c3b29, mask: 0x8c3c29, skin: 0xc49272, lens: 0x2b3a41,
    team: 0xa8865a, dark: 0x5d4b2f, light: 0xfff0c0,
  },
  cursed: {
    shirt: 0xa38554, pants: 0x675539, carrier: 0x634b30, webbing: 0x54442a, helmet: 0xc7b48b, pad: 0x54442a,
    glove: 0x52402d, boot: 0x453625, mask: 0x6e261a, skin: 0x8d9174, lens: 0x2b3a41,
    team: 0x9c7b50, dark: 0x54442a, light: 0x9dffb0,
  },
}

// Joint layout in metres. The head centre sits near the 1.6 m camera height.
const HIPS = 0.955, ANKLE = 0.073
const UPPER = 0.29, FORE = 0.26, THIGH = 0.42, SHIN = 0.405
const SHOULDER = [0.18, 0.178, -0.005]

// How each weapon is held, in the gun's own frame (origin at the butt or, for
// the pistol, the top of the grip; barrel along -Z). pocket is where that
// origin sits in the chest frame.
const HOLDS = {
  rifle: { pocket: [0.112, 0.168, -0.15], right: [0, -0.064, -0.258], left: [0, 0.028, -0.53], muzzle: -0.87, bore: 0.04, kick: 1 },
  smg: { pocket: [0.108, 0.164, -0.15], right: [0, -0.056, -0.205], left: [0, -0.026, -0.42], muzzle: -0.61, bore: 0.046, kick: 0.7 },
  sniper: { pocket: [0.112, 0.168, -0.15], right: [0, -0.068, -0.284], left: [0, 0.014, -0.63], muzzle: -1.16, bore: 0.04, kick: 1.7 },
  pistol: { pocket: [0.02, 0.2, -0.5], right: [0, -0.046, 0.012], left: [-0.014, -0.052, 0.02], muzzle: -0.19, bore: 0.032, kick: 0.8 },
}
const GUNS = Object.keys(HOLDS)

// Scratch shared by every instance; updates never interleave.
const V = () => new T.Vector3(), Q = () => new T.Quaternion(), M = () => new T.Matrix4()
const mSpine = M(), mChest = M(), mClav = M(), mAim = M(), mInv = M(), mTmp = M(), basis = M()
const qChest = Q(), qClav = Q(), qAim = Q(), qLimb = Q(), qWant = Q(), qRelax = Q(), qTmp = Q()
const vStart = V(), vWrist = V(), vPole = V(), vTmp = V(), vAim = V(), one = new T.Vector3(1, 1, 1)
const ax = V(), ay = V(), az = V()
const euler = new T.Euler(0, 0, 0, 'YXZ')

// A hand frame from where the fingers point and where the palm faces.
function handFrame(out, fx, fy, fz, px, py, pz, s) {
  ay.set(-fx, -fy, -fz).normalize()
  ax.set(px, py, pz).multiplyScalar(-s)
  ax.addScaledVector(ay, -ax.dot(ay))
  if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0).addScaledVector(ay, -ay.x)
  ax.normalize()
  az.crossVectors(ax, ay)
  return out.setFromRotationMatrix(basis.makeBasis(ax, ay, az))
}
// Where the palm closes, in the hand's frame.
const PALM = { [-1]: new T.Vector3(0.02, -0.064, 0.004), 1: new T.Vector3(-0.02, -0.064, 0.004) }
for (const [type, hold] of Object.entries(HOLDS)) {
  const pistol = type === 'pistol'
  hold.q = {
    1: handFrame(Q(), ...(pistol ? [0, -0.5, -0.86, -1, 0, 0] : [0, -0.56, -0.83, -1, 0.05, 0]), 1),
    [-1]: handFrame(Q(), ...(pistol ? [0.5, -0.42, -0.76, 0.86, 0.15, 0.48] : [0.42, 0.22, -0.88, 0.58, 0.8, 0.1]), -1),
  }
}

// Equipment clips in the chest frame: right wrist, finger and palm directions,
// torso twist and lean, then the left wrist.
const HOLD_KNIFE = [0.2, -0.16, -0.3, 0.05, -0.6, -0.8, -1, 0, 0, 0, 0, -0.16, -0.07, -0.27]
const HOLD_NADE = [0.18, -0.12, -0.29, -0.15, -0.55, -0.82, -0.6, 0.75, 0, 0, 0, -0.16, -0.07, -0.27]
const CLIPS = {
  knife: [
    [0, HOLD_KNIFE],
    [0.08, [0.33, 0.14, -0.05, 0.35, 0.75, -0.55, -0.55, 0.3, -0.75, -0.36, 0.06, -0.2, 0.02, -0.33], 'out'],
    [0.19, [-0.14, -0.08, -0.5, -0.85, -0.25, -0.45, 0.05, -1, 0.05, 0.42, -0.16, -0.25, -0.06, -0.14], 'in'],
    [0.3, [-0.24, -0.18, -0.32, -0.75, -0.6, 0.1, 0.35, -0.9, 0.2, 0.5, -0.2, -0.25, -0.09, -0.14], 'out'],
    [0.45, HOLD_KNIFE],
  ],
  throw: [
    [0, HOLD_NADE],
    [0.11, [0.21, 0.34, 0.07, 0.05, 0.75, 0.6, 0, 0.3, -0.95, -0.5, 0.15, -0.1, 0.2, -0.57], 'out'],
    [0.19, [0.1, 0.34, -0.46, 0, 0.25, -1, 0, -0.55, -0.85, 0.3, -0.15, -0.22, 0, -0.2], 'in'],
    [0.34, [-0.14, -0.16, -0.38, -0.3, -0.9, -0.25, 0.5, 0.1, -0.85, 0.5, -0.3, -0.25, -0.06, -0.13], 'out'],
    [0.56, HOLD_NADE],
  ],
}
const clipFor = type => (type === 'knife' ? CLIPS.knife : CLIPS.throw)
const RELEASE = 0.19

// Death crumple: hit, knees buckle, topple forward, land, a small bounce and
// settle. Torso keys: hips position and rotation, spine, chest, neck, head.
const DEATH_TORSO = [
  [0, null],
  [0.13, [0, 0.93, 0.05, 0.1, 0.04, 0.03, 0.1, 0.02, 0, 0.18, 0.08, 0.02, 0.15, 0, 0, 0.35, 0.12, 0.1], 'out'],
  [0.5, [0.02, 0.5, 0.02, -0.2, 0.12, 0.06, -0.28, 0.05, 0.02, -0.32, 0.1, 0.05, -0.25, 0.05, 0, -0.4, 0.25, 0.12]],
  [0.86, [0.05, 0.32, -0.28, -0.95, 0.22, 0.18, -0.12, 0.08, 0.04, -0.05, 0.12, 0.08, -0.05, 0.1, 0, -0.1, 0.5, 0.2], 'in'],
  [1.08, [0.08, 0.17, -0.44, -1.45, 0.28, 0.28, 0.06, 0.1, 0.04, 0.08, 0.16, 0.08, 0.2, 0.15, 0, 0.15, 1.05, 0.3], 'in'],
  [1.2, [0.08, 0.2, -0.45, -1.38, 0.29, 0.29, 0.05, 0.1, 0.04, 0.06, 0.17, 0.08, 0.18, 0.15, 0, 0.12, 1.1, 0.31], 'out'],
  [1.4, [0.08, 0.165, -0.45, -1.48, 0.3, 0.3, 0.08, 0.1, 0.04, 0.08, 0.18, 0.08, 0.22, 0.15, 0, 0.18, 1.15, 0.32]],
]
// Limb keys: right and left wrists, right and left ankles, foot pitches, how
// far the knees turn down and how slack the arms hang.
const DEATH_LIMBS = [
  [0, null],
  [0.13, [0.3, 1.22, -0.3, -0.3, 1.26, -0.26, 0.13, ANKLE, 0.06, -0.13, ANKLE, -0.06, 0, 0, 0, 0.4], 'out'],
  [0.5, [0.27, 0.6, -0.22, -0.27, 0.64, -0.17, 0.13, 0.11, 0.27, -0.13, 0.11, 0.24, -1.1, -1.1, 1, 1]],
  [0.86, [0.32, 0.28, -0.62, -0.36, 0.3, -0.72, 0.14, 0.11, 0.36, -0.14, 0.11, 0.33, -1.25, -1.25, 1, 1], 'in'],
  [1.08, [0.34, 0.08, -0.84, -0.44, 0.08, -1.12, 0.15, 0.12, 0.45, -0.2, 0.12, 0.42, -1.35, -1.35, 1, 1], 'in'],
  [1.4, [0.34, 0.08, -0.84, -0.45, 0.08, -1.13, 0.15, 0.12, 0.46, -0.21, 0.12, 0.43, -1.35, -1.35, 1, 1]],
]
const DEATH_END = 1.4

// Shapes parts() lacks, in millimetres: an open dome and an open elliptic band.
const dome = (rx, ry, rz, cut) => new T.SphereGeometry(1, 20, 8, 0, PI * 2, 0, PI * cut).scale(rx, ry, rz)
const band = (top, bottom, h, depth, lift) => new T.CylinderGeometry(top, bottom, h, 22, 1, true).scale(1, 1, depth).translate(0, lift, 0)

function skeleton(root) {
  const bones = [], j = {}
  const bone = (name, parent, x, y, z) => {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    parent.add(b)
    bones.push(b)
    j[name] = b
  }
  bone('hips', root, 0, HIPS, 0)
  bone('spine', j.hips, 0, 0.11, 0)
  bone('chest', j.spine, 0, 0.17, 0.005)
  bone('neck', j.chest, 0, 0.22, 0.012)
  bone('head', j.neck, 0, 0.085, -0.012)
  bone('jaw', j.head, 0, 0.032, -0.024)
  for (const s of sides) {
    bone('clav' + s, j.chest, s * 0.025, 0.19, -0.005)
    bone('arm' + s, j['clav' + s], s * 0.155, -0.012, 0)
    bone('fore' + s, j['arm' + s], 0, -UPPER, 0)
    bone('hand' + s, j['fore' + s], 0, -FORE, 0)
    bone('thigh' + s, j.hips, s * 0.097, -0.065, 0)
    bone('shin' + s, j['thigh' + s], 0, -THIGH, 0)
    bone('foot' + s, j['shin' + s], 0, -SHIN, 0)
  }
  return { bones, j }
}

function soldierHead(piece, j, P) {
  piece(j.head, b => {
    b.oval(P.skin, 0, 80, -6, 172, 212, 196)
    b.oval(P.mask, 0, 40, -8, 184, 156, 200)
    b.oval(P.mask, 0, 28, -56, 124, 100, 98)
    b.oval(P.mask, 0, 96, 28, 178, 160, 160)
    b.oval(P.skin, 0, 80, -94, 24, 36, 24)
    b.box(P.skin, 0, 113, -84, 128, 24, 34, 10)
    b.box(P.webbing, 0, 30, -98, 96, 62, 24, 11)
    for (const y of [20, 32, 44]) b.box(ink, 0, y, -111, 54, 5, 3)
    for (const s of sides) b.box(P.webbing, s * 52, 36, -84, 40, 54, 30, 10, 0, s * 0.5, 0)
    // Wraparound ballistic glasses.
    b.box(ink, 0, 93, -99, 142, 42, 18, 7)
    b.box(P.lens, 0, 92, -108, 130, 30, 4)
    b.box(0x9cc4d8, -18, 101, -110.5, 70, 4, 2)
    for (const s of sides) {
      b.box(ink, s * 74, 94, -76, 14, 32, 52, 5, 0, s * 0.62, 0)
      b.box(ink, s * 90, 96, -24, 8, 10, 96)
    }
    // High-cut helmet tilted back over the brow: team band, rails, shroud.
    b.add(dome(130, 118, 136, 0.56), P.helmet, 0, 104, 6, 0.22)
    b.add(band(131, 131, 24, 1.035, 16), P.team, 0, 104, 6, 0.22)
    b.add(band(130, 130, 9, 1.045, -18), rubber, 0, 104, 6, 0.22)
    for (const s of sides) b.box(ink, s * 128, 98, 4, 14, 24, 150, 4, 0.22)
    b.box(ink, 0, 156, -122, 62, 42, 24, 8, -0.35)
    b.box(gunmetal, 0, 140, -136, 30, 30, 14, 4, -0.35)
    b.box(P.webbing, 0, 128, 134, 78, 52, 34, 10, 0.55)
    b.box(P.dark, 0, 214, 20, 84, 10, 74, 4, 0.22)
    // Headset cups and boom mic.
    for (const s of sides) {
      b.oval(ink, s * 104, 70, 4, 54, 96, 88)
      b.rod(P.webbing, [s * 122, 70, 4], [s * 134, 70, 4], 38, 34)
    }
    b.rod(ink, [-112, 50, -20], [-58, 22, -92], 5)
    b.oval(ink, -52, 20, -98, 22, 20, 26)
  })
  piece(j.head, b => {
    b.oval(P.light, 0, 160, 146, 18, 18, 10)
  }, 1)
}

function raiderHead(piece, j, P) {
  piece(j.head, b => {
    b.oval(P.skin, 0, 80, -6, 170, 212, 194)
    b.oval(0x3a2a1e, 0, 108, 22, 176, 150, 176)
    b.box(0x3a2a1e, 0, 110, -88, 122, 14, 24, 6)
    for (const s of sides) {
      b.oval(0xe8dcc8, s * 33, 94, -93, 24, 12, 10)
      b.oval(0x1d1612, s * 33, 94, -97, 11, 11, 5)
      b.box(P.skin, s * 33, 101, -92, 34, 8, 14, 3)
      b.oval(P.skin, s * 92, 80, -4, 26, 50, 34)
    }
    b.oval(P.skin, 0, 78, -99, 26, 40, 30)
    // Dust bandana over nose and mouth, knotted at the back.
    b.oval(P.mask, 0, 36, -14, 190, 112, 198)
    b.oval(P.mask, 0, 32, -60, 130, 94, 102)
    b.box(P.mask, 0, 48, 104, 42, 50, 32, 8, 0.4)
    // Caving helmet with a flared brim and the lamp.
    b.add(dome(124, 112, 130, 0.5), P.helmet, 0, 116, 2, 0.12)
    b.add(band(126, 152, 12, 1.05, -6), P.helmet, 0, 116, 2, 0.12)
    b.add(band(125, 125, 18, 1.05, 12), P.dark, 0, 116, 2, 0.12)
    b.box(P.dark, 0, 150, -122, 44, 44, 26, 6)
    b.rod(ink, [0, 152, -128], [0, 152, -160], 31, 29)
    b.rod(steel, [0, 152, -158], [0, 152, -165], 33, 33)
    b.rod(ink, [0, 182, -118], [0, 210, 90], 6, 6, 5)
  })
  piece(j.head, b => b.rod(P.light, [0, 152, -164], [0, 152, -168], 26, 26, 14), 1)
}

// Ugly, deformed, grinning face full of jagged rotten teeth for cursed NPCs
// in Basement Floor 2 and the possessed player in the ending reveal.
function cursedHead(piece, j, P) {
  const skin = 0x999b8c, pale = 0xadb0a0, hollow = 0x5c5e52, bruise = 0x4b4244, wart = 0x5c463e
  const lip = 0x4e2928, gum = 0x380c0f, mouth = 0x0d0203, blood = 0x3b0807, drool = 0x707a44
  const tooth = [0xd8cca0, 0xb89d58, 0x785628, 0x2a1d12, 0xcab678]
  piece(j.head, b => {
    // Pale corpse-ash asymmetric cranium with gaunt sunken temples & hollows.
    b.oval(skin, 0, 82, -6, 166, 212, 192)
    b.oval(0x2d241c, 0, 110, 22, 174, 148, 174)
    b.box(0x261d17, 0, 114, -88, 128, 14, 24, 6)
    b.box(pale, 0, 110, -85, 132, 22, 32, 10)
    // Asymmetric bloated/gaunt cheekbones and subtle bruised skin blemishes.
    b.oval(pale, -46, 62, -74, 50, 44, 42)
    b.oval(pale, 48, 68, -74, 44, 36, 40)
    b.oval(hollow, -48, 76, -82, 34, 24, 16)
    b.oval(hollow, 48, 52, -78, 36, 28, 16)
    b.oval(bruise, -30, 122, -90, 22, 14, 10)
    b.oval(wart, 50, 74, -86, 12, 12, 9)
    b.oval(bruise, -46, 44, -84, 24, 16, 10)
    for (const s of sides) b.oval(skin, s * 90, 78, -4, 26, 50, 34)
    // Crooked bulbous nose with dark uneven nostrils.
    b.oval(pale, 3, 78, -100, 30, 34, 28)
    b.oval(0x160a09, -8, 67, -106, 11, 8, 8)
    b.oval(0x160a09, 12, 68, -105, 13, 9, 8)
    // Deep bruised dark eye sockets + wide unblinking bloodshot staring eyes.
    for (const s of sides) {
      b.oval(0x1e1418, s * 34, 94, -89, 46, 34, 18)
      b.oval(0xebe5cf, s * 34, 94 + (s > 0 ? 2 : 0), -95, 30, s > 0 ? 22 : 20, 14)
      b.oval(0x881c16, s * 44, 94 + (s > 0 ? 2 : 0), -98, 8, 6, 4)
      b.oval(0x080606, s * 34 - (s < 0 ? 1 : 0), 94 + (s > 0 ? 2 : 0), -102, s > 0 ? 6.5 : 8.5, s > 0 ? 6.5 : 8.5, 5)
      b.box(0x261d17, s * 34, 111, -95, 38, 7, 12, 3, 0, 0, -s * 0.2)
    }
    // Recessed pitch-dark mouth cavity, thin corpse-bruised stretched upper lip,
    // dark rotting upper gums, and 11 prominent crooked rotten upper teeth.
    b.oval(mouth, 0, 42, -74, 104, 54, 48)
    b.box(lip, 0, 56, -94, 88, 9, 16, 4)
    b.box(gum, 0, 51, -93, 90, 10, 16, 4)
    for (const s of sides) {
      b.box(lip, s * 46, 59, -86, 28, 7, 12, 3, 0, s * 0.42, s * 0.34)
      b.box(blood, s * 52, 57, -84, 18, 5, 10, 2, 0, s * 0.45, s * 0.38)
    }
    for (let i = 0; i < 11; i++) {
      if (i === 7) continue
      const u = (i - 5) / 5
      const x = u * 44, y = 48 + u * u * 10, z = -100 + u * u * 18
      const h = 15 + ((i * 11) % 4) * 3.4
      const tilt = ((i % 3) - 1) * 0.16 + u * 0.2
      b.box(tooth[(i * 7 + 1) % tooth.length], x, y - h / 2, z, 8.2, h, 8, 1.6, (i % 2 ? 0.12 : -0.06), u * 0.35, tilt)
    }
    // Explorer caving helmet, knocked slightly askew.
    b.add(dome(124, 112, 130, 0.5), P.helmet, 4, 120, 4, 0.14, 0, -0.08)
    b.add(band(126, 152, 12, 1.05, -6), P.helmet, 4, 120, 4, 0.14, 0, -0.08)
    b.add(band(125, 125, 18, 1.05, 12), P.dark, 4, 120, 4, 0.14, 0, -0.08)
    b.box(P.dark, 6, 154, -120, 44, 44, 26, 6, 0, 0, -0.08)
    b.rod(ink, [6, 156, -126], [8, 156, -158], 31, 29)
    b.rod(steel, [8, 156, -156], [8, 156, -163], 33, 33)
    b.rod(ink, [6, 186, -116], [4, 214, 92], 6, 6, 5)
  })
  // Hinged jaw: corpse-pale chin, thin bruised lower lip, dark gums & jagged lower teeth.
  piece(j.jaw, b => {
    b.oval(skin, 0, -28, -44, 132, 62, 112)
    b.oval(pale, 0, -44, -74, 76, 36, 46)
    b.oval(mouth, 0, -2, -52, 92, 32, 48)
    b.oval(0x4c1a1d, 0, -8, -64, 48, 16, 40)
    b.box(lip, 0, -16, -77, 82, 8, 14, 4)
    b.box(gum, 0, -10, -75, 82, 10, 16, 4)
    for (let i = 0; i < 10; i++) {
      if (i === 2) continue
      const u = (i - 4.5) / 4.5
      const x = u * 39, y = -8 + u * u * 9, z = -80 + u * u * 16
      const h = 14 + ((i * 13) % 4) * 3.0
      const tilt = ((i % 3) - 1) * 0.18 - u * 0.16
      b.box(tooth[(i * 5 + 2) % tooth.length], x, y + h / 2, z, 7.8, h, 7.5, 1.5, -0.08, u * 0.3, tilt)
    }
    // Subtle dried blood & drool trickling down the chin.
    b.rod(blood, [16, -18, -84], [19, -52, -78], 5.5, 2.5, 5)
    b.rod(drool, [-11, -16, -84], [-13, -62, -79], 4.5, 2, 5)
  })
  // Cold pinpoint eye catchlights & dim eerie helmet lamp.
  piece(j.head, b => {
    b.rod(P.light, [8, 156, -162], [8, 156, -166], 24, 24, 14)
    for (const s of sides) b.oval(0xffffff, s * 34 - 2, 96 + (s > 0 ? 2 : 0), -105, 3.2, 3.2, 2)
  }, 1)
}

function torso(piece, j, P, raider, cursed) {
  piece(j.hips, b => {
    b.box(P.pants, 0, -40, 8, 324, 200, 232, 74)
    b.box(P.pants, 0, -104, 2, 190, 90, 170, 40)
    for (const s of sides) b.oval(P.pants, s * 76, -64, 56, 150, 140, 120)
    b.box(P.webbing, 0, 42, 6, 338, 58, 246, 22)
    b.box(steel, 0, 42, -120, 64, 40, 12, 4)
    b.box(P.webbing, -152, 0, 40, 60, 105, 120, 14)
    if (raider) b.rod(0x5e6b4a, [150, -10, 50], [150, 120, 50], 48, 46)
    else b.box(P.webbing, 120, 10, 88, 70, 95, 70, 12)
  })
  piece(j.spine, b => {
    b.oval(P.shirt, 0, 64, 6, 318, 250, 226)
    b.box(P.carrier, 0, 92, 4, 332, 134, 242, 48)
  })
  piece(j.chest, b => {
    b.box(P.shirt, 0, 105, 10, 336, 290, 212, 88)
    b.oval(P.shirt, 0, 205, 14, 300, 120, 190)
    b.rod(P.shirt, [0, 225, 6], [0, 268, 0], 84, 74)
    if (raider) {
      // Open leather vest, a bandolier and a pack.
      for (const s of sides) b.box(P.carrier, s * 92, 100, -88, 120, 290, 50, 18, -0.04, s * 0.12, 0)
      b.box(P.carrier, 0, 104, 112, 300, 300, 50, 18, 0.03)
      b.rod(P.webbing, [-140, 250, -60], [140, -10, -100], 24, 24, 6)
      for (let i = 0; i < 5; i++) b.box(0xb9933e, -105 + i * 52, 214 - i * 48, -118 + i * 0.0, 16, 36, 16, 3, 0, 0, -0.75)
      b.box(0x7a6a48, 0, 110, 178, 250, 290, 120, 40)
      b.rod(0x5e5a3a, [-130, 268, 186], [130, 268, 186], 62, 62)
      b.box(P.webbing, 0, 60, 244, 200, 110, 26, 10)
    } else {
      b.box(P.carrier, 0, 90, -108, 288, 300, 52, 20, -0.04)
      b.box(P.carrier, 0, 104, 118, 296, 318, 56, 20, 0.03)
      for (const s of sides) b.box(P.carrier, s * 98, 238, 6, 70, 34, 236, 10)
      for (const x of [-84, 0, 84]) {
        b.box(P.webbing, x, 36, -150, 74, 112, 50, 10)
        b.box(ink, x, 104, -150, 52, 26, 32, 4)
      }
      b.box(P.webbing, 0, 170, -140, 178, 66, 22, 8)
      b.box(P.team, 0, 172, -152, 92, 44, 6, 2)
      b.box(P.webbing, 20, 104, 156, 208, 250, 40, 14)
      b.box(ink, -96, 160, 172, 66, 150, 54, 10)
      b.rod(ink, [-108, 230, 178], [-118, 470, 190], 7, 4, 6)
    }
  })
  piece(j.neck, b => b.rod(raider ? P.skin : P.mask, [0, -20, 0], [0, 100, -8], 58, 54))
  if (cursed) cursedHead(piece, j, P)
  else if (raider) raiderHead(piece, j, P)
  else soldierHead(piece, j, P)
}

function limbs(piece, j, P, raider) {
  for (const s of sides) {
    piece(j['clav' + s], b => b.oval(P.shirt, s * 78, 8, 8, 170, 84, 150))
    piece(j['arm' + s], b => {
      b.oval(P.shirt, 0, -25, 4, 122, 150, 128)
      b.rod(P.shirt, [0, -30, 0], [0, -272, 0], 52, 44, 12)
      if (!raider) {
        b.box(P.team, s * 54, -80, -2, 16, 86, 76, 6, 0, 0, s * 0.06)
        b.rod(P.team, [0, -150, 0], [0, -176, 0], 50, 49)
      } else b.rod(P.shirt, [0, -236, 0], [0, -268, 0], 50, 49)
      b.oval(P.shirt, 0, -282, 6, 92, 84, 96)
    })
    piece(j['fore' + s], b => {
      const sleeve = raider ? P.skin : P.shirt
      if (!raider) b.box(P.pad, 0, -12, 40, 82, 96, 46, 16)
      b.rod(sleeve, [0, 0, 0], [0, -150, 0], 46, 41, 12)
      b.rod(sleeve, [0, -140, 0], [0, -215, 0], 41, 37, 12)
      b.rod(P.glove, [0, -200, 0], [0, -250, 0], 39, 37)
    })
    piece(j['hand' + s], b => {
      b.box(P.glove, 0, -46, 0, 40, 82, 80, 14)
      b.box(P.glove, -s * 14, -90, 4, 46, 40, 76, 15)
      b.rod(P.glove, [-s * 10, -24, -36], [-s * 28, -64, -50], 13, 11)
      b.box(ink, s * 21, -42, 0, 5, 40, 52, 2)
    })
    piece(j['thigh' + s], b => {
      b.oval(P.pants, s * 8, -40, 4, 188, 190, 200)
      b.rod(P.pants, [0, -40, 0], [0, -400, -6], 94, 64, 12)
      b.box(P.webbing, s * 78, -205, -6, 32, 128, 112, 10)
      b.rod(P.webbing, [0, -110, 0], [0, -136, 0], 95, 93)
      b.oval(P.pants, 0, -414, -8, 122, 112, 128)
      if (s > 0 && !raider) {
        b.box(ink, 84, -150, 8, 40, 156, 74, 10)
        b.box(ink, 84, -66, 26, 30, 56, 46, 8)
      }
    })
    piece(j['shin' + s], b => {
      b.box(P.pad, 0, -24, -58, 104, 124, 54, 20)
      b.oval(P.pants, 0, -120, 10, 124, 200, 126)
      b.rod(P.pants, [0, -20, 0], [0, -290, 4], 64, 50, 12)
      b.rod(P.boot, [0, -262, 4], [0, -392, 6], 54, 52, 12)
      b.box(rubber, 0, -330, -48, 36, 110, 10, 3)
    })
    piece(j['foot' + s], b => {
      b.box(P.boot, 0, -26, -32, 98, 66, 196, 28)
      b.oval(P.boot, 0, -40, -118, 98, 64, 84)
      b.box(P.boot, 0, -38, 54, 92, 60, 72, 20)
      b.box(0x1a1a18, 0, -64, -36, 106, 18, 262, 6)
    })
  }
}

// Third-person guns, origin at the butt (pistol: top of the grip).
function gunGeometry(type) {
  const b = parts()
  if (type === 'rifle') {
    const coat = 0x484f51
    b.box(rubber, 0, -2, -10, 44, 118, 22, 8)
    b.box(ink, 0, 4, -95, 46, 96, 160, 14)
    b.box(coat, 0, 44, -100, 40, 18, 120, 6)
    b.rod(gunmetal, [0, 34, -170], [0, 34, -240], 17)
    b.box(coat, 0, 6, -330, 48, 54, 190, 6)
    b.box(coat, 0, 46, -345, 52, 46, 230, 5)
    b.box(ink, 0, -58, -262, 30, 96, 42, 8, -0.32)
    b.box(ink, 0, -20, -300, 10, 8, 66)
    b.box(ink, 0, -92, -372, 32, 140, 72, 6, 0.2)
    b.box(ink, 0, 40, -565, 58, 62, 270, 10)
    b.box(gunmetal, 0, 75, -470, 20, 8, 460)
    b.rod(steel, [0, 40, -700], [0, 40, -812], 10)
    b.rod(ink, [0, 40, -812], [0, 40, -862], 15)
    b.box(ink, 0, 102, -350, 42, 50, 86, 10)
    b.box(gunmetal, 0, 80, -350, 32, 16, 60, 3)
    b.box(amber, 0, 104, -394, 30, 32, 4)
    b.box(ink, 0, 88, -690, 10, 38, 14)
  } else if (type === 'smg') {
    const coat = 0x949b9e
    b.box(ink, 0, 0, -8, 40, 96, 18, 6)
    b.box(coat, 0, 20, -80, 36, 60, 130, 10)
    b.box(coat, 0, 30, -260, 54, 86, 260, 12)
    b.box(ink, 0, -50, -205, 30, 88, 40, 8, -0.25)
    b.box(ink, 0, -95, -300, 28, 120, 46, 5, 0.05)
    b.box(ink, 0, -10, -420, 50, 52, 110, 12)
    b.box(gunmetal, 0, 80, -260, 18, 8, 230)
    b.box(ink, 0, 102, -260, 36, 40, 70, 8)
    b.box(amber, 0, 104, -297, 26, 26, 4)
    b.rod(ink, [0, 46, -390], [0, 46, -605], 22)
  } else if (type === 'sniper') {
    const olive = 0x626344
    b.box(rubber, 0, -6, -10, 48, 128, 22, 8)
    b.box(olive, 0, 0, -110, 50, 104, 190, 16)
    b.box(olive, 0, 50, -110, 44, 26, 150, 8)
    b.box(gunmetal, 0, 40, -370, 54, 60, 290, 6)
    b.box(ink, 0, -62, -285, 32, 98, 44, 8, -0.3)
    b.box(ink, 0, -60, -400, 36, 100, 70, 5, 0.1)
    b.box(olive, 0, 36, -680, 62, 66, 340, 12)
    b.rod(gunmetal, [0, 40, -850], [0, 40, -1090], 12)
    b.rod(ink, [0, 40, -1090], [0, 40, -1150], 19)
    b.rod(ink, [0, 112, -250], [0, 112, -560], 22)
    b.rod(ink, [0, 112, -205], [0, 112, -265], 31, 22)
    b.rod(ink, [0, 112, -545], [0, 112, -610], 22, 34)
    b.rod(amber, [0, 112, -610], [0, 112, -614], 30)
    for (const z of [-300, -500]) b.box(gunmetal, 0, 80, z, 26, 34, 30)
    for (const s of sides) b.rod(gunmetal, [s * 14, 2, -800], [s * 18, 0, -560], 6)
  } else {
    const coat = 0x5b646c
    b.box(coat, 0, 32, -78, 30, 34, 196, 5)
    b.box(ink, 0, 8, -72, 28, 20, 176, 4)
    b.box(ink, 0, -44, 14, 30, 100, 50, 8, -0.24)
    b.box(ink, 0, -12, -36, 8, 24, 48)
    b.box(ink, 0, 52, 8, 14, 8, 10)
    b.box(ink, 0, 52, -168, 6, 8, 8)
  }
  return b.geometry()
}

function contactShadow(root) {
  const data = new Uint8Array(32 * 32 * 4)
  for (let i = 0; i < 32 * 32; i++) {
    const x = i % 32 - 15.5, y = Math.floor(i / 32) - 15.5
    data[i * 4 + 3] = 131 * Math.max(0, 1 - (x * x + y * y) / 228) ** 2
  }
  const map = new T.DataTexture(data, 32, 32)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const shadow = new T.Mesh(new T.PlaneGeometry(1.47, 1.06),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
  shadow.rotation.x = -PI / 2
  shadow.position.y = 0.023
  shadow.name = 'contact'
  root.add(shadow)
}

// Each team shares one template: geometry, materials and the bind pose. A
// player clones the joints and gets its own bone texture.
function template(team) {
  const P = palettes[team], cursed = team === 'cursed', raider = team === 'raider' || cursed
  const root = new T.Group()
  const { bones, j } = skeleton(root)
  const skin = rigidSkin(root, bones)
  const piece = (bone, draw, layer = 0) => {
    const b = parts()
    draw(b)
    skin.add(bone, b.geometry(), layer)
  }
  torso(piece, j, P, raider, cursed)
  limbs(piece, j, P, raider)
  const body = skin.build([characterMaterial(), glowMaterial(cursed ? 1.8 : raider ? 2.6 : 2.2)])
  // The world shadow map is static. Moving soldiers use a contact shadow.
  body.receiveShadow = true
  if (cursed) body.castShadow = true
  const rigid = characterMaterial()
  const aim = new T.Group()
  aim.name = 'aim'
  j.chest.add(aim)
  for (const type of GUNS) {
    const gun = new T.Mesh(mergeVertices(gunGeometry(type)), rigid)
    gun.name = 'gun-' + type
    gun.visible = false
    aim.add(gun)
  }
  for (const type of equipment) {
    const item = makeEquipment(j.hand1, type, rigid, false)
    item.name = 'item-' + type
    if (type === 'knife') item.position.set(-0.008, -0.07, 0.004)
    else item.position.set(-0.034, -0.07, -0.006)
    item.visible = false
  }
  muzzle(aim).name = 'muzzle'
  contactShadow(root)
  return root
}

const shared = new Map()
export function createSoldier(team) {
  if (!palettes[team]) team = 'red'
  let assets = shared.get(team)
  if (!assets) {
    assets = { root: template(team), refs: 0 }
    shared.set(team, assets)
  }
  assets.refs++
  const root = cloneRig(assets.root)
  const get = name => root.getObjectByName(name)
  const j = {}
  for (const name of ['hips', 'spine', 'chest', 'neck', 'head', 'jaw']) j[name] = get(name)
  for (const s of sides) for (const name of ['clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot']) j[name + s] = get(name + s)
  const isCursed = team === 'cursed'
  const aim = get('aim'), flash = get('muzzle'), shadow = get('contact')
  const items = {}
  for (const type of GUNS) items[type] = get('gun-' + type)
  for (const type of equipment) items[type] = get('item-' + type)

  const seed = Math.random() * 100
  let phase = Math.random(), clock = seed, gait = 0, speed = 0, duck = 0, kneel = 0, air = 0
  let airTime = 0, landT = 9, landPower = 0, recoilT = 9, recoilFrom = 0, kickScale = 1
  let action = null, actionT = 9, deathT = -1, frames = 0, shown = null, held = 'rifle'
  let tracked = false, disposed = false
  const last = new T.Vector3(), vel = new T.Vector2(), heading = new T.Vector2(0, -1)
  const torsoPose = new Array(18).fill(0), limbPose = new Array(16).fill(0)
  const torsoLive = torsoPose.slice(), limbLive = limbPose.slice()
  const grips = { 1: new T.Quaternion(), [-1]: new T.Quaternion() }
  const clipPose = HOLD_KNIFE.slice(), clipFrom = HOLD_KNIFE.slice()
  const dropPos = new T.Vector3(), dropQ = new T.Quaternion()
  let dropped = false

  function show(type) {
    for (const [name, item] of Object.entries(items)) item.visible = name === type
    const hold = HOLDS[type]
    if (hold) flash.position.set(0, hold.bore, hold.muzzle - 0.03)
    shown = type
  }
  const recoil = t => (t < 0.035 ? easeOut(t / 0.035) : Math.exp(-(t - 0.035) * 15))
  const recoilNow = () => Math.max(recoilFrom * Math.exp(-recoilT * 15), recoil(recoilT))

  function update(dt, { moving = 0, pitch = 0, crouch = false, weapon = 'rifle', dead = false, grounded, possessed = false, grin = 1, armed = false, seated = false, relaxed = false, headYaw = 0 } = {}) {
    clock += dt
    frames++
    // Root-local velocity from how arena moves the root. Teleports are ignored.
    if (dt > 0) {
      if (tracked) {
        const dx = root.position.x - last.x, dz = root.position.z - last.z
        const c = Math.cos(root.rotation.y), sn = Math.sin(root.rotation.y)
        let lx = (dx * c - dz * sn) / dt, lz = (dx * sn + dz * c) / dt
        if (lx * lx + lz * lz > 144) lx = lz = 0
        const k = 1 - Math.exp(-dt * 9)
        vel.x += (lx - vel.x) * k
        vel.y += (lz - vel.y) * k
      }
      last.copy(root.position)
      tracked = true
    }
    const measured = vel.length()
    const v = possessed || seated ? 0 : measured > 0.25 ? measured : moving * 9
    if (measured > 0.25) {
      const k = 1 - Math.exp(-dt * 8)
      heading.x += (vel.x / measured - heading.x) * k
      heading.y += (vel.y / measured - heading.y) * k
      heading.normalize()
    } else if (v > 0.1) heading.set(0, -1)

    if (dead) deathT = deathT < 0 ? (frames < 3 ? DEATH_END + 1 : 0) : deathT + dt
    else deathT = -1
    if (action) {
      actionT += dt
      if (dead || actionT >= clipFor(action).at(-1)[0]) action = null
    }
    held = relaxed ? null : isCursed ? (armed ? (action || weapon) : null) : (action || weapon)
    if (held !== shown) show(held)
    const gun = held ? HOLDS[held] : null
    const live = !dead

    gait = damp(gait, live ? clamp((v - 0.15) / 1.4, 0, 1) : 0, 7, dt)
    speed = damp(speed, live ? v : 0, 6, dt)
    duck = damp(duck, crouch && live ? 1 : 0, 10, dt)
    kneel = damp(kneel, crouch && live && v < 0.6 ? 1 : 0, 6, dt)
    const flying = grounded === false && live
    if (flying) airTime += dt
    else {
      if (airTime > 0.2) {
        landT = 0
        landPower = clamp(airTime * 1.6, 0.4, 1)
      }
      airTime = 0
    }
    air = damp(air, flying ? 1 : 0, 9, dt)
    landT += dt
    recoilT += dt
    const land = landPower * (landT < 0.06 ? easeOut(landT / 0.06) : landT < 0.42 ? 1 - ease((landT - 0.06) / 0.36) : 0)
    const run = clamp((speed - 2.6) / 2.4, 0, 1)
    const sprint = clamp((speed - 6.1) / 1, 0, 1) * (gun && held !== 'pistol' ? 1 : 0)
    const cadence = 1 + 0.09 * speed
    if (gait > 0.01) phase = (phase + dt * cadence) % 1
    const kick = gun && live ? recoilNow() * kickScale : 0
    const breath = Math.sin(clock * 1.75 + seed)
    const still = 1 - gait

    // Equipment clip, in the chest frame.
    if (!gun && !relaxed && (!isCursed || armed)) {
      const keys = action ? clipFor(action) : null
      if (keys) track(actionT, keys, clipPose, clipFrom)
      else {
        const hold = held === 'knife' ? HOLD_KNIFE : HOLD_NADE
        for (let i = 0; i < 14; i++) clipPose[i] = damp(clipPose[i], hold[i], 14, dt)
      }
      if (action && action !== 'knife') items[action].visible = actionT < RELEASE || actionT > 0.5
    }
    const twist = gun || relaxed || (isCursed && !armed) ? 0 : clipPose[9], bend = gun || relaxed || (isCursed && !armed) ? 0 : clipPose[10]

    // Feet: stance on the ground, swing on an arc, along the travel direction.
    const stance = lerp(0.6, 0.3, run)
    const reach = lerp(0.38, 0.28, duck)
    const stride = Math.min(reach, speed * stance / (2 * cadence)) * gait
    const lift = (0.08 + 0.2 * run - 0.03 * duck) * gait
    const sideways = Math.abs(heading.x)
    const feet = [0, 0]
    for (const s of sides) {
      const u = (phase + (s < 0 ? 0 : 0.5) + stance / 2) % 1
      let along, up = 0, toe, pass = 0
      if (u < stance) {
        const a = u / stance
        along = stride * (1 - 2 * a)
        toe = -Math.max(0, a - 0.72) * 2.2 * gait
      } else {
        const w = (u - stance) / (1 - stance)
        along = -stride + 2 * stride * ease(w)
        up = lift * Math.sin(PI * w)
        toe = lerp(-0.25 - 0.6 * run, 0.3, w) * Math.sin(PI * Math.min(1, w * 1.15)) * gait
        pass = -0.09 * sideways * Math.sin(PI * w) * gait
      }
      const o = s < 0 ? 9 : 6
      const stagger = (gun && held !== 'pistol' ? (s < 0 ? -0.09 : 0.08) : (s < 0 ? -0.04 : 0.04)) * still
      let x = s * (lerp(0.13, 0.115, gait) + 0.035 * duck) + along * heading.x * 0.65
      let y = ANKLE + up + Math.max(0, -toe) * 0.07 * (u < stance ? 1 : 0)
      let z = stagger + (s < 0 ? -0.1 : 0.1) * duck * (1 - gait) + along * heading.y + pass
      let p = toe
      // Kneeling: right knee down, left foot planted ahead.
      x = lerp(x, s < 0 ? -0.15 : 0.13, kneel)
      y = lerp(y, s < 0 ? ANKLE : 0.13, kneel)
      z = lerp(z, s < 0 ? -0.25 : 0.36, kneel)
      p = lerp(p, s < 0 ? 0 : -1.15, kneel)
      // Airborne: knees tucked.
      x = lerp(x, s * 0.12, air)
      y = lerp(y, s < 0 ? 0.36 : 0.3, air)
      z = lerp(z, s < 0 ? -0.08 : 0.14, air)
      p = lerp(p, -0.4, air)
      if (seated && live) {
        x = s * 0.15
        y = ANKLE
        z = -0.37
        p = 0
      }
      limbPose[o] = x
      limbPose[o + 1] = y
      limbPose[o + 2] = z
      limbPose[s < 0 ? 13 : 12] = p
      feet[s < 0 ? 0 : 1] = up
    }
    const footZ = limbPose[11] - limbPose[8]

    // Torso: hips carry bob, sway and twist; spine and chest counter them.
    const bob = gait * lerp(0.016, -0.034, run) * Math.cos(4 * PI * phase)
    let hy = HIPS - 0.02 * gait - 0.025 * run * gait - 0.02 * sprint + bob
    hy = lerp(hy, 0.6, duck)
    hy = lerp(hy, 0.5, kneel) - 0.12 * land
    if (seated && live) hy = 0.51
    const hx = seated && live ? 0 : -0.026 * (1 - 0.6 * run) * gait * Math.cos(2 * PI * phase) + 0.012 * Math.sin(clock * 0.7 + seed) * still
    const pelvisYaw = seated && live ? 0 : clamp(footZ * 0.3, -0.2, 0.2) + (gun && held !== 'pistol' ? -0.12 : 0) * still * (1 - duck)
    const pelvisRoll = seated && live ? 0 : clamp((feet[0] - feet[1]) * 0.3, -0.07, 0.07)
    const lean = seated && live ? 0.05 : -(0.05 + 0.15 * run + 0.12 * sprint) * gait - 0.3 * duck + 0.12 * kneel - 0.1 * land + 0.06 * air
    const look = clamp(pitch, -1.2, 1.2) * 0.28 * (1 - sprint)
    const strafe = clamp(vel.x / 6, -1, 1) * -0.07
    const tp = torsoPose
    tp[0] = hx; tp[1] = hy; tp[2] = seated && live ? 0.02 : 0.035 * duck
    tp[3] = lean * 0.4; tp[4] = pelvisYaw + 0.25 * twist; tp[5] = pelvisRoll
    tp[6] = lean * 0.3 + look * 0.4 + bend * 0.4; tp[7] = -0.5 * pelvisYaw + 0.3 * twist; tp[8] = -0.5 * pelvisRoll
    tp[9] = lean * 0.3 + look * 0.6 + bend * 0.6 + 0.012 * breath + 0.035 * kick; tp[10] = -0.5 * pelvisYaw + 0.45 * twist; tp[11] = -0.5 * pelvisRoll + strafe
    const gaze = clamp(pitch, -0.8, 0.85) * 0.9
    const rest = gaze - tp[3] - tp[6] - tp[9]
    const weld = gun && held !== 'pistol' ? 1 - sprint : 0
    tp[12] = rest * 0.35; tp[13] = -twist * 0.3 + headYaw * 0.35; tp[14] = 0
    tp[15] = rest * 0.65 + 0.06 * weld + 0.02 * kick; tp[16] = -twist * 0.5 + headYaw * 0.65; tp[17] = -0.09 * weld
    if (isCursed && live) {
      // Unnatural tilted head, hypnotic trance sway, and manic grin tremor.
      const tiltDir = seed % 2 < 1 ? 1 : -1
      const twitch = Math.sin(clock * 23 + seed) * Math.max(0, Math.sin(clock * 3.7 + seed)) * 0.08
      const laughShake = Math.sin(clock * 15 + seed) * 0.045
      if (possessed) {
        const g = clamp(grin, 0, 1)
        if (!seated) tp[0] += Math.sin(clock * 0.85) * 0.022
        tp[6] = (seated ? 0.02 : -0.04) + Math.sin(clock * 1.1) * 0.02
        tp[9] = (seated ? 0.01 : -0.05) + 0.02 * breath + 0.035 * kick
        tp[12] = 0.06
        tp[14] = 0.14 * g
        tp[15] = 0.08 + laughShake * 0.4 + 0.02 * kick
        tp[16] = headYaw + Math.sin(clock * 0.9) * 0.04 + twitch * 0.6
        tp[17] = 0.22 * g + twitch
      } else {
        tp[6] -= 0.12
        tp[9] -= 0.14
        tp[12] += 0.14
        tp[14] = tiltDir * 0.14
        tp[15] += 0.1 + laughShake
        tp[16] = headYaw + Math.sin(clock * 2.1 + seed) * 0.14 + twitch
        tp[17] = tiltDir * (0.28 + 0.08 * Math.sin(clock * 1.6 + seed)) + twitch
      }
    }
    if (deathT >= 0) {
      for (let i = 0; i < 18; i++) torsoLive[i] = tp[i]
      track(deathT, DEATH_TORSO, tp, torsoLive)
    }
    j.hips.position.set(tp[0], tp[1], tp[2])
    j.hips.quaternion.setFromEuler(euler.set(tp[3], tp[4], tp[5]))
    j.spine.quaternion.setFromEuler(euler.set(tp[6], tp[7], tp[8]))
    j.chest.quaternion.setFromEuler(euler.set(tp[9], tp[10], tp[11]))
    j.neck.quaternion.setFromEuler(euler.set(tp[12], tp[13], tp[14]))
    j.head.quaternion.setFromEuler(euler.set(tp[15], tp[16], tp[17]))
    if (isCursed && j.jaw) {
      // Grotesque wide grin with continuous manic giggle chatter; frozen open in death.
      const g = clamp(grin, 0, 1)
      const chatter = live
        ? (possessed
          ? lerp(0.14, 0.36, g) + Math.abs(Math.sin(clock * 12)) * 0.05 * g
          : 0.22 + Math.abs(Math.sin(clock * 11 + seed)) * 0.15 * (0.5 + 0.5 * Math.sin(clock * 2.7 + seed)))
        : 0.28
      j.jaw.rotation.x = -chatter
    }
    j.hips.updateMatrix()
    j.spine.updateMatrix()
    j.chest.updateMatrix()
    mSpine.multiplyMatrices(j.hips.matrix, j.spine.matrix)
    mChest.multiplyMatrices(mSpine, j.chest.matrix)
    mInv.copy(mChest).invert()
    qChest.copy(j.hips.quaternion).multiply(j.spine.quaternion).multiply(j.chest.quaternion)

    // The gun: at the shoulder pocket, along the view, kicked back on each shot.
    if (gun) {
      euler.set(clamp(pitch, -1.25, 1.3) + 0.07 * kick * (held === 'pistol' ? 2 : 1) - 0.75 * sprint + 0.006 * breath, 0.55 * sprint - 0.02, 0.3 * sprint)
      qAim.setFromEuler(euler)
      vAim.fromArray(gun.pocket)
      vAim.x -= 0.05 * sprint
      vAim.y -= 0.08 * sprint
      vAim.applyMatrix4(mChest)
      vAim.add(vTmp.set(0, 0, 0.04 * kick).applyQuaternion(qAim))
      if (deathT >= 0) {
        // Dropped: falls from the hands and lands on its side.
        if (deathT < 0.15 || !dropped) {
          dropPos.copy(vAim)
          dropQ.copy(qAim)
          dropped = deathT >= 0.15
        }
        const u = clamp((deathT - 0.15) / 0.35, 0, 1)
        const bounce = deathT > 0.5 ? Math.sin(clamp((deathT - 0.5) / 0.16, 0, 1) * PI) * 0.035 : 0
        vAim.set(lerp(dropPos.x, 0.42, u), lerp(dropPos.y, 0.035, u * u) + bounce, lerp(dropPos.z, -0.3, u))
        qAim.copy(dropQ).slerp(qTmp.setFromEuler(euler.set(0, 0.5, PI / 2)), ease(u))
      } else dropped = false
      mAim.compose(vAim, qAim, one)
      mTmp.multiplyMatrices(mInv, mAim).decompose(aim.position, aim.quaternion, aim.scale)
    }
    flash.visible = !!gun && live && recoilT < 0.05

    // Arms: wrists from the grips (or creepy cursed reach / trance hang), then clavicles and IK.
    for (const s of sides) {
      const o = s > 0 ? 0 : 3
      if (relaxed) {
        // Seated calmly with hands resting comfortably on knees/thighs.
        vWrist.set(s * 0.17, -0.22 + 0.01 * breath, -0.28).applyMatrix4(mChest)
        qWant.copy(qChest).multiply(handFrame(qTmp, -s * 0.12, -0.55, -0.82, -s * 0.3, -0.9, 0.25, s))
      } else if (isCursed && !gun) {
        if (possessed) {
          vWrist.set(s * 0.25, -0.34 + 0.015 * breath, -0.05 + 0.01 * Math.sin(clock * 1.3 + s)).applyMatrix4(mChest)
          qWant.copy(qChest).multiply(handFrame(qTmp, -s * 0.1, -0.96, -0.25, -s, 0, 0.2, s))
        } else {
          const swing = Math.sin(phase * PI * 2 + (s > 0 ? 0 : PI)) * 0.09 * gait
          const strike = recoilT < 0.35 ? Math.sin(recoilT / 0.35 * PI) * 0.28 : 0
          vWrist.set(s * 0.22, -0.04 + 0.04 * Math.sin(clock * 4 + s + seed) + strike * 0.14, -0.34 - swing - strike).applyMatrix4(mChest)
          qWant.copy(qChest).multiply(handFrame(qTmp, -s * 0.2, -0.35, -0.9, -s * 0.7, -0.6, 0.2, s))
        }
      } else if (gun) {
        vWrist.fromArray(s > 0 ? gun.right : gun.left).applyMatrix4(mAim)
        qWant.copy(qAim).multiply(gun.q[s])
      } else if (s > 0) {
        vWrist.fromArray(clipPose, 0).applyMatrix4(mChest)
        qWant.copy(qChest).multiply(handFrame(qTmp, clipPose[3], clipPose[4], clipPose[5], clipPose[6], clipPose[7], clipPose[8], 1))
      } else {
        vWrist.fromArray(clipPose, 11).applyMatrix4(mChest)
        qWant.copy(qChest).multiply(handFrame(qTmp, 0.3, 0.1, -0.95, 0.9, 0.2, 0.3, -1))
      }
      vWrist.sub(vTmp.copy(PALM[s]).applyQuaternion(qWant))
      limbPose[o] = vWrist.x
      limbPose[o + 1] = vWrist.y
      limbPose[o + 2] = vWrist.z
      grips[s].copy(qWant)
    }
    limbPose[14] = 0
    limbPose[15] = 0
    if (deathT >= 0) {
      for (let i = 0; i < 16; i++) limbLive[i] = limbPose[i]
      track(deathT, DEATH_LIMBS, limbPose, limbLive)
    }
    const slack = limbPose[15], knees = limbPose[14]
    for (const s of sides) {
      const o = s > 0 ? 0 : 3
      const clav = j['clav' + s], arm = j['arm' + s], fore = j['fore' + s], hand = j['hand' + s]
      vWrist.set(limbPose[o], limbPose[o + 1], limbPose[o + 2])
      vTmp.copy(vWrist).applyMatrix4(mInv)
      const protract = clamp(-(vTmp.z - SHOULDER[2]) * 0.3, -0.12, 0.3) - (s > 0 ? 0.1 * kick : 0)
      const elevate = clamp((vTmp.y - SHOULDER[1]) * 0.4, -0.12, 0.35) + 0.01 * breath
      clav.quaternion.setFromEuler(euler.set(0, s * protract, s * elevate))
      clav.updateMatrix()
      mClav.multiplyMatrices(mChest, clav.matrix)
      qClav.copy(qChest).multiply(clav.quaternion)
      vStart.copy(arm.position).applyMatrix4(mClav)
      // Hands raised above the shoulder lift the elbow out to the side.
      const raise = clamp((vTmp.y - SHOULDER[1]) / 0.2, 0, 1) * (1 - slack)
      vPole.set(s * lerp(0.55, 0.9, slack + raise * 0.5), -1 + 1.1 * raise, lerp(s > 0 ? 0.25 : 0.05, 0.4, slack) + 0.2 * raise).applyQuaternion(qChest)
      limb(arm, fore, qClav, vStart, vWrist, vPole, UPPER, FORE, 1, qLimb)
      orient(hand, qLimb, grips[s])
      if (slack > 0) hand.quaternion.slerp(qRelax.setFromEuler(euler.set(0.35, 0, s * 0.15)), slack)
    }
    // Legs.
    for (const s of sides) {
      const o = s < 0 ? 9 : 6
      const thigh = j['thigh' + s], shin = j['shin' + s], foot = j['foot' + s]
      vWrist.set(limbPose[o], limbPose[o + 1], limbPose[o + 2])
      vStart.copy(thigh.position).applyMatrix4(j.hips.matrix)
      const forwardKnee = seated && live ? 0.85 : (s < 0 ? kneel : 0)
      vPole.set(s * 0.15, lerp(0.25 * forwardKnee, -1, knees), lerp(-1, -0.35, knees))
      limb(thigh, shin, j.hips.quaternion, vStart, vWrist, vPole, THIGH, SHIN, -1, qLimb)
      qWant.setFromEuler(euler.set(limbPose[s < 0 ? 13 : 12], -s * 0.1 + (s > 0 ? -0.22 * still * (!seated && gun && held !== 'pistol' ? 1 : 0) : 0), 0))
      orient(foot, qLimb, qWant)
    }

    // The contact shadow follows the body down when it falls.
    const fallen = deathT >= 0 ? ease(clamp((deathT - 0.6) / 0.6, 0, 1)) : 0
    shadow.visible = !seated && ((grounded ?? root.position.y < 0.05) || deathT >= 0)
    shadow.position.z = -0.38 * fallen
    shadow.scale.set(1 - 0.15 * fallen, 1 + 0.75 * fallen, 1)
  }
  update(0, {})

  function fire(type = held) {
    if (isCursed && !HOLDS[type]) {
      recoilT = 0
      return
    }
    if (isEquipment(type)) {
      clipFrom.splice(0, 14, ...clipPose)
      action = type
      actionT = 0
      return
    }
    action = null
    recoilFrom = recoilNow()
    recoilT = 0
    kickScale = HOLDS[type]?.kick ?? 1
    flash.scale.setScalar(0.46 + Math.random() * 0.16)
    flash.rotation.z = Math.random() * PI
  }
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    releaseRig(root)
    if (!--assets.refs) {
      freeTemplate(assets.root)
      shared.delete(team)
    }
  }
  return { root, update, fire, dispose }
}
