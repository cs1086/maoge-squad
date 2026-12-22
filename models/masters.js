import * as T from 'three'
import { parts, group, release, sides, PI } from './parts.js'
import { characterMaterial } from './look.js'

// The three exorcists of 屍王古墓: an old Buddhist monk with a ringed staff,
// a Maoshan Taoist with a peach-wood sword and talismans, and a modern ghost
// hunter in a leather jacket with a pump shotgun and a feng shui compass.
// There is one of each per match, so every master owns its materials: the
// king's corpse poison tints skin and cloth, rots the teeth and lights the
// eyes, and the props fall from their hands.
const { damp, lerp, clamp, smoothstep } = T.MathUtils
const ease = t => t * t * (3 - 2 * t)
const pulse = (t, a, b) => smoothstep(t, a, a + 0.12) * (1 - smoothstep(t, b - 0.12, b))
const wave = (t, f, p = 0) => Math.sin(t * f + p)

// Talisman paper, shared by the masters, the tomb gate and the bike flag.
const papers = new Map()
export function paperTexture(lines = ['敕', '令', '鎮', '煞'], tint = '#e2bd45') {
  const key = lines.join('') + tint
  if (papers.has(key)) return papers.get(key)
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 176
  const x = c.getContext('2d')
  x.fillStyle = tint
  x.fillRect(0, 0, 64, 176)
  const g = x.createLinearGradient(0, 0, 64, 0)
  g.addColorStop(0, 'rgba(120,70,0,.28)')
  g.addColorStop(0.5, 'rgba(255,255,255,0)')
  g.addColorStop(1, 'rgba(120,70,0,.28)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 176)
  x.strokeStyle = '#a3170f'
  x.lineWidth = 3
  x.strokeRect(5, 5, 54, 166)
  x.fillStyle = '#a3170f'
  x.font = '700 24px "Kaiti TC","STKaiti","KaiTi",serif'
  x.textAlign = 'center'
  lines.forEach((ch, i) => x.fillText(ch, 32, 36 + i * 36))
  // A seal stamp at the foot.
  x.strokeRect(22, 150, 20, 18)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  papers.set(key, tex)
  return tex
}

let spark = null
function sparkTexture() {
  if (spark) return spark
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,.45)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  spark = new T.CanvasTexture(c)
  return spark
}

// Skeleton: like the undead rigs, plus clavicles, a neck, a jaw, hands and
// feet so the masters can shrug, choke, speak and grip their tools.
function rig(root) {
  const j = {}
  const add = (name, parent, x, y, z) => (j[name] = group(parent, x, y, z), j[name].name = name, j[name])
  add('pivot', root, 0, 0, 0)
  add('hips', j.pivot, 0, 0.92, 0)
  add('chest', j.hips, 0, 0.1, 0)
  add('neck', j.chest, 0, 0.43, -0.01)
  add('head', j.neck, 0, 0.08, -0.005)
  add('jaw', j.head, 0, 0.06, 0.012)
  for (const s of sides) {
    add('clav' + s, j.chest, s * 0.05, 0.37, 0)
    add('shoulder' + s, j['clav' + s], s * 0.16, 0.01, 0)
    add('elbow' + s, j['shoulder' + s], 0, -0.28, 0)
    add('hand' + s, j['elbow' + s], 0, -0.265, 0)
    add('thigh' + s, j.hips, s * 0.1, -0.04, 0)
    add('shin' + s, j['thigh' + s], 0, -0.43, 0)
    add('foot' + s, j['shin' + s], 0, -0.4, 0)
  }
  return j
}
const JOINTS = ['pivot', 'hips', 'chest', 'neck', 'head', 'jaw',
  ...sides.flatMap(s => ['clav', 'shoulder', 'elbow', 'hand', 'thigh', 'shin', 'foot'].map(n => n + s))]

function materials() {
  // The shared character shading: Lambert plus the map's rim light.
  const lambert = (o = {}) => characterMaterial(o)
  return {
    skin: lambert(),
    cloth: lambert(),
    // Robes and sleeves are open shells.
    drape: lambert({ side: T.DoubleSide }),
    gear: lambert(),
    // Teeth, gums, veins and stains appear as the poison works.
    rot: lambert({ transparent: true, opacity: 0, depthWrite: false }),
    teeth: lambert(),
    glow: new T.MeshBasicMaterial({ vertexColors: true, fog: false }),
    // The undead's eyes and the monk's halo.
    halo: new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }),
    paper: new T.MeshLambertMaterial({ map: paperTexture(['敕', '令', '五', '雷']), side: T.DoubleSide }),
  }
}

// ——— Shared anatomy (millimetres, local to each joint) ———

// Face parts on the head joint. The cranium and upper face stay on the head;
// the lower lip and chin ride on the jaw so the mouth can gape.
function face(j, m, o) {
  const { skin, lip = 0xa8605a, brow, iris = 0x2a1a10, squint = 1 } = o
  let b = parts(true)
  b.rod(skin, [0, -30, 0], [0, 120, -14], 52, 48, 10)
  b.mesh(j.neck, m.skin)
  b = parts(true)
  b.oval(skin, 0, 118, 6, 186, 206, 206)
  b.oval(skin, 0, 70, -44, 160, 118, 142)
  // Cheekbones, brow ridge and temples.
  for (const s of sides) {
    b.oval(skin, s * 50, 84, -76, 52, 40, 44)
    b.oval(skin, s * 34, 128, -84, 54, 22, 34, 0, 0, s * 0.12)
  }
  // Nose: bridge, tip and wings.
  b.box(skin, 0, 102, -100, 26, 54, 30, 10, -0.28)
  b.oval(skin, 0, 76, -112, 32, 28, 28)
  for (const s of sides) b.oval(skin, s * 15, 74, -102, 20, 18, 22)
  b.box(lip, 0, 44, -104, 52, 10, 14, 4)
  // Ears.
  for (const s of sides) {
    b.oval(skin, s * 94, 98, 8, 22, o.lobes ? 84 : 58, 40, 0, 0, s * 0.1)
    if (o.lobes) b.oval(skin, s * 96, 58, 10, 20, 30, 26)
  }
  b.mesh(j.head, m.skin)
  // Mouth cavity, only seen when the jaw drops.
  b = parts()
  b.oval(0x1a0606, 0, 30, -76, 66, 52, 50)
  b.mesh(j.head, m.teeth)
  // Jaw: lower lip and chin (jaw joint is at head (0, 60, 12)).
  b = parts(true)
  b.oval(skin, 0, -38, -62, 132, 78, 120)
  b.oval(skin, 0, -66, -78, 76, 46, 58)
  b.box(lip, 0, -24, -112, 46, 10, 12, 4)
  b.mesh(j.jaw, m.skin)
  // Eyes: sclera, iris and a catchlight.
  b = parts(true)
  for (const s of sides) {
    b.oval(0xf1ece2, s * 36, 110, -96, 34, 17 * squint, 12)
    b.oval(iris, s * 36, 110 - 1, -101, 13, 13 * Math.min(1, squint + 0.2), 6)
    b.box(brow, s * 38, 132, -100, 48, 9, 12, 3, 0, 0, s * (o.browTilt ?? -0.12))
  }
  const eyes = b.mesh(j.head, m.cloth)
  eyes.name = 'eyes'
  b = parts()
  for (const s of sides) b.oval(0xffffff, s * 36 - 3, 113, -104, 4, 4, 2)
  const catchlight = b.mesh(j.head, m.glow)
  catchlight.name = 'catchlight'
  // Dead eyes: sunken black sockets with a green coal in each.
  b = parts()
  for (const s of sides) b.oval(0x060805, s * 36, 109, -97, 46, 32, 14)
  const sockets = b.mesh(j.head, m.teeth)
  sockets.name = 'sockets'
  sockets.visible = false
  b = parts()
  for (const s of sides) b.oval(0xc8ff6a, s * 36, 109, -103, 15, 11, 6)
  const coals = b.mesh(j.head, m.glow)
  coals.name = 'coals'
  coals.visible = false
}

// Rotten teeth: a ragged upper row on the head and a lower row on the jaw.
// Some are missing, some brown and some black.
function teeth(j, m, seed) {
  let n = seed
  const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647)
  const colors = [0xd9cc8e, 0xc7b06a, 0x9c7c3c, 0x6a4a22, 0x2a1d12]
  const pick = () => colors[Math.floor(rand() * rand() * colors.length * 1.6) % colors.length]
  let b = parts()
  b.box(0x5a1414, 0, 52, -96, 78, 16, 34, 6)
  for (let i = 0; i < 10; i++) {
    if (rand() < 0.14) continue
    const a = (i - 4.5) / 4.5, x = a * 36, z = -100 + a * a * 22
    const len = 14 + rand() * 14
    b.box(pick(), x, 44 - len / 2, z, 9, len, 9, 2, (rand() - 0.5) * 0.4, 0, (rand() - 0.5) * 0.5)
  }
  b.mesh(j.head, m.teeth).name = 'upper'
  b = parts()
  b.box(0x5a1414, 0, -24, -98, 72, 16, 30, 6)
  b.oval(0x4a0f10, 0, -24, -80, 40, 16, 40)
  for (let i = 0; i < 10; i++) {
    if (rand() < 0.18) continue
    const a = (i - 4.5) / 4.5, x = a * 32, z = -102 + a * a * 20
    const len = 12 + rand() * 14
    b.box(pick(), x, -16 + len / 2, z, 8, len, 8, 2, (rand() - 0.5) * 0.4, 0, (rand() - 0.5) * 0.5)
  }
  b.mesh(j.jaw, m.teeth).name = 'lower'
  // Torn mouth corners, rot spots and cracks in the skin.
  b = parts()
  for (const s of sides) {
    b.box(0x3a0806, s * 42, 40, -104, 34, 9, 10, 3, 0, 0, s * 0.35)
    b.oval(0x2b3a1a, s * 52, 86, -86, 32, 24, 10)
    b.box(0x1c140e, s * 60, 140, -80, 4, 46, 8, 0, 0, 0, s * 0.5)
    b.box(0x1c140e, s * 30, 66, -104, 3, 30, 6, 0, 0, 0, -s * 0.3)
  }
  b.oval(0x1f2a12, -22, 156, -88, 42, 22, 10)
  b.mesh(j.head, m.rot)
  // Old blood and bile down the chin.
  b = parts()
  for (const [x, len] of [[-18, 70], [6, 110], [24, 55]]) b.box(0x4a0606, x, -40 - len / 2, -112, 9, len, 6, 3)
  b.oval(0x3a0505, 0, -34, -110, 70, 22, 10)
  b.mesh(j.jaw, m.rot)
  for (const name of ['upper', 'lower']) j[name === 'upper' ? 'head' : 'jaw'].getObjectByName(name).visible = false
  const drool = new T.Mesh(new T.CylinderGeometry(0.003, 0.0015, 0.16, 5), new T.MeshBasicMaterial({ color: 0x9fbf52, transparent: true, opacity: 0.7 }))
  drool.geometry.translate(0, -0.08, 0)
  drool.position.set(0.012, -0.03, -0.11)
  drool.name = 'drool'
  drool.visible = false
  j.jaw.add(drool)
}

// Black veins crawling up the neck and temples.
function veins(j, m) {
  const b = parts()
  for (const s of sides) {
    b.rod(0x1a2410, [s * 40, 20, -40], [s * 58, -60, -20], 4, 3, 4)
    b.rod(0x1a2410, [s * 58, -60, -20], [s * 50, -130, 10], 4, 3, 4)
    b.rod(0x1a2410, [s * 70, 140, -60], [s * 84, 100, -40], 3, 2, 4)
  }
  b.mesh(j.head, m.rot)
}

function hand(b, color, o = {}) {
  b.box(color, 0, -50, -4, 74, 84, 34, 12)
  b.rod(color, [o.thumb ?? -34, -24, -18], [(o.thumb ?? -34) * 1.4, -70, -34], 12, 10, 6)
  for (let i = 0; i < 4; i++) b.rod(color, [-24 + i * 16, -90, -4], [-24 + i * 16, -128 + Math.abs(i - 1.5) * 6, -12], 9, 8, 5)
}

// Hand-held objects can be dropped: they move to the scene and fall.
function holder(parent, name) {
  const g = group(parent)
  g.name = name
  return g
}

// ——— The monk ———
function monk(j, m) {
  const skin = 0xcf9a74, robe = 0xb27a2a, robeDark = 0x8a5a1a, red = 0x8a2a1f, gold = 0xd6aa48, white = 0xe9e5dc, wood = 0x4a2e18
  let b = parts(true)
  // Hips: sash and the top of the robe.
  b.box(robe, 0, -10, 0, 300, 190, 230, 60)
  b.box(robeDark, 0, 30, 0, 316, 44, 240, 14)
  b.mesh(j.hips, m.cloth)
  skirt(j, m, robe, robeDark, 330, 0.95)
  b = parts(true)
  // A stout old body in the yellow robe with the red kasaya across it.
  b.box(robe, 0, 200, 0, 350, 360, 250, 70)
  b.oval(robe, 0, 120, -40, 300, 220, 200)
  b.ring(gold, -70, 318, -132, 26, 8)
  b.rod(skin, [0, 360, -6], [0, 440, -12], 62, 58)
  // Prayer beads around the neck.
  for (let i = 0; i < 26; i++) {
    // Around the neck, hanging low over the chest.
    const a = (i / 26) * PI * 2, front = Math.max(0, Math.cos(a))
    b.oval(i === 0 ? red : 0x3a2214, Math.sin(a) * (104 + 30 * front), 410 - front * front * 150, -Math.cos(a) * 112 - front * 20, 30, 30, 30)
  }
  b.oval(red, 0, 262, -136, 34, 44, 24)
  b.mesh(j.chest, m.cloth)
  // The red kasaya: a band over the left shoulder and under the right arm.
  b = parts(true)
  const band = (r, h, y) => new T.CylinderGeometry(r, r, h, 20, 1, true).scale(1, 1, 0.74).translate(0, y, 0)
  b.add(band(204, 300, 0), red, 0, 0, 0)
  for (const y of [-150, 150]) b.add(band(207, 18, y), gold, 0, 0, 0)
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * PI * 2 + 0.3
    b.box(gold, Math.sin(a) * 206, 0, Math.cos(a) * 152, 12, 290, 12, 0, 0, a, 0)
  }
  const kasaya = group(j.chest, 0, 0.215, 0)
  kasaya.rotation.z = -0.82
  b.mesh(kasaya, m.drape)
  face(j, m, { skin, brow: white, lobes: true, squint: 0.65, browTilt: 0.32 })
  b = parts(true)
  // Bald crown with six ordination scars, long white brows and beard.
  for (let i = 0; i < 6; i++) b.oval(0x6a4030, (i % 2 ? 1 : -1) * 22, 200 - Math.floor(i / 2) * 26, -28 + Math.floor(i / 2) * 24, 12, 8, 12)
  for (const s of sides) {
    // Long white eyebrows of great age, drooping past the eyes.
    b.rod(white, [s * 30, 138, -104], [s * 66, 128, -90], 12, 9, 5)
    b.rod(white, [s * 66, 128, -90], [s * 82, 92, -78], 9, 4, 5)
    // Moustache.
    b.rod(white, [s * 8, 56, -114], [s * 40, 40, -104], 11, 7, 5)
    b.rod(white, [s * 40, 40, -104], [s * 50, 8, -94], 7, 3, 5)
  }
  // Wrinkles.
  for (const y of [164, 176]) b.box(0xa87256, 0, y, -98, 90, 4, 8)
  b.mesh(j.head, m.cloth)
  b = parts(true)
  b.oval(white, 0, -82, -84, 96, 80, 56)
  b.rod(white, [0, -100, -86], [0, -190, -74], 34, 8, 6)
  for (const s of sides) b.rod(white, [s * 40, -60, -76], [s * 30, -150, -70], 18, 6, 5)
  b.mesh(j.jaw, m.cloth)
  teeth(j, m, 911)
  veins(j, m)
  arms(j, m, { skin, sleeve: robe, cuff: robeDark, wide: 1.25, kasaya: red })
  legs(j, m, { trouser: robe, sock: white, shoe: 0x3a2818, wrap: true })
  // The ringed staff in the left hand, and the halo behind the head.
  const staff = holder(j['hand-1'], 'staff')
  b = parts(true)
  b.rod(wood, [0, -1010, 0], [0, 640, 0], 17, 15, 8)
  b.rod(gold, [0, 600, 0], [0, 690, 0], 22, 20, 8)
  b.ring(gold, 0, 800, 0, 120, 12)
  b.rod(gold, [0, 690, 0], [0, 950, 0], 11, 6, 6)
  b.oval(gold, 0, 960, 0, 36, 54, 36)
  for (const s of sides) for (const k of [0, 1, 2]) b.ring(gold, s * (96 - k * 27), 720 + k * 56, 0, 28, 5, PI / 2, 0, 0)
  b.mesh(staff, m.gear)
  staff.position.set(0.0, -0.07, -0.03)
  const halo = haloRing(j.neck, m, 0xffd47a)
  return { holds: { staff }, halo }
}

// ——— The Taoist ———
function taoist(j, m) {
  const skin = 0xdcb08c, robe = 0xc4962c, black = 0x16130f, red = 0x9a1e16, hair = 0x3b3833, grey = 0xb9b4aa, peach = 0x8a4a28
  let b = parts(true)
  b.box(robe, 0, -10, 0, 280, 180, 210, 60)
  b.box(red, 0, 26, 0, 292, 46, 222, 16)
  b.box(red, -70, -110, -112, 40, 200, 12, 4)
  b.box(red, -40, -130, -112, 30, 230, 12, 4)
  b.mesh(j.hips, m.cloth)
  skirt(j, m, robe, black, 300, 1.05)
  b = parts(true)
  // A lean body in the yellow robe with black edging and the bagua behind.
  b.box(robe, 0, 210, 0, 320, 350, 220, 70)
  b.box(black, -40, 230, -112, 46, 320, 12, 4, 0, 0, -0.3)
  b.box(black, 40, 300, -112, 46, 190, 12, 4, 0, 0, 0.42)
  b.rod(skin, [0, 360, -6], [0, 440, -12], 54, 50)
  b.rod(black, [0, 350, 0], [0, 392, -4], 96, 92, 12)
  b.mesh(j.chest, m.cloth)
  bagua(j.chest, m, 0, 230, 114, 120)
  face(j, m, { skin, brow: hair, squint: 0.85, browTilt: -0.26 })
  b = parts(true)
  // Hair drawn up into a topknot under a small crown with a jade pin.
  b.oval(hair, 0, 150, 18, 196, 168, 204)
  b.oval(hair, 0, 232, 30, 70, 60, 70)
  b.box(black, 0, 262, 30, 92, 50, 70, 10)
  b.box(0xc9a24a, 0, 290, 30, 60, 14, 40, 4)
  b.rod(0x7ec9a0, [-90, 262, 30], [90, 262, 30], 6, 6, 6)
  for (const s of sides) b.oval(grey, s * 70, 160, 0, 40, 60, 90)
  // Moustache.
  for (const s of sides) b.rod(grey, [s * 8, 54, -114], [s * 46, 24, -102], 8, 3, 5)
  b.mesh(j.head, m.cloth)
  b = parts(true)
  // The long beard of an immortal, in three locks.
  b.rod(grey, [0, -80, -96], [0, -300, -60], 30, 6, 6)
  for (const s of sides) b.rod(grey, [s * 30, -60, -88], [s * 22, -220, -66], 16, 4, 5)
  b.mesh(j.jaw, m.cloth)
  teeth(j, m, 4242)
  veins(j, m)
  arms(j, m, { skin, sleeve: robe, cuff: black, wide: 1.45 })
  legs(j, m, { trouser: 0x2a2420, sock: 0xe6e0d0, shoe: black })
  // Peach-wood sword in the right hand, talismans fanned in the left.
  const sword = holder(j.hand1, 'sword')
  b = parts(true)
  b.box(peach, 0, -440, 0, 46, 760, 14, 4)
  b.box(0x5a2a14, 0, -440, -8, 8, 700, 4)
  for (let i = 0; i < 7; i++) b.oval(0xc9a24a, 0, -150 - i * 90, -9, 16, 16, 6)
  b.box(0x3a1d0e, 0, -40, 0, 110, 26, 40, 6)
  b.rod(0x3a1d0e, [0, -26, 0], [0, 110, 0], 16, 16, 6)
  b.oval(red, 0, 140, 0, 30, 40, 30)
  b.rod(red, [0, 150, 0], [10, 300, 0], 8, 3, 5)
  b.mesh(sword, m.gear)
  const fan = holder(j['hand-1'], 'talismans')
  for (let i = 0; i < 3; i++) {
    const paper = new T.Mesh(new T.PlaneGeometry(0.075, 0.2), m.paper)
    paper.position.set(-0.02 + i * 0.02, -0.17, -0.03)
    paper.rotation.set(0, PI, (i - 1) * 0.28)
    fan.add(paper)
  }
  // An empty scabbard waits on his back for the flying sword.
  b = parts(true)
  b.box(0x2a1a10, 0, 0, 0, 52, 760, 30, 8)
  b.box(0xc9a24a, 0, 380, 0, 60, 30, 36, 6)
  const sheath = new T.Group()
  b.mesh(sheath, m.gear)
  sheath.position.set(0.08, 0.24, 0.14)
  sheath.rotation.z = 0.5
  j.chest.add(sheath)
  b = parts(true)
  b.box(0xd8dce0, 0, 0, 0, 40, 160, 12, 4)
  b.box(0xc9a24a, 0, -90, 0, 110, 20, 30, 6)
  b.rod(0x3a2a20, [0, -100, 0], [0, -220, 0], 16, 16, 6)
  const hilt = new T.Group()
  hilt.name = 'hilt'
  b.mesh(hilt, m.gear)
  hilt.position.set(0, 0.29, 0)
  hilt.rotation.z = PI
  sheath.add(hilt)
  return { holds: { sword, talismans: fan }, hilt }
}

// ——— The ghost hunter ———
function hunter(j, m) {
  const skin = 0xc69270, leather = 0x1d1d22, shine = 0x34343c, jeans = 0x27324a, hair = 0x16130f, gold = 0xd6aa48
  let b = parts(true)
  b.box(jeans, 0, -30, 0, 300, 180, 210, 50)
  b.box(0x121214, 0, 30, 0, 312, 40, 222, 10)
  b.box(0xb8bcc0, 0, 30, -112, 56, 34, 10, 4)
  // Talisman pouches on the belt.
  for (const s of sides) {
    b.box(0x2a2018, s * 120, -10, -70, 70, 90, 50, 10)
    b.box(0xe2bd45, s * 120, 46, -70, 40, 40, 8)
  }
  // Jacket hem.
  b.box(leather, 0, 40, 0, 330, 120, 250, 30)
  b.mesh(j.hips, m.cloth)
  b = parts(true)
  // Black leather jacket, collar up, a red shirt and a jade on a red string.
  b.box(leather, 0, 210, 0, 380, 360, 250, 70)
  b.box(0x6a1416, 0, 300, -118, 120, 170, 20, 8)
  b.box(shine, -40, 200, -126, 10, 330, 8)
  for (const s of sides) {
    b.box(leather, s * 76, 330, -108, 120, 90, 40, 14, 0.2, 0, s * 0.45)
    b.box(shine, s * 120, 230, -126, 90, 200, 6, 6, 0, 0, s * 0.08)
  }
  b.rod(leather, [0, 350, 10], [0, 420, 20], 98, 92, 12)
  b.rod(skin, [0, 360, -6], [0, 440, -12], 58, 54)
  b.rod(0xa01818, [-40, 400, -70], [0, 300, -120], 4, 4, 4)
  b.rod(0xa01818, [40, 400, -70], [0, 300, -120], 4, 4, 4)
  b.oval(0x5ec28e, 0, 290, -124, 26, 34, 12)
  b.mesh(j.chest, m.cloth)
  bagua(j.chest, m, 0, 230, 127, 110, gold)
  face(j, m, { skin, brow: hair, squint: 0.9, browTilt: -0.18 })
  b = parts(true)
  // Swept-back hair and a stubble shadow.
  b.oval(hair, 0, 150, 26, 200, 170, 216)
  b.oval(hair, 0, 190, -40, 170, 80, 120)
  b.box(hair, 0, 120, 112, 150, 140, 40, 20)
  b.mesh(j.head, m.cloth)
  b = parts()
  b.oval(0x5a4438, 0, -48, -72, 136, 74, 118)
  b.mesh(j.jaw, m.cloth)
  // Sunglasses fall off when he turns.
  b = parts()
  for (const s of sides) b.box(0x0c0c10, s * 38, 110, -110, 54, 30, 8, 6)
  b.box(gold, 0, 116, -112, 30, 5, 6)
  for (const s of sides) b.rod(gold, [s * 64, 118, -106], [s * 92, 112, -20], 3, 3, 4)
  const shades = new T.Group()
  shades.name = 'shades'
  b.mesh(shades, m.gear)
  j.head.add(shades)
  teeth(j, m, 1717)
  veins(j, m)
  arms(j, m, { skin, sleeve: leather, cuff: shine, wide: 1, gloves: 0x18181a })
  legs(j, m, { trouser: jeans, shoe: 0x2e2116, boots: true })
  // Pump shotgun with a talisman taped round the barrel.
  const gun = holder(j.hand1, 'shotgun')
  b = parts(true)
  b.box(0x1a1a1e, 0, 0, -260, 44, 54, 300, 8)
  b.rod(0x222228, [0, 14, -400], [0, 14, -860], 17, 17, 8)
  b.rod(0x2a2a30, [0, -16, -420], [0, -16, -760], 15, 15, 8)
  b.box(0x5a3a1e, 0, -18, -560, 50, 46, 160, 12)
  b.box(0x4a2e18, 0, -40, 60, 46, 120, 300, 14, -0.2)
  b.box(0x1a1a1e, 0, -60, -160, 30, 80, 40, 6, 0.3)
  b.rod(0xa01818, [0, 14, -700], [0, 14, -740], 21, 21, 8)
  b.mesh(gun, m.gear)
  const tape = new T.Mesh(new T.PlaneGeometry(0.05, 0.13), m.paper)
  tape.position.set(0.019, 0.014, -0.62)
  tape.rotation.set(0, PI / 2, PI / 2)
  gun.add(tape)
  // Feng shui compass: on the belt, or in his left hand while he reads it.
  const compass = holder(j['hand-1'], 'compass')
  b = parts(true)
  b.rod(0x6a2a18, [0, 0, 0], [0, 26, 0], 120, 120, 24)
  for (const [r, c] of [[112, gold], [92, 0x2a1a12], [74, gold], [52, 0x2a1a12], [34, gold]]) b.rod(c, [0, 26, 0], [0, 29, 0], r, r, 24)
  b.box(0xd8301e, 0, 34, 0, 8, 6, 90)
  b.mesh(compass, m.gear)
  compass.visible = false
  const belt = new T.Group()
  b = parts(true)
  b.rod(0x6a2a18, [0, 0, 0], [0, 22, 0], 90, 90, 20)
  b.rod(gold, [0, 22, 0], [0, 25, 0], 70, 70, 20)
  b.mesh(belt, m.gear)
  belt.position.set(-0.14, -0.06, 0.02)
  belt.rotation.z = PI / 2
  j.hips.add(belt)
  // During the ride the shotgun is slung across his back.
  const slung = gun.clone()
  slung.name = 'slung'
  slung.position.set(0.05, 0.2, 0.15)
  slung.rotation.set(0.1, 0, 2.3)
  j.chest.add(slung)
  return { holds: { shotgun: gun, compass }, shades, belt, slung }
}

// A full-length robe as four hanging panels that swing with the legs.
function skirt(j, m, color, hem, width, flare) {
  const panels = []
  const quarter = [[PI, -1, -1], [PI / 2, 1, -1], [PI * 1.5, -1, 1], [0, 1, 1]]
  for (const [start, side, front] of quarter) {
    const pivot = group(j.hips, 0, -0.05, 0)
    pivot.name = 'skirt'
    const b = parts()
    const g = new T.CylinderGeometry(width / 2, width / 2 * 1.55 * flare, 780, 5, 1, true, start, PI / 2 + 0.06)
    b.add(g, color, 0, -390, 0)
    b.add(new T.CylinderGeometry(width / 2 * 1.53 * flare, width / 2 * 1.56 * flare, 60, 5, 1, true, start, PI / 2 + 0.06), hem, 0, -750, 0)
    b.mesh(pivot, m.drape)
    pivot.userData = { side, front }
    panels.push(pivot)
  }
  j.skirt = panels
}

function arms(j, m, o) {
  const { skin, sleeve, cuff, wide, kasaya, gloves } = o
  for (const s of sides) {
    let b = parts(true)
    b.oval(sleeve, 0, -10, 0, 150, 150, 150)
    b.rod(sleeve, [0, 10, 0], [0, -280, 0], 62 + 10 * (wide - 1), 58 + 30 * (wide - 1))
    if (kasaya && s === -1) b.oval(kasaya, 0, -20, 0, 160, 170, 160)
    b.mesh(j['shoulder' + s], m.cloth)
    b = parts(true)
    if (wide > 1.1) {
      // Wide sleeves hang open past the wrist and swing towards the ground.
      const open = 62 + 120 * (wide - 1)
      b.add(new T.CylinderGeometry(56, open, 290, 12, 1, true), sleeve, 0, -145, 0)
      b.add(new T.CylinderGeometry(open, open + 4, 34, 12, 1, true), cuff, 0, -300, 0)
      const hang = group(j['elbow' + s])
      hang.name = 'sleeve' + s
      b.mesh(hang, m.drape)
      b = parts(true)
      b.rod(skin, [0, -150, 0], [0, -250, 0], 32, 30)
    } else {
      b.rod(sleeve, [0, 0, 0], [0, -230, 0], 56, 50)
      b.rod(cuff, [0, -200, 0], [0, -236, 0], 54, 54)
    }
    b.mesh(j['elbow' + s], m.cloth)
    b = parts(true)
    hand(b, gloves ?? skin, { thumb: -s * 34 })
    b.mesh(j['hand' + s], gloves ? m.cloth : m.skin)
  }
}

function legs(j, m, o) {
  for (const s of sides) {
    let b = parts(true)
    b.rod(o.trouser, [0, 0, 0], [0, -430, 0], 78, 64)
    b.mesh(j['thigh' + s], m.cloth)
    b = parts(true)
    b.rod(o.trouser, [0, 0, 0], [0, -380, 0], 62, 52)
    if (o.wrap) for (let k = 0; k < 4; k++) b.rod(o.sock, [0, -220 - k * 42, 0], [0, -250 - k * 42, 0], 56, 54, 10)
    if (o.boots) b.rod(o.shoe, [0, -250, 0], [0, -400, 0], 58, 56, 10)
    b.mesh(j['shin' + s], m.cloth)
    b = parts(true)
    b.box(o.shoe, 0, -10, -50, 112, 70, 260, 30)
    b.box(o.sock ?? 0x2a2a2a, 0, -42, -50, 116, 14, 264, 6)
    b.mesh(j['foot' + s], m.cloth)
  }
}

// The eight trigrams around a yin-yang disc.
function bagua(parent, m, x, y, z, r, color = 0x16130f) {
  const b = parts()
  b.rod(0xe8dcc0, [x, y, z], [x, y, z + 6], r * 0.42, r * 0.42, 20)
  b.oval(0x16130f, x - r * 0.1, y, z + 7, r * 0.42, r * 0.82, 4)
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * PI * 2
    for (let k = 0; k < 3; k++) {
      const d = r * (0.62 + k * 0.15)
      b.box(color, x + Math.sin(a) * d, y + Math.cos(a) * d, z + 4, r * 0.32, r * 0.07, 6, 0, 0, 0, -a)
    }
  }
  const mesh = b.mesh(parent, m.cloth)
  if (z > 0) mesh.rotation.y = 0
  return mesh
}

// The monk's halo: a ring of light and soft glow behind the head.
function haloRing(parent, m, color) {
  const g = new T.Group()
  g.position.set(0, 0.17, 0.16)
  parent.add(g)
  const b = parts()
  b.ring(color, 0, 0, 0, 230, 10)
  b.ring(color, 0, 0, 0, 180, 4)
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * PI * 2
    b.box(color, Math.sin(a) * 280, Math.cos(a) * 280, 0, 8, 60, 4, 0, 0, 0, -a)
  }
  b.mesh(g, m.halo)
  const glow = new T.Sprite(new T.SpriteMaterial({ map: sparkTexture(), color: 0xffcf6a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
  glow.scale.setScalar(0.9)
  g.add(glow)
  g.userData.glow = glow
  return g
}

const BUILDERS = { monk, taoist, hunter }
const SCALE = { monk: 0.97, taoist: 1.03, hunter: 1.04 }
// Where the props rest in each hand, as [x, y, z, rx, ry, rz].
const GRIPS = {
  staff: [0, -0.065, -0.01],
  sword: [0, -0.065, -0.01],
  talismans: [0, 0, 0],
  shotgun: [0, -0.06, 0],
  compass: [0.01, -0.12, -0.05],
}
// How each tool is carried in a mode, in the body's frame: [pitch, yaw, roll].
// The staff's and sword's long axes are local y, the shotgun's barrel is -z.
const CARRY = {
  staff: { rest: [-0.06, 0, 0.1], run: [-0.85, 0.2, 0.55], chant: [0, 0, 0.05] },
  sword: { rest: [1.15, 0.35, 0], pose: [3.0, 0, -0.1], point: [1.62, 0, 0], ready: [2.0, -0.2, 0], run: [-0.7, 0, 0] },
  shotgun: { rest: [2.3, 0.15, 0.35], ready: [-0.2, 0.05, 0], run: [0.95, 0.75, 0.2] },
  compass: { rest: [-0.25, 0, 0] },
}

function sprite(color, size) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: sparkTexture(), color, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
  s.scale.setScalar(size)
  return s
}

// The pose is a target rotation per joint; joints ease towards it, and
// breathing, speech and spasms are layered on top without feedback.
export function createMaster(kind) {
  const root = new T.Group()
  const m = materials()
  const j = rig(root)
  const built = BUILDERS[kind](j, m)
  root.scale.setScalar(SCALE[kind])
  root.traverse(o => { if (o.isMesh) o.castShadow = true })
  const holds = built.holds
  const homes = new Map(Object.entries(holds).map(([name, obj]) => [name, obj.parent]))
  for (const [name, obj] of Object.entries(holds)) obj.position.set(...GRIPS[name].slice(0, 3))
  const eyesHuman = root.getObjectByName('eyes'), catchlight = root.getObjectByName('catchlight')
  const sockets = root.getObjectByName('sockets'), coals = root.getObjectByName('coals')
  const upper = root.getObjectByName('upper'), lower = root.getObjectByName('lower'), drool = root.getObjectByName('drool')
  // The dead eyes glow in the dark.
  const eyeGlow = sides.map(s => {
    const e = sprite(0x9dff4a, 0.11)
    e.position.set(s * 0.036, 0.109, -0.105)
    j.head.add(e)
    return e
  })
  const sleeves = sides.map(sd => root.getObjectByName('sleeve' + sd)).filter(Boolean)
  const qa = new T.Quaternion(), qb = new T.Quaternion(), qc = new T.Quaternion(), euler = new T.Euler(0, 0, 0, 'YXZ')
  // Turn obj so it sits at [pitch, yaw, roll] in the body's frame, whatever
  // the arm holding it is doing. Eases there unless snap is set.
  function orient(obj, [pitch, yaw, roll], rate, follow = 1) {
    obj.parent.updateWorldMatrix(true, false)
    obj.parent.getWorldQuaternion(qa)
    j.pivot.getWorldQuaternion(qb)
    qb.multiply(qc.setFromEuler(euler.set(pitch, yaw, roll)))
    if (follow < 1) qb.slerp(qa, 1 - follow)
    qa.invert().multiply(qb)
    if (rate >= 1) obj.quaternion.copy(qa)
    else obj.quaternion.slerp(qa, rate)
  }
  function carry(mode, s) {
    if (kind === 'monk') return mode === 'run' ? 'run' : mode === 'chant' ? 'chant' : 'rest'
    if (kind === 'taoist') {
      if (mode === 'ride') return 'run'
      if (mode === 'pose') return s.talk > 1.5 && s.talk < 4 ? 'point' : 'pose'
      if (mode === 'run') return 'run'
      return mode === 'ready' || mode === 'chant' || mode === 'mist' ? 'ready' : 'rest'
    }
    if (mode === 'run') return 'run'
    return mode === 'ready' || mode === 'chant' || mode === 'mist' ? 'ready' : 'rest'
  }
  const base = new Map(JOINTS.map(n => [n, new Float32Array(3)]))
  const target = new Map(JOINTS.map(n => [n, new Float32Array(3)]))
  const skinColor = new T.Color(), clothColor = new T.Color()
  let clock = Math.random() * 10, cycle = 0, gait = 0, rot = 0, holy = 0, fall = 0, attack = 1, twitch = 0, open = 0
  let dropped = false, flying = [], disposed = false, speaking = 0, lastMode = null, scream = 0

  function set(name, x = 0, y = 0, z = 0) {
    const t = target.get(name)
    t[0] = x; t[1] = y; t[2] = z
  }
  function add(name, x = 0, y = 0, z = 0) {
    const t = target.get(name)
    t[0] += x; t[1] += y; t[2] += z
  }
  function rest() {
    for (const t of target.values()) t.fill(0)
    for (const s of sides) {
      set('shoulder' + s, 0.05, 0, s * 0.1)
      set('elbow' + s, 0.18)
      set('thigh' + s, 0, 0, s * 0.03)
    }
  }
  // Legs and arms in a walking or running cycle.
  function stride(amount, run) {
    if (amount < 0.01) return
    for (const s of sides) {
      const swing = Math.sin(cycle) * s * amount, lift = Math.max(0, Math.cos(cycle) * s) * amount
      add('thigh' + s, swing * (run ? 0.85 : 0.5) + lift * 0.3)
      add('shin' + s, -lift * (run ? 1.5 : 0.9) - 0.1 * amount)
      add('foot' + s, lift * 0.3)
    }
    add('hips', 0, Math.sin(cycle) * 0.1 * amount, 0)
    add('chest', (run ? 0.22 : 0.05) * amount, -Math.sin(cycle) * 0.14 * amount, 0)
  }
  function armSwing(s, amount) {
    add('shoulder' + s, -Math.sin(cycle) * s * 0.7 * amount, 0, 0)
    add('elbow' + s, 0.9 * amount)
  }

  // Kind-specific stances.
  function holdTools(mode) {
    if (kind === 'monk') {
      // Staff upright in the left hand, right palm raised before the chest.
      set('shoulder-1', 0.32, 0.1, -0.22)
      set('elbow-1', 1.05)
      set('shoulder1', 0.45, -0.2, 0.08)
      set('elbow1', 1.95, -0.6, 0)
      set('hand1', 0, 0.2, -0.15)
    } else if (kind === 'taoist') {
      set('shoulder1', 0.35, 0, 0.2)
      set('elbow1', 0.45)
      set('hand1', -0.9, 0, 0)
      set('shoulder-1', 0.55, 0.3, -0.05)
      set('elbow-1', 1.9, 0.4, 0)
      set('hand-1', 0.2, 0, 0)
    } else {
      // Shotgun on the shoulder, other hand at the belt.
      set('shoulder1', 0.2, 0, 0.42)
      set('elbow1', 2.45, 0, 0)
      set('hand1', 0.5, 0, -1.25)
      set('shoulder-1', -0.1, 0, -0.42)
      set('elbow-1', 1.1, -0.6, 0)
      set('hand-1', 0, 0, 0.4)
      set('hips', 0, 0.08, 0.05)
      set('chest', 0, -0.06, -0.04)
    }
  }

  function poseRide(t) {
    if (kind === 'monk') {
      holdTools('ride')
      set('head', -0.08)
      // Eyes on the crowd below.
      add('neck', 0.12)
    } else if (kind === 'taoist') {
      // Side-on on the sword, knees soft, sword finger raised.
      set('chest', 0.12, 0.6, 0)
      set('head', 0.05, 0.3, 0)
      set('thigh1', 0.35, 0, 0.12)
      set('shin1', -0.55)
      set('thigh-1', -0.25, 0, -0.12)
      set('shin-1', -0.3)
      set('shoulder1', -0.2, 0, 0.5)
      set('elbow1', 0.3)
      set('hand1', -1.2, 0, 0)
      set('shoulder-1', 1.2, 0.4, -0.2)
      set('elbow-1', 1.6, 0.3, 0)
    } else {
      // Seated on the bike, hands on the bars.
      set('hips', -0.25, 0, 0)
      set('chest', 0.45, 0, 0)
      set('neck', -0.25)
      set('head', -0.15)
      for (const s of sides) {
        set('thigh' + s, 1.35, 0, s * 0.12)
        set('shin' + s, -1.5)
        set('foot' + s, 0.2)
        set('shoulder' + s, 0.95, -s * 0.15, s * 0.25)
        set('elbow' + s, 0.55)
      }
    }
  }

  function posePose(t, talk) {
    holdTools('pose')
    if (kind === 'taoist') {
      // A wide stance with the sword pointed to the sky.
      set('thigh1', -0.18, 0, 0.18)
      set('thigh-1', 0.22, 0, -0.12)
      set('shin-1', -0.2)
      set('shoulder1', 2.4, 0, 0.2)
      set('elbow1', 0.25)
      set('hand1', 0.2, 0, 0)
      set('chest', -0.05, 0.15, 0)
    }
    if (talk >= 0) {
      if (kind === 'monk') {
        // 阿彌陀佛: palm thrust towards the crowd.
        const k = ease(clamp(talk / 0.5, 0, 1))
        add('shoulder1', 0.6 * k, 0.15 * k, 0)
        add('elbow1', -1.4 * k)
        add('hand1', -0.9 * k, 0, 0)
        add('head', 0.12 * Math.sin(clamp(talk / 0.5, 0, 1) * PI))
      } else if (kind === 'taoist') {
        // He tests the air, then points his sword at the tomb.
        add('head', -0.2 + Math.sin(talk * 9) * 0.05 * (talk < 1.4 ? 1 : 0), Math.sin(talk * 1.7) * 0.3, 0)
        if (talk > 1.5) {
          const k = ease(clamp((talk - 1.5) / 0.4, 0, 1))
          add('shoulder1', -0.9 * k, 0.3 * k, 0)
        }
      } else {
        // Racks the shotgun and waves everyone on.
        const k = ease(clamp(talk / 0.4, 0, 1))
        add('shoulder-1', 1.9 * k, 0, 0.3 * k)
        add('elbow-1', -0.6 * k)
        add('hand-1', 0.5 * Math.sin(talk * 8) * (talk > 0.6 && talk < 2.2 ? 1 : 0))
      }
    }
  }

  function poseRun() {
    if (kind === 'monk') {
      set('shoulder-1', 0.7, 0.3, -0.2)
      set('elbow-1', 0.9)
      set('hand-1', -0.6, 0, 0.5)
      armSwing(1, 1)
    } else if (kind === 'taoist') {
      set('shoulder1', -0.3, 0, 0.25)
      set('elbow1', 0.4)
      set('hand1', 1.2, 0, 0)
      armSwing(-1, 1)
    } else {
      // Port arms: the shotgun across the chest.
      set('shoulder1', 0.6, -0.4, 0.1)
      set('elbow1', 1.5)
      set('hand1', 0, -0.6, -0.3)
      set('shoulder-1', 0.8, 0.5, -0.1)
      set('elbow-1', 1.3)
    }
  }

  function poseWatch(s) {
    holdTools('watch')
    // Look about the chamber.
    add('neck', 0, Math.sin(clock * 0.6) * 0.35, 0)
    add('head', 0.08 + Math.sin(clock * 0.37) * 0.05, Math.sin(clock * 0.9 + 1) * 0.2, 0)
    if (kind === 'hunter' && s.reading) {
      set('shoulder-1', 0.85, 0.35, -0.1)
      set('elbow-1', 1.2, 0.3, 0)
      set('hand-1', -0.3, 0, 0.2)
      add('head', 0.45, -0.35, 0)
    }
  }

  function poseChant(t) {
    if (kind === 'monk') {
      // Palms pressed together, then the right palm drives the seal out.
      holdTools('chant')
      const push = ease(clamp((t - 1.6) / 0.5, 0, 1))
      set('shoulder1', 0.9 + 0.5 * push, -0.4 + 0.3 * push, 0.05)
      set('elbow1', 1.7 - 1.5 * push, -0.4, 0)
      set('hand1', -0.2 - 1 * push, 0.4, 0)
      set('chest', -0.05 + 0.1 * push, 0.1, 0)
      set('head', 0.1 * (1 - push))
    } else {
      poseReady()
    }
  }

  function poseReady() {
    holdTools('ready')
    if (kind === 'taoist') {
      set('shoulder1', 1.2, 0.2, 0.2)
      set('elbow1', 0.6)
      set('hand1', -1.3, 0, 0)
    } else if (kind === 'hunter') {
      set('shoulder1', 1.0, -0.3, 0.1)
      set('elbow1', 1.2)
      set('hand1', -0.2, -0.4, -0.2)
      set('shoulder-1', 1.25, 0.5, -0.1)
      set('elbow-1', 0.9)
      set('hips', 0, 0, 0)
      set('chest', 0.08, 0, 0)
    }
    for (const s of sides) add('thigh' + s, 0.15 * s, 0, s * 0.08)
    add('hips', 0, 0, 0)
  }

  // The king's breath. t is seconds since he woke.
  function poseMist(t) {
    poseReady()
    const fright = smoothstep(t, 0, 0.25) * (1 - smoothstep(t, 2.6, 3.4))
    add('chest', -0.12 * fright)
    add('head', -0.15 * fright)
    const hit = smoothstep(t, 3.5, 3.75)
    const clutch = smoothstep(t, 3.85, 4.3) * (1 - smoothstep(t, 5.1, 5.35))
    const arch = smoothstep(t, 5.1, 5.4)
    const hunch = smoothstep(t, 5.6, 6.3)
    if (hit > 0) {
      // Recoil, then both hands at the throat, shoulders up, knees giving.
      add('chest', -0.3 * hit * (1 - clutch))
      add('head', -0.25 * hit * (1 - clutch))
      for (const s of sides) {
        // Upper arms forward and in, forearms folded up to the throat.
        const k = clutch, sh = target.get('shoulder' + s), el = target.get('elbow' + s), ha = target.get('hand' + s)
        set('clav' + s, 0, -s * 0.12 * k, s * 0.24 * k)
        set('shoulder' + s, lerp(sh[0], 0.62, k), lerp(sh[1], s * 0.15, k), lerp(sh[2], -s * 0.3, k))
        set('elbow' + s, lerp(el[0], 2.15, k), lerp(el[1], 0, k), 0)
        set('hand' + s, lerp(ha[0], -0.35, k), lerp(ha[1], -s * 0.4, k), lerp(ha[2], 0, k))
      }
      add('chest', 0.55 * clutch + 0.2 * Math.sin(t * 17) * clutch * 0.3)
      add('head', 0.3 * clutch + Math.sin(t * 23) * 0.12 * clutch)
      add('pivot', 0, -0.12 * clutch, 0)
      for (const s of sides) {
        add('thigh' + s, 0.4 * clutch)
        add('shin' + s, -0.7 * clutch)
      }
    }
    if (arch > 0) {
      // Head thrown back, arms flung wide: the scream as the change completes.
      const k = arch * (1 - hunch)
      add('chest', -0.45 * k)
      add('neck', -0.4 * k)
      add('head', -0.4 * k)
      for (const s of sides) {
        set('shoulder' + s, lerp(target.get('shoulder' + s)[0], 0.4, k), 0, lerp(target.get('shoulder' + s)[2], s * 1.25, k))
        set('elbow' + s, lerp(target.get('elbow' + s)[0], 0.5, k), 0, 0)
      }
    }
    if (hunch > 0) poseUndead(0, hunch)
  }

  function poseUndead(moving, k = 1) {
    // Hunched forward, arms reaching, the jaw hanging open.
    const lean = lerp(0.25, 0.45, moving)
    add('chest', lean * k)
    add('neck', -0.2 * k)
    add('head', -0.1 * k)
    for (const s of sides) {
      // Arms level with the ground whatever the lean.
      const reach = 1.42 - lean * k - 0.1 + Math.sin(cycle * 2 + s) * 0.2 * moving
      const t = target.get('shoulder' + s)
      set('shoulder' + s, lerp(t[0], reach, k), lerp(t[1], 0, k), lerp(t[2], s * 0.12, k))
      set('elbow' + s, lerp(target.get('elbow' + s)[0], 0.3 + Math.sin(cycle + s) * 0.2 * moving, k), 0, 0)
      set('hand' + s, lerp(target.get('hand' + s)[0], 0.4, k), 0, 0)
      set('clav' + s, 0, 0, s * 0.12 * k)
    }
  }

  // Drop whatever the master holds: it falls and lies on the floor.
  function drop(floor) {
    if (dropped) return
    dropped = true
    root.updateMatrixWorld(true)
    const scene = root.parent
    for (const obj of Object.values(holds)) {
      if (!obj.visible || !scene) continue
      scene.attach(obj)
      flying.push({
        obj, floor, velocity: new T.Vector3((Math.random() - 0.5) * 1.6, 1 + Math.random(), (Math.random() - 0.5) * 1.6),
        spin: new T.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6), still: false,
      })
    }
    if (built.shades) {
      root.updateMatrixWorld(true)
      scene?.attach(built.shades)
      flying.push({ obj: built.shades, floor, velocity: new T.Vector3(0, 0.8, 0.6), spin: new T.Vector3(4, 2, 1), still: false })
    }
  }
  function settle(dt) {
    for (const f of flying) {
      if (f.still) continue
      f.velocity.y -= 9.8 * dt
      f.obj.position.addScaledVector(f.velocity, dt)
      f.obj.rotation.x += f.spin.x * dt
      f.obj.rotation.y += f.spin.y * dt
      f.obj.rotation.z += f.spin.z * dt
      if (f.obj.position.y > f.floor + 0.04) continue
      f.obj.position.y = f.floor + 0.04
      if (Math.abs(f.velocity.y) < 1.2) {
        f.still = true
        // Long tools lie flat.
        f.obj.rotation.x = PI / 2
        f.obj.rotation.z = 0
      } else {
        f.velocity.multiplyScalar(0.35)
        f.velocity.y = Math.abs(f.velocity.y)
      }
    }
  }
  function reset() {
    for (const f of flying) f.obj.removeFromParent()
    flying = []
    dropped = false
    for (const [name, obj] of Object.entries(holds)) {
      homes.get(name).add(obj)
      obj.position.set(...GRIPS[name].slice(0, 3))
      obj.rotation.set(0, 0, 0)
    }
    if (built.shades) {
      j.head.add(built.shades)
      built.shades.position.set(0, 0, 0)
      built.shades.rotation.set(0, 0, 0)
    }
    rot = 0
    holy = 0
  }

  // s: { mode, t, moving, talk, line, reading, ride, floor, down, turned, flash, holy }
  function update(dt, s) {
    clock += dt
    const mode = s.mode
    if (mode !== lastMode) {
      if (lastMode === 'undead' && mode !== 'undead' && mode !== 'down' && mode !== 'mist') reset()
      lastMode = mode
    }
    gait = damp(gait, s.moving, 8, dt)
    const run = mode === 'run'
    cycle += dt * (run ? 10.5 : mode === 'undead' ? 7 : 8) * Math.max(gait, 0.1)
    attack = Math.min(1, attack + dt / 0.4)
    twitch = Math.max(0, twitch - dt)
    const turned = s.turned
    const rotTarget = turned ? 1 : mode === 'mist' ? smoothstep(s.t, 3.6, 5.6) : 0
    rot = rotTarget < rot ? rotTarget : damp(rot, rotTarget, 3, dt)
    holy = damp(holy, s.holy ?? 0, 3, dt)
    fall = damp(fall, s.down ? 1 : 0, s.down ? 6 : 2.2, dt)

    rest()
    if (mode === 'ride') poseRide(s.t)
    else if (mode === 'pose') posePose(s.t, s.talk ?? -1)
    else if (mode === 'run') poseRun()
    else if (mode === 'chant') poseChant(s.t)
    else if (mode === 'ready') poseReady()
    else if (mode === 'mist') poseMist(s.t)
    else if (mode === 'undead' || mode === 'down') poseUndead(gait)
    else poseWatch(s)
    stride(gait, run || mode === 'undead')
    if (mode === 'pose' && kind === 'monk' && s.talk < 0) add('head', 0.05)
    // Arms of the dead claw forward when they strike.
    const strike = Math.sin(Math.min(1, attack) * PI)
    if (turned && strike > 0) {
      add('chest', 0.35 * strike)
      for (const sd of sides) add('shoulder' + sd, 0.5 * strike, 0, -sd * 0.2 * strike)
    }
    const ease = 1 - Math.exp(-(mode === 'mist' ? 14 : mode === 'ride' ? 6 : 9) * dt)
    for (const name of JOINTS) {
      const b = base.get(name), t = target.get(name)
      if (name === 'pivot') {
        // Pivot y is a translation, not a rotation.
        b[1] += (t[1] - b[1]) * ease
        b[0] += (t[0] - b[0]) * ease
        continue
      }
      for (let i = 0; i < 3; i++) b[i] += (t[i] - b[i]) * ease
    }
    // Apply with layers on top: breath, speech, tremor, spasms, the fall.
    for (const name of JOINTS) {
      const b = base.get(name), joint = j[name]
      if (name === 'pivot') {
        joint.position.y = b[1]
        joint.rotation.set(b[0], 0, 0)
        continue
      }
      joint.rotation.set(b[0], b[1], b[2])
    }
    const breath = Math.sin(clock * 1.6) * (1 - gait) * (turned ? 0.4 : 1)
    j.chest.rotation.x -= breath * 0.025
    j.head.rotation.x += breath * 0.015
    for (const sd of sides) j['clav' + sd].rotation.z += sd * breath * 0.02
    j.hips.position.y = 0.92 + Math.sin(cycle * 2) * 0.03 * gait - (run ? 0.04 * gait : 0)
    // Speech moves the jaw; the dead hang it open and chatter.
    speaking = s.talk >= 0 && s.talk < 3.2 && !turned ? 1 : 0
    const chatter = turned ? 0.55 + Math.abs(Math.sin(clock * 11)) * 0.15 + strike * 0.3 : 0
    const say = speaking ? Math.abs(Math.sin(s.talk * 13)) * 0.12 * (0.6 + 0.4 * Math.sin(s.talk * 3.1)) : 0
    const gape = mode === 'mist' ? smoothstep(s.t, 3.6, 4.0) * 0.35 + smoothstep(s.t, 5.1, 5.4) * 0.5 : 0
    open = damp(open, Math.max(chatter, say, gape), 18, dt)
    j.jaw.rotation.x = -open
    // Twitches of the dead, and the convulsions of the turning.
    const spasm = turned ? 0.06 + twitch : mode === 'mist' ? smoothstep(s.t, 3.8, 4.2) * 0.25 * (1 - smoothstep(s.t, 5.8, 6.4)) : 0
    if (spasm > 0) {
      const jerk = Math.sin(clock * 29) * Math.sin(clock * 3.7 + kind.length)
      j.head.rotation.z += jerk * spasm * 0.6
      j.neck.rotation.y += jerk * spasm * 0.5
      j.chest.rotation.z += jerk * spasm * 0.2
      j['shoulder1'].rotation.x += Math.sin(clock * 21) * spasm * 0.2
    }
    // Falls pivot around the feet.
    j.pivot.rotation.x += PI / 2 * fall * 0.94
    j.pivot.position.y -= 0.05 * fall
    // The robe follows the legs and flutters in flight.
    const flutter = mode === 'ride' ? 1 : 0.15 + gait * 0.4
    for (const panel of j.skirt ?? []) {
      const { side, front } = panel.userData
      const thigh = j['thigh' + side].rotation.x
      const wind = Math.sin(clock * 9 + side * 2 + front) * 0.08 * flutter
      panel.rotation.x = front < 0 ? Math.max(0, thigh) * 0.75 + wind : Math.min(0, thigh) * 0.6 - wind - (mode === 'ride' ? 0.2 : 0)
      panel.rotation.z = side * (0.04 + 0.08 * flutter * Math.abs(Math.sin(clock * 5 + front)))
    }
    // Tools keep their carry whatever the arms do; wide sleeves hang.
    const rate = 1 - Math.exp(-12 * dt), key = carry(mode, s)
    if (!dropped) for (const [name, obj] of Object.entries(holds)) {
      const table = CARRY[name]
      if (table) orient(obj, table[key] ?? table.rest, dt > 0 ? rate : 1)
    }
    for (const sleeve of sleeves) orient(sleeve, [0, 0, 0], 1, 0.62)
    // Props: dropped as the poison takes hold, shown or hidden by need.
    if (mode === 'mist' && s.t > 3.95) drop(s.floor)
    if (turned && !dropped) drop(s.floor)
    settle(dt)
    if (kind === 'hunter') {
      const riding = mode === 'ride'
      if (!dropped) {
        holds.shotgun.visible = !riding
        holds.compass.visible = !!s.reading
      }
      built.slung.visible = riding
      built.belt.visible = !s.reading || dropped
    }
    if (kind === 'taoist') built.hilt.visible = s.sheathed !== false
    // Rot: skin greys, cloth darkens, teeth and veins show, the eyes kindle.
    const r = rot
    skinColor.setRGB(lerp(1, 0.58, r), lerp(1, 0.7, r), lerp(1, 0.52, r))
    m.skin.color.copy(skinColor)
    m.skin.emissive.setRGB(0.02 * r, 0.04 * r, 0.01 * r)
    clothColor.setRGB(lerp(1, 0.62, r), lerp(1, 0.64, r), lerp(1, 0.54, r))
    m.cloth.color.copy(clothColor)
    m.drape.color.copy(clothColor)
    m.rot.opacity = smoothstep(r, 0.15, 0.7)
    const dead = r > 0.55
    upper.visible = lower.visible = open > 0.05 || dead
    drool.visible = dead
    if (dead) drool.rotation.z = Math.sin(clock * 3) * 0.3
    eyesHuman.visible = catchlight.visible = !dead
    sockets.visible = coals.visible = dead
    const flick = 0.75 + 0.25 * Math.sin(clock * 13) * Math.sin(clock * 2.3)
    for (const e of eyeGlow) e.material.opacity = dead ? 0.9 * flick * smoothstep(r, 0.55, 0.9) : 0
    // The halo shines while the monk descends and while he holds the seal.
    if (built.halo) {
      const h = holy * (1 - r)
      built.halo.children[0].material.opacity = h * 0.85
      built.halo.userData.glow.material.opacity = h * 0.7
      built.halo.rotation.z = clock * 0.3
      built.halo.visible = h > 0.01
    }
    if (s.flash > 0) twitch = Math.max(twitch, s.flash)
  }
  update(0, { mode: 'stand', t: 0, moving: 0, floor: 0 })

  return {
    root, update, reset,
    head: j.head,
    fire() { attack = 0 },
    hurt() { twitch = 0.5 },
    dispose() {
      if (disposed) return
      disposed = true
      for (const f of flying) f.obj.removeFromParent()
      root.removeFromParent()
      release(root)
      for (const e of eyeGlow) e.material.dispose()
      built.halo?.userData.glow.material.dispose()
      for (const f of flying) release(f.obj)
    },
  }
}
