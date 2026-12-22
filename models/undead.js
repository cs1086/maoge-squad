import * as T from 'three'
import { parts, sides, PI } from './parts.js'
import { characterMaterial, glowMaterial, rigidSkin, cloneRig, releaseRig, freeTemplate } from './look.js'
import { limb, orient, ease, easeIn, easeOut } from './rig.js'

// The undead of 屍王古墓: infected raiders, burial ghouls and the zombie king
// in Qing court robes. Like the soldiers, each kind is one rigidly skinned mesh
// on an IK rig, with a hinged jaw, glowing eyes and a pivot at the feet for
// the king's plank-stiff falls and his rise from the coffin.

const { damp, lerp, clamp } = T.MathUtils
const ANKLE = 0.073

const BUILD = {
  zombie: { hips: 0.935, neck: 0.205, shoulder: 0.15, upper: 0.29, fore: 0.27, thigh: 0.42, shin: 0.405, hipW: 0.095, scale: 1 },
  ghoul: { hips: 0.925, neck: 0.215, shoulder: 0.14, upper: 0.31, fore: 0.31, thigh: 0.42, shin: 0.405, hipW: 0.085, scale: 1 },
  king: { hips: 0.955, neck: 0.215, shoulder: 0.165, upper: 0.29, fore: 0.27, thigh: 0.42, shin: 0.405, hipW: 0.09, scale: 1.08 },
}

// Pose channels: hips position and rotation, spine, chest, neck and head
// rotations, jaw, feet pivot (tilt, lift, slide), hands in the chest frame,
// feet in the body frame, foot pitch, claw curl, knees turned down, elbows out.
const F = {}
;['hx', 'hy', 'hz', 'hrx', 'hry', 'hrz', 'sx', 'sy', 'sz', 'cx', 'cy', 'cz', 'nx', 'ny', 'nz', 'dx', 'dy', 'dz', 'jaw',
  'pr', 'py', 'pz', 'rhx', 'rhy', 'rhz', 'lhx', 'lhy', 'lhz', 'rfx', 'rfy', 'rfz', 'lfx', 'lfy', 'lfz', 'rfp', 'lfp',
  'curl', 'knees', 'elbows'].forEach((name, i) => { F[name] = i })
const CHANNELS = Object.keys(F).length

const curves = { s: ease, in: easeIn, out: easeOut, linear: t => t }
// A clip is a list of [time, { channel: value }, curve]. Channels a key leaves
// out follow the live pose, so clips start from and return to whatever the body
// was doing. Additive clips hold offsets instead.
function clip(keys, additive = false) {
  const used = new Set()
  for (const [, values] of keys) for (const name of Object.keys(values)) used.add(F[name])
  return {
    additive, end: keys.at(-1)[0], channels: [...used],
    keys: keys.map(([time, values, curve = 's']) => ({
      time, curve: curves[curve], values: Object.fromEntries(Object.entries(values).map(([k, v]) => [F[k], v])),
    })),
  }
}
// start: the channel values the clip begins from (the live pose unless given).
function play(c, t, pose, base, start = base) {
  const { keys } = c
  let i = 1
  while (i < keys.length - 1 && t > keys[i].time) i++
  const a = keys[i - 1], b = keys[i]
  const u = b.curve(clamp((t - a.time) / Math.max(b.time - a.time, 1e-6), 0, 1))
  for (const k of c.channels) {
    if (c.additive) {
      const v0 = a.values[k] ?? 0, v1 = b.values[k] ?? 0
      pose[k] = base[k] + v0 + (v1 - v0) * u
    } else {
      const v0 = a.values[k] ?? (i === 1 ? start[k] : base[k]), v1 = b.values[k] ?? base[k]
      pose[k] = v0 + (v1 - v0) * u
    }
  }
}

// Claw strikes: anticipation, strike, recovery.
const ATTACK = {
  zombie: clip([
    [0, {}],
    [0.16, { cx: 0.22, sx: 0.05, dx: 0.3, jaw: -0.45, rhx: 0.3, rhy: 0.38, rhz: 0.02, lhx: -0.3, lhy: 0.34, lhz: -0.02, hz: 0.07, curl: 0.2 }, 'out'],
    [0.28, { cx: -0.3, sx: -0.15, dx: -0.2, jaw: -0.7, rhx: 0.12, rhy: 0.4, rhz: -0.44, lhx: -0.12, lhy: 0.36, lhz: -0.44, hz: -0.14, rfz: -0.26, curl: 0.9 }, 'in'],
    [0.36, { cx: -0.32, sx: -0.16, dx: -0.12, jaw: -0.05, rhx: 0.12, rhy: 0.3, rhz: -0.44, lhx: -0.12, lhy: 0.26, lhz: -0.44, hz: -0.12, rfz: -0.26, curl: 1 }, 'out'],
    [0.62, {}],
  ]),
  ghoul: clip([
    [0, {}],
    [0.12, { cy: -0.45, cx: 0.12, dx: 0.35, jaw: -0.6, rhx: 0.36, rhy: 0.34, rhz: 0.08, curl: 0.1, hz: 0.05 }, 'out'],
    [0.22, { cy: 0.45, cx: -0.32, dx: -0.1, jaw: -0.75, rhx: -0.2, rhy: 0.08, rhz: -0.58, curl: 1, hz: -0.12, rfz: -0.22 }, 'in'],
    [0.3, { cy: 0.5, cx: -0.34, jaw: -0.1, rhx: -0.3, rhy: -0.06, rhz: -0.46, curl: 1, hz: -0.1, rfz: -0.22 }, 'out'],
    [0.52, {}],
  ]),
  king: clip([
    [0, {}],
    [0.24, { rhy: 0.46, rhz: -0.36, lhy: 0.46, lhz: -0.36, hrx: 0.1, dx: 0.2, jaw: -0.5 }, 'out'],
    [0.38, { rhy: -0.02, rhz: -0.68, lhy: -0.02, lhz: -0.68, hrx: -0.22, hz: -0.1, dx: -0.15, jaw: -0.65 }, 'in'],
    [0.48, { rhy: 0.0, rhz: -0.66, lhy: 0.0, lhz: -0.66, hrx: -0.2, hz: -0.1, jaw: -0.1 }, 'out'],
    [0.82, {}],
  ]),
}
// Bullet flinch, added on top of whatever the body is doing.
const HURT = clip([
  [0, {}],
  [0.06, { cx: 0.28, sx: 0.1, dx: 0.35, dz: 0.2, jaw: -0.35, hz: 0.05, rhx: 0.08, rhy: 0.1, lhx: -0.08, lhy: 0.12, curl: -0.3 }, 'out'],
  [0.3, {}],
], true)
const KNOCK = clip([
  [0, {}],
  [0.13, { hz: 0.12, hrx: 0.28, cx: 0.22, dx: 0.4, jaw: -0.55, rhx: 0.36, rhy: 0.32, rhz: -0.1, lhx: -0.36, lhy: 0.34, lhz: -0.1, curl: 0.2 }, 'out'],
  [0.46, { hy: 0.46, hz: 0.46, hrx: 1.1, sx: 0.05, cx: 0.12, dx: 0.2, jaw: -0.4, rhx: 0.42, rhy: 0.22, rhz: 0.05, lhx: -0.42, lhy: 0.26, lhz: 0.05, knees: 0.5, rfz: -0.08, lfz: 0.02 }, 'in'],
  [0.62, { hy: 0.14, hz: 0.83, hrx: 1.52, sx: 0, cx: 0.04, dx: -0.15, jaw: -0.3, rhx: 0.46, rhy: 0.04, rhz: 0.12, lhx: -0.46, lhy: 0.08, lhz: 0.12, knees: 1, rfz: -0.08, lfz: 0.02, rfp: 0.5, lfp: 0.4 }, 'in'],
  [0.74, { hy: 0.19, hz: 0.82, hrx: 1.44, sx: 0, cx: 0.06, dx: -0.05, jaw: -0.4, rhx: 0.47, rhy: 0.1, rhz: 0.1, lhx: -0.47, lhy: 0.14, lhz: 0.1, knees: 1, rfz: -0.08, lfz: 0.02, rfp: 0.5, lfp: 0.4 }, 'out'],
  [0.95, { hy: 0.14, hz: 0.83, hrx: 1.54, sx: 0, cx: 0.04, dx: 0.25, dy: 0.5, jaw: -0.3, rhx: 0.46, rhy: 0.04, rhz: 0.13, lhx: -0.46, lhy: 0.08, lhz: 0.13, knees: 1, rfz: -0.08, lfz: 0.02, rfp: 0.55, lfp: 0.4 }],
])
const GETUP = clip([
  [0, {}],
  [0.38, { hy: 0.22, hz: 0.5, hrx: 0.72, sx: -0.3, cx: -0.25, dx: -0.1, rhx: 0.34, rhy: -0.36, rhz: 0.05, lhx: -0.34, lhy: -0.36, lhz: 0.05, rfx: 0.14, rfy: ANKLE, rfz: 0.18, lfx: -0.14, lfy: ANKLE, lfz: 0.1, knees: 0.25 }, 'out'],
  [0.78, { hy: 0.55, hz: 0.1, hrx: -0.38, sx: -0.3, cx: -0.2, dx: 0.5, rhx: 0.24, rhy: -0.42, rhz: -0.32, lhx: -0.24, lhy: -0.42, lhz: -0.28, rfx: 0.14, rfy: ANKLE, rfz: 0.05, lfx: -0.16, lfy: ANKLE, lfz: -0.12, knees: 0 }],
  [1.25, {}],
])
// The king falls and rises as one stiff plank, pivoting on his heels.
const KING_KNOCK = clip([
  [0, {}],
  [0.16, { pr: -0.12, dx: 0.3, jaw: -0.5 }, 'out'],
  [0.56, { pr: 1.55, py: 0.13, dx: 0.1, jaw: -0.3 }, 'in'],
  [0.66, { pr: 1.47, py: 0.16, jaw: -0.35 }, 'out'],
  [0.78, { pr: 1.55, py: 0.13, jaw: -0.3 }],
])
const KING_UP = clip([
  [0, {}],
  [0.3, { pr: 1.35, py: 0.12, jaw: -0.2 }, 'out'],
  [0.95, { pr: -0.06, py: 0, jaw: -0.1 }, 'in'],
  [1.15, {}],
])

// Shapes parts() lacks, in millimetres.
const dome = (rx, ry, rz, cut) => new T.SphereGeometry(1, 18, 8, 0, PI * 2, 0, PI * cut).scale(rx, ry, rz)
const cone = (top, bottom, h, n = 16, open = false) => new T.CylinderGeometry(top, bottom, h, n, 1, open)

function skeleton(root, d) {
  const bones = [], j = {}
  const bone = (name, parent, x, y, z) => {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    parent.add(b)
    bones.push(b)
    j[name] = b
  }
  bone('pivot', root, 0, 0, 0)
  bone('hips', j.pivot, 0, d.hips, 0)
  bone('spine', j.hips, 0, 0.11, 0)
  bone('chest', j.spine, 0, 0.17, 0.005)
  bone('neck', j.chest, 0, d.neck, 0.012)
  bone('head', j.neck, 0, 0.085, -0.012)
  bone('jaw', j.head, 0, 0.03, -0.025)
  for (const s of sides) {
    bone('clav' + s, j.chest, s * 0.025, d.neck - 0.025, -0.005)
    bone('arm' + s, j['clav' + s], s * d.shoulder, -0.012, 0)
    bone('fore' + s, j['arm' + s], 0, -d.upper, 0)
    bone('hand' + s, j['fore' + s], 0, -d.fore, 0)
    bone('thigh' + s, j.hips, s * d.hipW, -0.065, 0)
    bone('shin' + s, j['thigh' + s], 0, -d.thigh, 0)
    bone('foot' + s, j['shin' + s], 0, -d.shin, 0)
  }
  return { bones, j }
}

// Rows of teeth along the mouth's arc. Rotten ones are darker; some are gone.
function teeth(b, y, z, count, width, height, colors, gap = -1, drop = 1) {
  for (let i = 0; i < count; i++) {
    if (i === gap) continue
    const x = (i - (count - 1) / 2) * width
    const h = height * (0.8 + 0.4 * ((i * 7) % 3) / 2)
    b.box(colors[(i * 5) % colors.length], x, y - drop * h / 2, z + Math.abs(x) * 0.32, width * 0.86, h, 7, 2)
  }
}
// Bony fingers curled into a claw, with dark nails.
function claw(b, s, skin, nail, length, spread = 1) {
  for (let i = 0; i < 4; i++) {
    const z = (-27 + i * 18) * spread
    const knuckle = [-s * 4, -70, z], mid = [-s * 18, -70 - length * 0.55, z - 10], tip = [-s * 34, -70 - length * 0.85, z - 26]
    b.rod(skin, knuckle, mid, 9, 8, 6)
    b.rod(skin, mid, tip, 8, 6, 6)
    b.rod(nail, tip, [-s * 46, -70 - length * 0.95, z - 40], 6, 1.5, 5)
  }
  b.rod(skin, [-s * 12, -26, -34], [-s * 30, -58, -50], 11, 8, 6)
  b.rod(nail, [-s * 30, -58, -50], [-s * 38, -74, -60], 6, 1.5, 5)
}

function zombie(piece, j) {
  const skin = 0x7c876c, pale = 0x97a185, bruise = 0x4f5a3e, shirt = 0x7a6a4a, shirtDark = 0x564a34, pants = 0x4f4636
  const leather = 0x4a3a28, boot = 0x3c3126, blood = 0x4a0907, gore = 0x6e150e, flesh = 0x8c3b2f, bone = 0xd5ccb0
  const tooth = [0xc9bb88, 0xb09a62, 0x6d5532], dark = 0x140b09
  piece(j.hips, b => {
    b.box(pants, 0, -40, 8, 314, 196, 228, 70)
    b.box(pants, 0, -104, 2, 186, 90, 168, 40)
    b.box(leather, 0, 40, 6, 330, 52, 242, 20)
    b.rod(0x55613f, [-150, -12, 44], [-150, 110, 44], 46, 44)
    for (const [x, z, h] of [[-110, -112, 130], [-40, -118, 90], [70, -116, 150], [130, -100, 70], [100, 118, 120], [-60, 120, 100]]) {
      b.box(shirtDark, x, 70 - h / 2, z, 56, h, 10, 3, 0.1 * Math.sign(z), 0, x * 0.0015)
    }
  })
  piece(j.spine, b => {
    b.oval(shirtDark, 0, 64, 6, 312, 246, 222)
    b.oval(flesh, 62, 54, -100, 92, 76, 24)
    b.oval(gore, 66, 50, -108, 56, 44, 14)
    b.box(blood, 40, -10, -108, 30, 90, 10, 3)
  })
  piece(j.chest, b => {
    b.box(shirt, 0, 105, 10, 330, 286, 210, 86)
    b.oval(shirt, 0, 205, 14, 296, 120, 186)
    // Torn open at the collar: grey skin, a bite under the left collarbone.
    b.oval(skin, 0, 176, -92, 116, 136, 34)
    b.oval(0x5e6a4f, 26, 160, -104, 40, 60, 12)
    b.oval(gore, -86, 222, -40, 96, 70, 84)
    b.oval(flesh, -84, 224, -56, 60, 44, 50)
    for (const [x, h] of [[-96, 150], [-66, 90]]) b.rod(blood, [x, 206, -104], [x + 4, 206 - h, -108], 10, 4, 5)
    b.oval(0x3e2a1c, 60, 40, -108, 130, 150, 14, 0, 0, 0.4)
    b.oval(0x4f241a, 74, 20, -112, 70, 90, 10, 0, 0, 0.5)
    // Shirt ripped open over the right flank: grey skin and bare ribs.
    b.oval(skin, 118, 70, -86, 80, 150, 60)
    b.oval(gore, 124, 64, -98, 50, 110, 30)
    for (let i = 0; i < 3; i++) b.rod(bone, [96, 110 - i * 34, -104], [150, 96 - i * 36, -82], 7, 6, 5)
    for (const s of sides) b.rod(leather, [s * 92, 30, -112], [s * 100, 268, 0], 18, 18, 6)
    b.box(0x6b5a3c, 0, 110, 150, 220, 250, 90, 30)
    b.box(leather, 0, 40, 196, 160, 60, 20, 8)
  })
  piece(j.neck, b => {
    b.rod(skin, [0, -20, 0], [0, 100, -8], 50, 46)
    b.rod(0x7a2a1e, [0, -10, 0], [0, 30, -4], 60, 58)
  })
  piece(j.head, b => {
    b.oval(skin, 0, 82, -2, 158, 210, 186)
    b.oval(0x2a2520, 6, 128, 26, 162, 112, 162)
    b.oval(0x66704f, 0, 108, -80, 128, 24, 36)
    for (const s of sides) {
      b.oval(dark, s * 33, 92, -80, 44, 32, 22)
      b.oval(pale, s * 50, 74, -68, 40, 26, 34)
      b.oval(bruise, s * 44, 56, -72, 40, 34, 18)
      b.oval(skin, s * 82, 78, 0, 22, 44, 28)
    }
    b.oval(pale, 0, 80, -94, 20, 30, 20)
    b.oval(dark, -5, 66, -95, 18, 12, 10)
    // Torn left cheek shows the molars.
    b.oval(flesh, -46, 50, -78, 44, 38, 26)
    for (let i = 0; i < 3; i++) b.box(bone, -50 + i * 2, 52 - i * 3, -88 + i * 8, 10, 12, 8, 2)
    b.box(0x4a1a14, 0, 46, -88, 74, 10, 14, 3)
    teeth(b, 42, -94, 7, 10, 14, tooth, 4)
    // Dead caving lamp, knocked askew.
    b.add(dome(118, 106, 124, 0.5), 0xa99f84, 10, 112, 8, 0.3, 0, -0.16)
    b.add(cone(122, 144, 12, 20, true), 0xa99f84, 10, 108, 8, 0.3, 0, -0.16)
    b.rod(0x1a1a1a, [24, 160, -104], [28, 168, -128], 20, 19)
    b.rod(0x2b2f30, [28, 168, -127], [29, 169, -132], 16, 16)
  })
  piece(j.jaw, b => {
    b.oval(pale, 0, -24, -22, 118, 58, 98)
    b.oval(0x1e0604, 0, 2, -46, 80, 26, 50)
    teeth(b, 8, -62, 6, 9, 11, tooth, 2, -1)
    b.oval(flesh, 0, -4, -66, 66, 14, 16)
    b.rod(blood, [8, -10, -70], [12, -58, -62], 9, 4, 5)
    b.rod(blood, [-18, -12, -66], [-20, -40, -60], 7, 3, 5)
  })
  piece(j.head, b => { for (const s of sides) b.oval(0xffc35a, s * 33, 91, -92, 13, 9, 5) }, 1)
  for (const s of sides) {
    piece(j['clav' + s], b => b.oval(shirt, s * 76, 8, 8, 164, 80, 146))
    piece(j['arm' + s], b => {
      b.oval(shirt, 0, -25, 4, 118, 146, 124)
      b.rod(shirt, [0, -30, 0], [0, s > 0 ? -200 : -272, 0], 50, 44, 10)
      if (s > 0) {
        b.rod(skin, [0, -190, 0], [0, -280, 0], 40, 36, 10)
        for (const z of [-30, 10, 34]) b.box(shirtDark, 0, -214, z, 84, 40, 12, 3, 0.3)
      }
      b.oval(s > 0 ? skin : shirt, 0, -282, 6, 82, 78, 86)
    })
    piece(j['fore' + s], b => {
      const sleeve = s > 0 ? skin : shirt
      b.rod(sleeve, [0, 0, 0], [0, -230, 0], s > 0 ? 38 : 44, s > 0 ? 30 : 38, 10)
      if (s > 0) {
        b.oval(gore, 12, -110, -30, 56, 80, 30)
        b.rod(bone, [18, -80, -32], [22, -150, -36], 8, 7, 6)
      } else for (const z of [-26, 20]) b.box(shirtDark, 0, -214, z, 76, 30, 12, 3, -0.3)
      b.oval(skin, 0, -240, 0, 66, 40, 62)
    })
    piece(j['hand' + s], b => {
      b.box(skin, 0, -40, 0, 34, 70, 70, 12)
      claw(b, s, skin, 0x2e241a, 92)
    })
    piece(j['thigh' + s], b => {
      b.oval(pants, s * 8, -40, 4, 184, 186, 196)
      b.rod(pants, [0, -40, 0], [0, -400, -6], 90, 62, 10)
      b.oval(pants, 0, -414, -8, 118, 108, 124)
      if (s < 0) {
        b.oval(skin, 0, -380, -44, 90, 110, 60)
        b.oval(gore, -8, -390, -64, 50, 54, 24)
      }
      b.box(blood, s * 40, -250, -60, 30, 130, 12, 3)
    })
    piece(j['shin' + s], b => {
      b.oval(pants, 0, -120, 10, 118, 196, 122)
      b.rod(pants, [0, -20, 0], [0, -290, 4], 62, 50, 10)
      b.rod(boot, [0, -262, 4], [0, -392, 6], 54, 52, 10)
    })
    piece(j['foot' + s], b => {
      b.box(boot, 0, -26, -32, 98, 66, 196, 28)
      b.oval(boot, 0, -40, -118, 98, 64, 84)
      b.box(boot, 0, -38, 54, 92, 60, 72, 20)
      b.box(0x1a1814, 0, -64, -36, 106, 18, 262, 6)
    })
  }
}

function ghoul(piece, j) {
  const skin = 0x5d4b3b, dark = 0x3a2d22, bone = 0xc7ba98, shroud = 0xa39a7e, rag = 0x7b725e, hair = 0x8c867a
  const nail = 0x16110c, socket = 0x0b0705, tooth = [0xd8cfa6, 0xbcae82, 0x8a7652]
  piece(j.hips, b => {
    b.box(rag, 0, -36, 6, 262, 176, 196, 56)
    b.box(skin, 0, -110, 2, 150, 70, 140, 30)
    for (let i = 0; i < 7; i++) {
      const x = -120 + i * 40, h = 180 + ((i * 53) % 4) * 60
      for (const z of [-100, 100]) b.box(i % 2 ? shroud : rag, x, -40 - h / 2, z + (i % 3) * 6, 34, h, 8, 2, 0.12 * Math.sign(z), 0, (i - 3) * 0.04)
    }
  })
  piece(j.spine, b => {
    b.oval(skin, 0, 70, 12, 224, 236, 168)
    b.oval(dark, 0, 64, -60, 150, 120, 40)
    for (let i = 0; i < 4; i++) b.oval(bone, 0, 30 + i * 40, 92, 34, 26, 26)
  })
  piece(j.chest, b => {
    b.box(skin, 0, 108, 12, 272, 262, 176, 80)
    // Ribs, sternum and a hunched back.
    for (let i = 0; i < 6; i++) {
      for (const s of sides) b.rod(bone, [s * 22, 190 - i * 30, -86], [s * (100 - i * 4), 166 - i * 34, -54], 8, 7, 5)
    }
    b.box(bone, 0, 140, -88, 22, 120, 12, 4)
    for (const s of sides) b.rod(bone, [s * 20, 236, -60], [s * 120, 250, -24], 11, 9, 6)
    b.oval(skin, 0, 196, 76, 236, 170, 150)
    for (let i = 0; i < 4; i++) b.oval(bone, 0, 120 + i * 40, 98, 30, 22, 24)
    b.oval(shroud, 96, 204, 10, 160, 66, 214, 0, 0, 0.45)
    b.box(rag, 134, 96, 24, 26, 200, 150, 8, 0, 0, 0.12)
  })
  piece(j.neck, b => {
    b.rod(skin, [0, -20, 0], [0, 100, -10], 38, 34)
    for (const s of sides) b.rod(dark, [s * 22, -10, -20], [s * 14, 90, -30], 9, 7, 5)
  })
  piece(j.head, b => {
    b.oval(skin, 0, 82, -2, 156, 196, 180)
    b.oval(bone, 0, 108, -78, 122, 24, 34)
    for (const s of sides) {
      b.oval(socket, s * 32, 90, -76, 50, 40, 24)
      b.oval(bone, s * 50, 68, -70, 40, 28, 36)
      b.oval(dark, s * 44, 48, -72, 40, 44, 22)
    }
    b.oval(socket, 0, 64, -90, 28, 30, 14)
    b.box(0x3a1410, 0, 48, -86, 80, 12, 14, 3)
    teeth(b, 44, -90, 8, 10, 24, tooth, 6)
    // Lank white hair down to the shoulders.
    b.oval(hair, 0, 132, 20, 160, 100, 160)
    for (let i = 0; i < 26; i++) {
      const a = -PI * 0.64 + (i / 25) * PI * 1.28
      const x = Math.sin(a) * 76, z = Math.cos(a) * 80 + 10
      const mid = [x * 1.32, 40, z * 1.22 + 8], end = [x * 1.45 + ((i * 13) % 7 - 3) * 6, -110 - ((i * 37) % 5) * 34, z * 1.3 + 34]
      const tone = i % 3 ? hair : 0x6a6458
      b.rod(tone, [x, 152, z], mid, 8, 6, 4)
      b.rod(tone, mid, end, 6, 2, 4)
    }
  })
  piece(j.jaw, b => {
    b.oval(skin, 0, -24, -20, 112, 54, 96)
    b.oval(0x140404, 0, 0, -44, 78, 24, 48)
    b.box(0x3a1410, 0, 2, -62, 72, 10, 12, 3)
    teeth(b, 6, -64, 7, 10, 22, tooth, 1, -1)
  })
  piece(j.head, b => { for (const s of sides) b.oval(0x7dffb0, s * 32, 89, -88, 15, 11, 6) }, 1)
  for (const s of sides) {
    piece(j['clav' + s], b => b.oval(skin, s * 70, 4, 6, 150, 60, 110))
    piece(j['arm' + s], b => {
      b.oval(skin, 0, -20, 4, 92, 110, 96)
      b.rod(skin, [0, -20, 0], [0, -300, 0], 40, 32, 10)
      b.oval(0x9d927a, 0, -298, 14, 50, 46, 48)
      if (s < 0) b.box(shroud, 0, -120, 0, 92, 160, 92, 10, 0.1)
    })
    piece(j['fore' + s], b => {
      b.rod(skin, [0, 0, 0], [0, -290, 0], 33, 24, 10)
      b.rod(dark, [14, -40, -18], [10, -260, -16], 9, 6, 5)
      b.oval(bone, 0, -292, 0, 48, 34, 44)
    })
    piece(j['hand' + s], b => {
      b.box(skin, 0, -38, 0, 30, 66, 62, 10)
      claw(b, s, skin, nail, 122, 0.95)
    })
    piece(j['thigh' + s], b => {
      b.oval(skin, s * 6, -30, 4, 140, 150, 150)
      b.rod(skin, [0, -30, 0], [0, -404, -4], 52, 38, 10)
      b.oval(0x9d927a, 0, -414, -20, 64, 60, 56)
      b.box(rag, s * 40, -180, 0, 60, 220, 110, 10, 0, 0, s * 0.1)
    })
    piece(j['shin' + s], b => {
      b.rod(skin, [0, -10, 0], [0, -392, 4], 40, 28, 10)
      b.rod(bone, [0, -30, -34], [0, -300, -26], 10, 8, 5)
    })
    piece(j['foot' + s], b => {
      b.box(skin, 0, -40, -40, 78, 50, 170, 18)
      b.oval(bone, 0, -30, 40, 56, 52, 60)
      for (let i = 0; i < 4; i++) {
        const x = -27 + i * 18
        b.rod(skin, [x, -54, -120], [x * 1.1, -64, -160], 9, 7, 5)
        b.rod(nail, [x * 1.1, -64, -160], [x * 1.15, -70, -184], 6, 1.5, 4)
      }
    })
  }
}

function king(piece, j) {
  const robe = 0x18213a, robeLight = 0x253260, trim = 0xb08a2c, gold = 0xd9b45a, red = 0x8d1b17, skin = 0x8c9b89
  const pale = 0xa3b19e, dark = 0x101010, nail = 0x0c0b0a, sole = 0xe6e0d0, socket = 0x0d0706
  const tooth = [0xe9e2c8, 0xcfc39c]
  piece(j.hips, b => {
    // The court robe falls to the ankles, flared, with sea-wave bands at the hem.
    const oval = g => g.scale(1, 1, 0.86)
    b.add(oval(cone(170, 226, 360, 20)), robe, 0, -140, 4)
    b.add(oval(cone(226, 272, 560, 20)), robe, 0, -600, 4)
    b.add(oval(cone(274, 277, 34, 20, true)), trim, 0, -864, 4)
    const flare = y => 276 - (y + 880) / 560 * 46
    for (const [y, c] of [[-800, 0x2d4f8a], [-772, 0xe8dcc0], [-744, red], [-716, 0x2d4f8a]]) b.add(oval(cone(flare(y + 9), flare(y - 9), 18, 20, true)), c, 0, y, 4)
    for (const z of [-1, 1]) b.box(robeLight, 0, -600, z * 212, 56, 540, 12, 0, -z * 0.085)
    b.box(dark, 0, 40, 4, 372, 56, 262, 20)
    b.box(0x2f7a5a, 0, 40, -134, 64, 44, 12, 4)
    for (const s of sides) {
      b.rod(gold, [s * 150, 30, -90], [s * 168, -300, -120], 5, 5, 5)
      b.oval(0x8d1b17, s * 168, -310, -122, 30, 44, 30)
    }
  })
  piece(j.spine, b => b.box(robe, 0, 40, 6, 356, 230, 236, 60))
  piece(j.chest, b => {
    b.box(robe, 0, 70, 10, 384, 400, 244, 64)
    for (const s of sides) b.oval(robe, s * 150, 196, 8, 150, 120, 200)
    // Cape collar, rank badge with a crane, and the court beads.
    b.oval(robeLight, 0, 236, 12, 430, 90, 300)
    b.add(new T.TorusGeometry(150, 9, 5, 24).rotateX(PI / 2).scale(1.4, 1, 1), trim, 0, 238, 12)
    b.box(trim, 0, 112, -126, 206, 206, 10, 3)
    b.box(0x1d2a4a, 0, 112, -132, 176, 176, 6)
    b.oval(0xe8e4d8, 10, 104, -136, 70, 40, 6)
    b.rod(0xe8e4d8, [-20, 112, -136], [-44, 156, -136], 7, 5, 5)
    b.oval(red, -46, 160, -137, 14, 12, 4)
    for (const [x, y, c] of [[-50, 60, 0x2d4f8a], [50, 70, 0x2f7a5a], [56, 160, red], [-60, 40, gold]]) b.oval(c, x, y, -136, 30, 18, 4)
    for (let i = 0; i < 26; i++) {
      const a = -PI * 0.44 + (i / 25) * PI * 0.88
      b.oval(i % 7 === 0 ? gold : 0x5c1a12, Math.sin(a) * 150, 236 - Math.cos(a) * 250, -136 + Math.cos(a) * 18, 30, 30, 30)
    }
    b.oval(gold, 0, -24, -126, 40, 52, 24)
    b.oval(0x1d5e52, 0, -62, -126, 26, 34, 16)
  })
  piece(j.neck, b => b.rod(skin, [0, -20, 0], [0, 100, -8], 52, 48))
  piece(j.head, b => {
    b.oval(skin, 0, 82, -2, 166, 208, 190)
    b.box(pale, 0, 108, -84, 128, 22, 30, 8)
    for (const s of sides) {
      b.oval(socket, s * 38, 92, -80, 46, 30, 20)
      b.oval(pale, s * 52, 70, -72, 48, 34, 40)
      b.oval(0x5d6b5a, s * 46, 52, -78, 40, 32, 18)
      b.oval(skin, s * 86, 78, 0, 24, 46, 30)
    }
    b.oval(pale, 0, 78, -98, 24, 36, 24)
    b.box(0x2a0c08, 0, 44, -90, 70, 10, 12, 3)
    teeth(b, 42, -94, 6, 10, 10, tooth)
    for (const s of sides) b.rod(0xf2ecd8, [s * 16, 44, -96], [s * 16, 8, -98], 7, 1.5, 5)
    // Queue braid down the back.
    b.rod(dark, [0, 70, 96], [0, -220, 140], 18, 12, 6)
    // Summer court hat: black brim cone, red silk fringe, finial and plume.
    b.add(cone(46, 172, 118, 22), dark, 0, 206, 0)
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * PI * 2
      b.rod(0xa8161c, [Math.sin(a) * 40, 264, Math.cos(a) * 40], [Math.sin(a) * 168, 152, Math.cos(a) * 168], 12, 7, 4)
    }
    b.oval(0xc21c1a, 0, 284, 0, 56, 56, 56)
    b.oval(gold, 0, 318, 0, 30, 34, 30)
    b.rod(gold, [0, 300, 0], [0, 340, 0], 6, 4, 5)
    b.rod(0x1f5e5a, [0, 250, 60], [0, 160, 280], 16, 8, 6)
    b.oval(0x2f7a8a, 0, 150, 300, 44, 26, 64)
  })
  piece(j.jaw, b => {
    b.oval(pale, 0, -24, -22, 126, 58, 100)
    b.oval(0x1a0604, 0, 2, -46, 80, 24, 50)
    teeth(b, 6, -62, 6, 10, 9, tooth, -1, -1)
  })
  piece(j.head, b => { for (const s of sides) b.oval(0xff3a1c, s * 39, 91, -88, 17, 10, 6) }, 1)
  for (const s of sides) {
    piece(j['clav' + s], b => b.oval(robe, s * 80, 6, 8, 170, 88, 170))
    piece(j['arm' + s], b => {
      b.oval(robe, 0, -24, 4, 136, 160, 150)
      b.rod(robe, [0, -20, 0], [0, -292, 0], 66, 70, 12)
      b.oval(robe, 0, -292, 4, 130, 110, 136)
    })
    piece(j['fore' + s], b => {
      b.rod(robe, [0, 0, 0], [0, -186, 0], 68, 76, 12)
      b.oval(0x41609c, 0, -192, -6, 160, 10, 160)
      // Horse-hoof cuff flaring over the hand, gold at the edge.
      b.add(cone(77, 94, 56, 14, true), robeLight, 0, -214, -6)
      b.add(cone(94, 97, 10, 14, true), trim, 0, -246, -6)
      b.oval(skin, 0, -236, 0, 58, 40, 56)
    })
    piece(j['hand' + s], b => {
      b.box(skin, 0, -40, 0, 34, 74, 72, 12)
      for (let i = 0; i < 4; i++) {
        const z = -27 + i * 18
        b.rod(skin, [-s * 2, -74, z], [-s * 4, -120, z], 9, 8, 6)
        b.rod(nail, [-s * 4, -120, z], [-s * 10, -236 + i * 8, z - 8], 6, 1.2, 5)
      }
      b.rod(skin, [-s * 12, -26, -34], [-s * 24, -70, -48], 11, 8, 6)
      b.rod(nail, [-s * 24, -70, -48], [-s * 34, -160, -60], 6, 1.2, 5)
    })
    piece(j['thigh' + s], b => b.rod(robe, [0, -20, 0], [0, -400, 0], 80, 70, 10))
    piece(j['shin' + s], b => b.rod(dark, [0, -20, 0], [0, -392, 4], 64, 54, 10))
    piece(j['foot' + s], b => {
      b.box(dark, 0, -20, -34, 100, 74, 210, 24)
      b.box(dark, 0, 20, 0, 86, 60, 96, 16)
      b.box(sole, 0, -62, -34, 112, 30, 226, 6)
    })
  }
}

function talisman() {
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
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function contactShadow(root) {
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
  const d = BUILD[kind]
  const { bones, j } = skeleton(root, d)
  const skin = rigidSkin(root, bones)
  const piece = (bone, draw, layer = 0) => {
    const b = parts()
    draw(b)
    skin.add(bone, b.geometry(), layer)
  }
  if (kind === 'king') king(piece, j)
  else if (kind === 'ghoul') ghoul(piece, j)
  else zombie(piece, j)
  const body = skin.build([characterMaterial(), glowMaterial(kind === 'king' ? 5 : 4)])
  // Torches cast real shadows in the tomb; the undead should block them.
  body.castShadow = body.receiveShadow = true
  if (kind === 'king') {
    const charm = new T.Mesh(new T.PlaneGeometry(0.086, 0.25).translate(0, -0.125, 0),
      characterMaterial({ map: talisman(), vertexColors: false, side: T.DoubleSide }))
    charm.name = 'charm'
    charm.position.set(0, 0.212, -0.118)
    charm.rotation.x = 0.06
    j.head.add(charm)
  }
  root.scale.setScalar(d.scale)
  contactShadow(root)
  return root
}

// Scratch shared by every instance; updates never interleave.
const V = () => new T.Vector3(), Q = () => new T.Quaternion(), M = () => new T.Matrix4()
const mHips = M(), mSpine = M(), mChest = M(), mInv = M(), mClav = M()
const qHips = Q(), qChest = Q(), qClav = Q(), qLimb = Q(), qWant = Q()
const vStart = V(), vTarget = V(), vPole = V(), vLocal = V()
const euler = new T.Euler(0, 0, 0, 'YXZ'), handEuler = new T.Euler()
const SHOULDER_Y = 0.18

const shared = new Map()
export function createUndead(kind) {
  if (!BUILD[kind]) kind = 'zombie'
  let assets = shared.get(kind)
  if (!assets) {
    assets = { root: template(kind), refs: 0 }
    shared.set(kind, assets)
  }
  assets.refs++
  const root = cloneRig(assets.root)
  const d = BUILD[kind]
  const get = name => root.getObjectByName(name)
  const j = {}
  for (const name of ['pivot', 'hips', 'spine', 'chest', 'neck', 'head', 'jaw']) j[name] = get(name)
  for (const s of sides) for (const name of ['clav', 'arm', 'fore', 'hand', 'thigh', 'shin', 'foot']) j[name + s] = get(name + s)
  const shadow = get('contact'), charm = get('charm')
  const isKing = kind === 'king', isGhoul = kind === 'ghoul'
  const seed = Math.random() * 100
  let clock = seed, phase = Math.random(), gait = 0, speed = 0, feed = 0, blind = 0, frames = 0
  let attackT = 9, hurtT = 9, downT = -1, upT = 9, wasDown = false, twitch = 0, disposed = false, tracked = false
  const last = new T.Vector3(), vel = new T.Vector2(), heading = new T.Vector2(0, -1)
  const pose = new Float32Array(CHANNELS), base = new Float32Array(CHANNELS), snap = new Float32Array(CHANNELS)
  const attack = ATTACK[kind], knock = isKing ? KING_KNOCK : KNOCK, getUp = isKing ? KING_UP : GETUP

  // The undead's own gait: the zombie drags its right leg, the ghoul lopes.
  function feet(stride, lift, stance, limp) {
    for (const s of sides) {
      const o = s > 0 ? F.rfx : F.lfx
      const bad = s > 0 ? limp : 0
      const u = (phase + (s < 0 ? 0 : 0.5) + stance / 2) % 1
      let along, up = 0, pitch = 0
      if (u < stance) {
        const a = u / stance
        along = stride * (1 - 2 * a)
        pitch = -Math.max(0, a - 0.75) * 2 * gait * (1 - bad)
      } else {
        const w = (u - stance) / (1 - stance)
        const k = bad ? ease(clamp(w * 1.4 - 0.2, 0, 1)) : ease(w)
        along = -stride + 2 * stride * k
        up = lift * (1 - 0.7 * bad) * Math.sin(PI * w)
        pitch = lerp(-0.4, 0.25, w) * Math.sin(PI * w) * gait * (1 - bad) - 0.35 * bad * gait
      }
      pose[o] = s * (0.12 - 0.015 * gait) + along * heading.x * 0.65 + bad * 0.03
      pose[o + 1] = ANKLE + up
      pose[o + 2] = along * heading.y
      pose[s > 0 ? F.rfp : F.lfp] = pitch
    }
  }

  function live(pitch, feeding) {
    pose.fill(0)
    const run = clamp((speed - 1.5) / 3, 0, 1)
    const jerk = Math.sin(clock * 23) * Math.sin(clock * 3.1) * (0.1 + twitch)
    const sway = Math.sin(clock * 0.7 + seed)
    const look = clamp(pitch, -0.6, 0.6)
    pose[F.curl] = 0.5
    if (isKing) {
      // Hop: crouch, spring, a stiff flight with the feet together, land.
      const air = phase > 0.15 && phase < 0.85 ? Math.sin(PI * (phase - 0.15) / 0.7) : 0
      const crouch = phase < 0.15 ? 1 - phase / 0.15 : phase > 0.85 ? (phase - 0.85) / 0.15 : 0
      const height = 0.26 * air * gait, dip = -0.09 * ease(crouch) * gait
      pose[F.hy] = d.hips + height + dip
      pose[F.hx] = 0.01 * sway * (1 - gait)
      pose[F.hrx] = -0.07 * air * gait + 0.04 * crouch * gait
      for (const s of sides) {
        const o = s > 0 ? F.rfx : F.lfx
        pose[o] = s * 0.075
        pose[o + 1] = ANKLE + Math.max(0, height - 0.03)
        pose[o + 2] = -0.04 * air * gait
      }
      pose[F.rfp] = pose[F.lfp] = -0.25 * air * gait
      pose[F.cz] = jerk * 0.1
      pose[F.dx] = look * 0.4 + jerk * 0.2
      pose[F.dz] = jerk * 0.25
      pose[F.jaw] = -0.04 - 0.05 * Math.max(0, jerk)
      const bob = 0.03 * Math.sin(PI * 2 * phase) * gait + 0.012 * Math.sin(clock * 1.3 + seed)
      for (const s of sides) {
        pose[s > 0 ? F.rhx : F.lhx] = s * 0.165
        pose[s > 0 ? F.rhy : F.lhy] = 0.175 + bob
        pose[s > 0 ? F.rhz : F.lhz] = -0.6
      }
      pose[F.curl] = 0
      return
    }
    const stance = lerp(0.6, isGhoul ? 0.32 : 0.38, run)
    const cadence = (isGhoul ? 0.9 : 0.75) + (isGhoul ? 0.13 : 0.12) * speed
    const stride = Math.min(isGhoul ? 0.42 : 0.34, speed * stance / (2 * cadence)) * gait
    feet(stride, (0.05 + 0.13 * run) * gait, stance, isGhoul ? 0 : 1)
    const cyc = PI * 2 * phase
    const bob = gait * (isGhoul ? -0.04 : -0.03) * run * Math.cos(2 * cyc)
    const lean = isGhoul ? -0.85 - 0.25 * run * gait : -0.5 - 0.2 * run * gait
    pose[F.hy] = d.hips - (isGhoul ? 0.1 : 0.04) - 0.03 * gait + bob
    pose[F.hx] = -(isGhoul ? 0.03 : 0.05) * gait * Math.cos(cyc) + 0.02 * sway * (1 - gait)
    pose[F.hz] = isGhoul ? 0.05 : 0.02
    pose[F.hrx] = lean * 0.35
    pose[F.hry] = clamp((pose[F.lfz] - pose[F.rfz]) * 0.3, -0.2, 0.2)
    pose[F.hrz] = (isGhoul ? 0.05 : 0.1) * gait * Math.sin(cyc) + (isGhoul ? 0 : 0.05)
    pose[F.sx] = lean * 0.3
    pose[F.sz] = -0.5 * pose[F.hrz]
    pose[F.cx] = lean * 0.35 + 0.02 * Math.sin(clock * 1.4 + seed)
    pose[F.cy] = 0.12 * Math.sin(cyc) * gait + jerk * 0.2
    pose[F.cz] = -0.5 * pose[F.hrz] + jerk * 0.15
    // The head lolls and lags; the neck juts forward to look ahead.
    const bodyPitch = pose[F.hrx] + pose[F.sx] + pose[F.cx]
    const rest = look * 0.7 - bodyPitch * (isGhoul ? 0.85 : 0.6)
    pose[F.nx] = rest * 0.45
    pose[F.dx] = rest * 0.55 + 0.08 * Math.sin(2 * cyc - 1) * gait + jerk * 0.4
    pose[F.dy] = jerk * 0.5
    pose[F.dz] = (isGhoul ? -0.12 : 0.26) + 0.08 * Math.sin(clock * 0.8 + seed) + jerk * 0.4
    pose[F.jaw] = (isGhoul ? -0.3 : -0.2) + 0.07 * Math.sin(clock * 2.3 + seed) - 0.15 * twitch
    if (isGhoul) {
      // Long arms hang low and swing like a pendulum.
      const swing = 0.3 * Math.sin(cyc) * gait
      pose[F.rhx] = 0.2; pose[F.rhy] = -0.45 - 0.05 * gait; pose[F.rhz] = -0.24 + swing
      pose[F.lhx] = -0.2; pose[F.lhy] = -0.45 - 0.05 * gait; pose[F.lhz] = -0.24 - swing
      pose[F.curl] = 0.35
    } else {
      // One arm reaches for the living, the other dangles.
      pose[F.rhx] = 0.15; pose[F.rhy] = 0.1 + 0.05 * Math.sin(2 * cyc) * gait + 0.02 * sway; pose[F.rhz] = -0.5
      pose[F.lhx] = -0.21; pose[F.lhy] = -0.3; pose[F.lhz] = -0.12 + 0.14 * Math.sin(cyc) * gait
      pose[F.curl] = 0.6
    }
    // Feeding: down on one knee over the body, tearing at it.
    if (feed > 0.001) {
      const w = feed, chew = Math.sin(clock * 9 + seed), tear = Math.max(0, Math.sin(clock * 2.6 + seed))
      const set = (k, v) => { pose[k] = lerp(pose[k], v, w) }
      set(F.hy, 0.5); set(F.hz, 0.08); set(F.hrx, -0.35); set(F.sx, -0.35); set(F.cx, -0.42)
      set(F.nx, 0.15); set(F.dx, 0.4 - 0.35 * tear); set(F.dy, 0.25 * chew * tear); set(F.jaw, -0.3 + 0.25 * chew)
      set(F.rhx, 0.16); set(F.rhy, -0.52); set(F.rhz, -0.36 + 0.06 * tear)
      set(F.lhx, -0.16); set(F.lhy, -0.48); set(F.lhz, -0.32 - 0.05 * tear)
      set(F.rfx, 0.13); set(F.rfy, 0.13); set(F.rfz, 0.34); set(F.rfp, -1.1)
      set(F.lfx, -0.15); set(F.lfy, ANKLE); set(F.lfz, -0.24); set(F.lfp, 0)
      set(F.curl, 0.9)
    }
  }

  function update(dt, { moving = 0, pitch = 0, down = false, rise = 1, flash = 0, feeding = false } = {}) {
    clock += dt
    frames++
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
    const v = measured > 0.25 ? measured : moving * 8
    if (measured > 0.25) {
      const k = 1 - Math.exp(-dt * 8)
      heading.x += (vel.x / measured - heading.x) * k
      heading.y += (vel.y / measured - heading.y) * k
      heading.normalize()
    } else if (v > 0.1) heading.set(0, -1)
    if (isKing) feeding = false
    const lying = down || rise < 1
    gait = damp(gait, lying ? 0 : clamp((v - 0.15) / 1.4, 0, 1), 7, dt)
    speed = damp(speed, lying ? 0 : v, 6, dt)
    feed = damp(feed, feeding && !down && !isKing ? 1 : 0, 4, dt)
    blind = damp(blind, clamp(flash * 1.5, 0, 1), 6, dt)
    if (gait > 0.01 || isKing) phase = (phase + dt * (isKing ? 1.45 * (gait > 0.05 ? 1 : 0) : (isGhoul ? 0.9 : 0.75) + (isGhoul ? 0.13 : 0.12) * speed)) % 1
    twitch = Math.max(0, twitch - dt, blind * 0.6)
    attackT += dt
    hurtT += dt
    if (down !== wasDown) {
      if (down) downT = frames < 3 ? 9 : 0
      else {
        upT = 0
        snap.set(pose)
      }
      wasDown = down
    } else if (down) downT += dt
    else upT += dt

    live(pitch, feeding)
    base.set(pose)
    // Blinded: claw at the eyes and shake the head.
    if (blind > 0.01 && !lying) {
      const shake = Math.sin(clock * 13) * blind
      if (!isKing) {
        pose[F.rhx] = lerp(pose[F.rhx], 0.07, blind); pose[F.rhy] = lerp(pose[F.rhy], 0.34, blind); pose[F.rhz] = lerp(pose[F.rhz], -0.24, blind)
        pose[F.lhx] = lerp(pose[F.lhx], -0.07, blind); pose[F.lhy] = lerp(pose[F.lhy], 0.32, blind); pose[F.lhz] = lerp(pose[F.lhz], -0.24, blind)
      }
      pose[F.dy] += 0.35 * shake
      pose[F.dx] += 0.15 * blind
      pose[F.hx] += 0.02 * Math.sin(clock * 5) * blind
    }
    if (attackT < attack.end && !lying) {
      base.set(pose)
      play(attack, attackT, pose, base)
    }
    if (hurtT < HURT.end && !isKing) {
      base.set(pose)
      play(HURT, hurtT, pose, base)
    }
    if (down) {
      base.set(pose)
      play(knock, Math.min(downT, knock.end), pose, base)
      if (downT > knock.end && !isKing) {
        // Lying: the limbs keep twitching.
        const t = Math.max(0, Math.sin(clock * 7 + seed) * Math.sin(clock * 1.7)) * 0.06
        pose[F.rhy] += t
        pose[F.lhz] += t * 0.6
        pose[F.dy] += Math.sin(clock * 3.3) * 0.08
        pose[F.jaw] += -0.1 * Math.max(0, Math.sin(clock * 5))
      }
    } else if (upT < getUp.end) {
      base.set(pose)
      play(getUp, upT, pose, base, snap)
    }
    if (isKing && rise < 1) {
      // In the coffin: flat on his back, a little below the floor, arms at his sides.
      const r = clamp(rise, 0, 1), arms = 1 - ease(clamp((r - 0.55) / 0.4, 0, 1))
      pose[F.pr] = PI / 2 * (1 - r)
      pose[F.py] = -0.85 * (1 - r)
      for (const s of sides) {
        pose[s > 0 ? F.rhx : F.lhx] = lerp(pose[s > 0 ? F.rhx : F.lhx], s * 0.24, arms)
        pose[s > 0 ? F.rhy : F.lhy] = lerp(pose[s > 0 ? F.rhy : F.lhy], -0.42, arms)
        pose[s > 0 ? F.rhz : F.lhz] = lerp(pose[s > 0 ? F.rhz : F.lhz], 0.02, arms)
      }
    }
    solve()
    if (charm) {
      const strike = attackT < 0.6 ? Math.sin(clamp(attackT / 0.45, 0, 1) * PI) : 0
      charm.rotation.x = 0.06 + 0.12 * Math.sin(PI * 2 * phase) * gait + 0.9 * strike + 0.05 * Math.sin(clock * 2.1 + seed)
    }
    shadow.visible = !(down || rise < 1) || downT < 0.3
  }

  function solve() {
    const p = pose
    j.pivot.position.set(0, p[F.py], p[F.pz])
    j.pivot.rotation.set(p[F.pr], 0, 0)
    j.hips.position.set(p[F.hx], p[F.hy], p[F.hz])
    j.hips.quaternion.setFromEuler(euler.set(p[F.hrx], p[F.hry], p[F.hrz]))
    j.spine.quaternion.setFromEuler(euler.set(p[F.sx], p[F.sy], p[F.sz]))
    j.chest.quaternion.setFromEuler(euler.set(p[F.cx], p[F.cy], p[F.cz]))
    j.neck.quaternion.setFromEuler(euler.set(p[F.nx], p[F.ny], p[F.nz]))
    j.head.quaternion.setFromEuler(euler.set(p[F.dx], p[F.dy], p[F.dz]))
    j.jaw.rotation.set(Math.min(0, p[F.jaw]), 0, 0)
    for (const b of [j.pivot, j.hips, j.spine, j.chest]) b.updateMatrix()
    mHips.multiplyMatrices(j.pivot.matrix, j.hips.matrix)
    qHips.copy(j.pivot.quaternion).multiply(j.hips.quaternion)
    mSpine.multiplyMatrices(mHips, j.spine.matrix)
    mChest.multiplyMatrices(mSpine, j.chest.matrix)
    mInv.copy(mChest).invert()
    qChest.copy(qHips).multiply(j.spine.quaternion).multiply(j.chest.quaternion)
    const curl = clamp(p[F.curl], -0.4, 1)
    for (const s of sides) {
      const clav = j['clav' + s], arm = j['arm' + s], fore = j['fore' + s], hand = j['hand' + s]
      const o = s > 0 ? F.rhx : F.lhx
      vLocal.set(p[o], p[o + 1], p[o + 2])
      const protract = clamp(-vLocal.z * 0.3, -0.12, 0.3)
      const elevate = clamp((vLocal.y - SHOULDER_Y) * 0.4, -0.15, 0.35)
      clav.quaternion.setFromEuler(euler.set(0, s * protract, s * elevate))
      clav.updateMatrix()
      mClav.multiplyMatrices(mChest, clav.matrix)
      qClav.copy(qChest).multiply(clav.quaternion)
      vStart.copy(arm.position).applyMatrix4(mClav)
      vTarget.copy(vLocal).applyMatrix4(mChest)
      const raise = clamp((vLocal.y - SHOULDER_Y) / 0.2, 0, 1)
      if (isKing) vPole.set(s * 0.25, -1, 0.15)
      else vPole.set(s * (0.6 + 0.4 * raise), -1 + 1.1 * raise, 0.3 + 0.2 * raise)
      vPole.applyQuaternion(qChest)
      limb(arm, fore, qClav, vStart, vTarget, vPole, d.upper, d.fore, 1, qLimb)
      // Palms down for reaching hands; the claws curl.
      hand.quaternion.setFromEuler(handEuler.set(0.15 + 0.45 * curl, s * (isKing ? PI / 2 : 0.9 * (1 - 0.5 * curl)), 0))
    }
    // Legs work in the pivot's frame, so the king's feet stay on his heels
    // whether he stands, lies in the coffin or falls like a plank.
    for (const s of sides) {
      const thigh = j['thigh' + s], shin = j['shin' + s], foot = j['foot' + s]
      const o = s > 0 ? F.rfx : F.lfx
      vTarget.set(p[o], p[o + 1], p[o + 2])
      vStart.copy(thigh.position).applyMatrix4(j.hips.matrix)
      const knees = p[F.knees]
      vPole.set(s * 0.15, lerp(0, -1, knees), lerp(-1, -0.3, knees))
      limb(thigh, shin, j.hips.quaternion, vStart, vTarget, vPole, d.thigh, d.shin, -1, qLimb)
      qWant.setFromEuler(euler.set(p[s > 0 ? F.rfp : F.lfp], -s * 0.12, 0))
      orient(foot, qLimb, qWant)
    }
  }
  update(0, {})

  return {
    root, update,
    fire() { attackT = 0 },
    hurt() {
      hurtT = 0
      twitch = Math.max(twitch, 0.5)
    },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      releaseRig(root)
      if (!--assets.refs) {
        freeTemplate(assets.root)
        shared.delete(kind)
      }
    },
  }
}
