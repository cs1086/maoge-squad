import * as T from 'three'
import { inscriptions, woodgrain, rockface, seeded } from './crypt-art.js'

// Graveyard and tomb dressing. Static pieces go through the shared batch
// builder; coffin lids, effigy heads, the king's chains and the blood writing
// are separate meshes so the horror director can move them.
const v = (x, y, z) => new T.Vector3(x, y, z)
const up = v(0, 1, 0)
const PI = Math.PI

function lambert(params, metres) {
  const m = new T.MeshLambertMaterial({ vertexColors: true, ...params })
  if (metres) m.userData.metres = metres
  return m
}

export function furnish({ group, map, b, random, mats, mobile }) {
  const cubeGeo = new T.BoxGeometry()
  const { box, put, pipe, frame, quad, setLevel } = b
  const atlas = inscriptions()
  const grain = woodgrain(), grit = rockface(77)
  const stone = lambert({ map: grit.map, color: 0xc4bdb0 }, 2.2)
  const wood = lambert({ map: grain.map }, 1.5)
  const plain = lambert({})
  const lacquer = new T.MeshPhongMaterial({ vertexColors: true, map: grain.map, shininess: 60, specular: 0x121110 })
  lacquer.userData.metres = 1.5
  const bronze = new T.MeshPhongMaterial({ vertexColors: true, shininess: 30, specular: 0x6b5a30 })
  const lit = new T.MeshBasicMaterial({ vertexColors: true })
  lit.userData.casts = false
  const ink = lambert({ map: atlas.map, alphaTest: 0.35, side: T.DoubleSide })
  ink.userData.casts = false
  const glowInk = new T.MeshBasicMaterial({ map: atlas.map, vertexColors: true })
  glowInk.userData.casts = false
  const cloth = lambert({ side: T.DoubleSide })
  cloth.userData.casts = false
  const B = map.b1 ?? map.bottom, B2 = map.bottom
  const cells = name => atlas.cells.get(name)
  const sub = (name, x0, w) => {
    const [u, vv, uw, vh] = cells(name)
    return [u + uw * x0, vv, uw * w, vh]
  }
  // Shared shapes.
  const half = new T.SphereGeometry(1, 16, 7, 0, PI * 2, 0, PI / 2)
  const ball = new T.SphereGeometry(1, 10, 7)
  // Small pieces such as skulls, rivets and gold use a coarse sphere.
  const pebble = new T.SphereGeometry(1, 6, 4)
  const pyramid = new T.ConeGeometry(1, 1, 4, 1).rotateY(PI / 4)
  const limbGeo = new T.CylinderGeometry(0.78, 1, 1, 7, 1, true)
  const drum = new T.CylinderGeometry(1, 1, 1, 14)
  const ring = new T.TorusGeometry(1, 0.28, 5, 10)
  const boulder = new T.IcosahedronGeometry(1, 1), stone0 = new T.IcosahedronGeometry(1, 0)
  for (const shape of [boulder, stone0]) {
    const p = shape.attributes.position, r = seeded(5)
    const seen = new Map()
    for (let i = 0; i < p.count; i++) {
      const key = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3)
      if (!seen.has(key)) seen.set(key, 0.78 + r() * 0.4)
      const s = seen.get(key)
      p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s)
    }
    shape.computeVertexNormals()
  }
  const q = new T.Quaternion(), dir = new T.Vector3(), mid = new T.Vector3()
  function limb(material, color, a, c, radius) {
    dir.subVectors(c, a)
    const length = dir.length()
    q.setFromUnitVectors(up, dir.normalize())
    mid.addVectors(a, c).multiplyScalar(0.5)
    put(limbGeo, material, color, mid.x, mid.y, mid.z, radius, length, radius, q)
  }
  const bowl = new T.Quaternion().setFromEuler(new T.Euler(PI, 0, 0))
  const flat = (yaw = 0) => new T.Quaternion().setFromEuler(new T.Euler(-PI / 2, 0, yaw, 'YXZ'))
  const turn = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ'))
  const rock = (x, y, z, s, color = 0x7c756a, squash = 1) => {
    put(s < 0.35 ? stone0 : boulder, stone, color, x, y, z, s, s * squash, s * (0.8 + random() * 0.4), turn(random(), random() * 6, random()))
  }
  const movers = [], extraLamps = []

  // ---------- Graveyard ----------
  setLevel(0)
  const steleColors = [0x9a958a, 0x8a877e, 0xa29a88, 0x7f7c74]
  map.graves.forEach((g, n) => {
    const w = 0.78, t = 0.2, color = steleColors[n % 4]
    frame(g.x, 0, g.z, (random() - 0.5) * 0.12, () => {
      box(stone, 0x77736a, 0, 0.09, 0, 1.0, 0.18, 0.44)
      frame(0, 0.17, 0, 0, () => {
        const h = g.h - 0.17
        let face = h * 0.62
        if (g.kind === 0) {
          box(stone, color, 0, (h - w / 2) / 2, 0, w, h - w / 2, t)
          pipe(stone, color, v(0, h - w / 2, -t / 2), v(0, h - w / 2, t / 2), w / 2, 14)
        } else if (g.kind === 1) {
          box(stone, color, 0, (h - 0.12) / 2, 0, w, h - 0.12, t)
          box(stone, 0x5f5b54, 0, h - 0.08, 0, w + 0.18, 0.1, t + 0.18)
          box(stone, 0x5f5b54, 0, h, 0, w * 0.55, 0.08, 0.1)
        } else if (g.kind === 2) {
          const low = h * 0.62
          box(stone, color, 0, low / 2, 0, w, low, t)
          frame(0.15, low, 0, 0, () => box(stone, color, 0, 0.04, 0, w * 0.5, 0.12, t), 0)
          face = low * 0.7
          // The broken top lies in the grass.
          frame(0.25, -0.12, 0.55, 0.6, () => box(stone, color, 0, 0.05, 0, w * 0.9, 0.1 + 0.02, h * 0.36), 0)
        } else {
          box(stone, color, 0, (h - 0.3) / 2, 0, w * 0.82, h - 0.3, t)
          put(pyramid, stone, color, 0, h - 0.15, 0, w * 0.58, 0.3, t * 0.72)
        }
        const [u, vv, uw, vh] = cells('stele' + (n % 6))
        put(quad, ink, 0xd8d0c0, 0, face / 2 + 0.06, t / 2 + 0.005, w * 0.74, face * 0.86, 1, null, [u + uw * 0.05, vv, uw * 0.9, vh])
      }, g.tilt)
      // Incense sticks and paper money for a few graves.
      if (n % 3 === 0) {
        box(stone, 0x3b3631, 0, 0.21, 0.42, 0.22, 0.06, 0.14)
        for (let k = 0; k < 3; k++) {
          const x = -0.05 + k * 0.05
          pipe(plain, 0x8b2a1c, v(x, 0.22, 0.42), v(x + (random() - 0.5) * 0.06, 0.48, 0.42 + (random() - 0.5) * 0.04), 0.006, 4)
          box(lit, 0xff5a20, x, 0.49, 0.42, 0.012, 0.016, 0.012)
        }
      }
    })
    // Mound with grave paper pinned under stones.
    put(half, mats.ground, 0x7d7462, g.x, -0.05, g.z - 1.55, 0.95, 0.77, 1.2)
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * PI * 2 + random() * 0.3
      rock(g.x + Math.cos(a) * 0.98, 0.02, g.z - 1.55 + Math.sin(a) * 1.22, 0.09 + random() * 0.06)
    }
    if (n % 2 === 0) {
      for (let k = 0; k < 3; k++) {
        const x = g.x + (random() - 0.5) * 0.9, z = g.z - 1.55 + (random() - 0.5) * 1.2
        put(quad, cloth, [0xd9c26a, 0xe8e2d0, 0xb8483a][k], x, 0.74 - Math.hypot(x - g.x, (z - g.z + 1.55) * 0.8) * 0.45, z, 0.16, 0.24, 1, flat(random() * 3))
      }
    }
  })
  // Paper money scattered by the wind.
  for (let i = 0; i < (mobile ? 140 : 320); i++) {
    const x = (random() - 0.5) * 70, z = 6 + random() * 55
    if (Math.abs(x) < 3.4 && z < 24.5) continue
    if (x > 21.6 && x < 27.4 && z < 22.5) continue
    put(quad, cloth, random() > 0.35 ? 0xcfc29a : 0xeee8d8, x, 0.012 + random() * 0.01, z, 0.09, 0.15, 1, flat(random() * 6))
  }

  // Dead trees with tapered, twisting limbs.
  const bark = 0x3d352d
  map.trees.forEach(([x, z], n) => {
    const r = seeded(300 + n)
    const grow = (from, heading, length, radius, depth) => {
      let p = from.clone()
      const d = heading.clone()
      for (let s = 0; s < 3; s++) {
        d.x += (r() - 0.5) * 0.55
        d.z += (r() - 0.5) * 0.55
        d.y += depth === 3 ? 0.15 : -0.02
        d.normalize()
        const next = p.clone().addScaledVector(d, length / 3)
        limb(wood, bark, p, next, radius)
        p = next
        radius *= 0.78
      }
      if (!depth) return
      const kids = 2 + (r() < 0.45 ? 1 : 0)
      for (let k = 0; k < kids; k++) {
        const heading2 = d.clone().add(v((r() - 0.5) * 1.8, r() * 0.5 - 0.05, (r() - 0.5) * 1.8)).normalize()
        grow(p, heading2, length * (0.55 + r() * 0.25), radius * 0.95, depth - 1)
      }
    }
    grow(v(x, -0.3, z), v((r() - 0.5) * 0.2, 1, (r() - 0.5) * 0.2), 3.6 + r(), 0.36, 3)
    for (let k = 0; k < 4; k++) {
      const a = k * PI / 2 + r()
      limb(wood, bark, v(x, 0.35, z), v(x + Math.cos(a) * 1.1, -0.15, z + Math.sin(a) * 1.1), 0.16)
    }
    // A frayed noose and a strip of funeral cloth.
    if (n === 1 || n === 4) {
      const hx = x + 1.2, hz = z + 0.3
      pipe(plain, 0x6b5a3e, v(hx, 4.3, hz), v(hx, 2.7, hz), 0.018, 5)
      put(ring, plain, 0x6b5a3e, hx, 2.55, hz, 0.15, 0.2, 0.15, turn(0, 0, PI / 2))
    }
    if (n === 0 || n === 6) {
      // Weathered and torn, so it doesn't glare in the moonlight.
      put(quad, cloth, 0x8f8a78, x - 0.9, 3.55, z + 0.2, 0.2, 1.3, 1, turn(0, 0.5, 0.08))
      put(quad, cloth, 0x7a7564, x - 0.78, 3.75, z + 0.27, 0.13, 0.9, 1, turn(0, 0.62, -0.06))
    }
  })

  // The old bell tree right of the tomb road: a great gnarled trunk whose
  // long low branch holds the bronze bell (public/rite.js hangs and swings
  // it), red prayer ribbons, talismans and an incense burner with a candle.
  const hang = map.zombie?.bell
  if (hang?.tree) {
    const { x, z } = hang.tree
    const r = seeded(1717), old = 0x4a3f33
    let p = v(x, -0.4, z), radius = 0.66
    for (const next of [v(x + 0.12, 1.2, z - 0.06), v(x - 0.04, 2.4, z + 0.12), v(x - 0.2, 3.5, z + 0.22), v(x - 0.1, 4.6, z + 0.1)]) {
      limb(wood, old, p, next, radius)
      p = next
      radius *= 0.8
    }
    for (let k = 0; k < 7; k++) {
      const a = k / 7 * PI * 2 + r() * 0.5, reach = 1.4 + r() * 0.6
      limb(wood, old, v(x, 0.7, z), v(x + Math.cos(a) * reach * 0.55, 0.12, z + Math.sin(a) * reach * 0.55), 0.3)
      limb(wood, old, v(x + Math.cos(a) * reach * 0.55, 0.12, z + Math.sin(a) * reach * 0.55), v(x + Math.cos(a) * reach, -0.15, z + Math.sin(a) * reach), 0.16)
    }
    // The bell branch reaches over the road side and dips where the chain hangs.
    const arm = [v(x - 0.12, 3.25, z + 0.18), v(x - 0.75, 3.95, z + 0.95), v(hang.x + 0.05, hang.y + 1.47, hang.z - 0.05), v(hang.x - 0.55, hang.y + 1.62, hang.z + 0.75), v(hang.x - 1.1, hang.y + 2.05, hang.z + 1.2)]
    arm.slice(1).forEach((next, i) => limb(wood, old, arm[i], next, [0.3, 0.2, 0.15, 0.1][i]))
    // A worn rope collar where the chain is lashed on.
    put(ring, plain, 0x8a6a3a, hang.x, hang.y + 1.47, hang.z, 0.22, 0.22, 0.22, turn(0, -0.64, 0))
    // The crown: bare twisting limbs.
    const grow = (from, heading, length, rad, depth) => {
      let q0 = from.clone()
      const d = heading.clone()
      for (let s = 0; s < 3; s++) {
        d.x += (r() - 0.5) * 0.5
        d.z += (r() - 0.5) * 0.5
        d.y += 0.05
        d.normalize()
        const next = q0.clone().addScaledVector(d, length / 3)
        limb(wood, old, q0, next, rad)
        q0 = next
        rad *= 0.76
      }
      if (depth) for (let k = 0; k < 2 + (r() < 0.5 ? 1 : 0); k++) {
        grow(q0, d.clone().add(v((r() - 0.5) * 1.8, r() * 0.5, (r() - 0.5) * 1.8)).normalize(), length * 0.62, rad, depth - 1)
      }
    }
    grow(v(x - 0.1, 4.5, z + 0.1), v(0.5, 1, -0.3).normalize(), 3.2, 0.26, 2)
    grow(v(x - 0.15, 4.2, z + 0.15), v(-0.6, 0.8, -0.6).normalize(), 2.8, 0.22, 2)
    grow(v(x, 3.6, z), v(0.9, 0.6, 0.4).normalize(), 2.6, 0.2, 1)
    // Red prayer ribbons tied along the bell branch and the lower limbs.
    for (let k = 0; k < 9; k++) {
      const a = arm[1 + (k % 3)].clone().lerp(arm[2 + (k % 3)], r())
      const length = 0.55 + r() * 0.6
      put(quad, cloth, k % 4 ? 0xa3170f : 0xc9a640, a.x + (r() - 0.5) * 0.1, a.y - 0.12 - length / 2, a.z, 0.07, length, 1, turn(0, r() * PI, (r() - 0.5) * 0.12))
    }
    // Talismans pasted round the trunk, and a bronze incense burner with a candle.
    for (let k = 0; k < 4; k++) {
      const a = -1.5 + k * 0.42
      put(quad, ink, 0xffffff, x + Math.sin(a) * 0.56, 1.25 + (k % 2) * 0.32, z + Math.cos(a) * 0.56, 0.2, 0.52, 1, turn(0, a, (r() - 0.5) * 0.2), sub('talisman' + k, 0.3, 0.4))
    }
    const burner = v(x - 0.4, 0, z + 0.82)
    put(drum, stone, 0x6e6a62, burner.x, 0.2, burner.z, 0.36, 0.4, 0.36)
    put(drum, bronze, 0x5d4a2a, burner.x, 0.5, burner.z, 0.22, 0.22, 0.22)
    for (const s of [-1, 1]) put(ring, bronze, 0x5d4a2a, burner.x + s * 0.22, 0.6, burner.z, 0.06, 0.06, 0.06, turn(0, PI / 2, 0))
    for (let k = 0; k < 3; k++) {
      const ix = burner.x - 0.06 + k * 0.06
      pipe(plain, 0x8b2a1c, v(ix, 0.6, burner.z), v(ix + (r() - 0.5) * 0.05, 0.86, burner.z + (r() - 0.5) * 0.04), 0.006, 4)
      box(lit, 0xff5a20, ix, 0.87, burner.z, 0.012, 0.016, 0.012)
    }
    box(lit, 0xd8302a, burner.x + 0.27, 0.48, burner.z - 0.14, 0.05, 0.16, 0.05)
    extraLamps.push({ x: burner.x + 0.27, y: 0.6, z: burner.z - 0.14, kind: 'candle' })
  }

  // The memorial arch over the tomb road: 陰陽界.
  frame(0, 0, 25.6, 0, () => {
    for (const s of [-1, 1]) {
      box(stone, 0x8b867b, s * 4.3, 2.8, 0, 0.9, 5.6, 0.9)
      box(stone, 0x6e6a62, s * 4.3, 0.3, 0, 1.3, 0.6, 1.3)
      for (const f of [-1, 1]) {
        pipe(stone, 0x7a766d, v(s * 4.3, 0.85, f * 0.6 - 0.12 * f), v(s * 4.3, 0.85, f * 0.86), 0.36, 14)
        box(stone, 0x6e6a62, s * 4.3, 0.42, f * 0.72, 0.5, 0.24, 0.45)
      }
      box(stone, 0x6e6a62, s * 4.3, 5.68, 0, 1.05, 0.16, 1.05)
    }
    box(stone, 0x86817a, 0, 4.25, 0, 10.4, 0.44, 0.7)
    box(stone, 0x86817a, 0, 5.3, 0, 9.8, 0.36, 0.62)
    box(stone, 0x2a2520, 0, 4.78, 0, 3.4, 0.68, 0.52)
    for (const f of [-1, 1]) put(quad, ink, 0xffffff, 0, 4.78, f * 0.265, 3.2, 0.62, 1, f > 0 ? null : turn(0, PI, 0), cells('plaque'))
    // Tiled roof with flared eaves.
    for (const f of [-1, 1]) {
      frame(0, 5.85, f * 0.45, 0, () => box(plain, 0x2b2c2e, 0, 0, 0, 11.2, 0.12, 1.25), f * 0.42)
      for (let x = -5.4; x <= 5.4; x += 0.36) frame(x, 5.85, f * 0.47, 0, () => box(plain, 0x222326, 0, 0.07, 0, 0.12, 0.05, 1.25), f * 0.42)
    }
    box(plain, 0x26272a, 0, 6.12, 0, 11.4, 0.18, 0.2)
    for (const s of [-1, 1]) put(cubeGeo, plain, 0x26272a, s * 5.62, 6.24, 0, 0.5, 0.14, 0.18, turn(0, 0, s * 0.5))
    // Lantern strings.
    for (const s of [-1, 1]) {
      pipe(plain, 0x111111, v(s * 4.1, 4.03, 1.4), v(s * 4.1, 4.55, 1.4), 0.008, 4)
      pipe(wood, 0x3a2a1c, v(s * 4.1, 4.4, 0.35), v(s * 4.1, 4.4, 1.45), 0.03, 5)
    }
  })
  // Red paper lanterns, hung so the lamp positions sit inside them.
  for (const l of map.lamps.filter(l => l.kind === 'lantern')) {
    put(ball, lit, 0x9a1c12, l.x, l.y, l.z, 0.26, 0.32, 0.26)
    box(plain, 0x222222, l.x, l.y + 0.33, l.z, 0.16, 0.05, 0.16)
    box(plain, 0x222222, l.x, l.y - 0.33, l.z, 0.16, 0.05, 0.16)
    put(quad, glowInk, 0xff6a4a, l.x, l.y, l.z + 0.262, 0.22, 0.22, 1, null, cells('lantern'))
    pipe(cloth, 0xb3261b, v(l.x, l.y - 0.36, l.z), v(l.x, l.y - 0.7, l.z), 0.012, 4)
  }
  // Stone balustrades along the tomb road.
  for (const s of [-1, 1]) {
    const x = s * 3.3
    for (let z = 4.4; z <= 23.7; z += 1.6) {
      const broken = random() < 0.15
      box(stone, 0x8c877d, x, broken ? 0.3 : 0.45, z, 0.24, broken ? 0.6 : 0.9, 0.24)
      if (!broken) box(stone, 0x7a766e, x, 0.94, z, 0.28, 0.08, 0.28)
    }
    box(stone, 0x7f7a71, x, 0.82, 14, 0.16, 0.1, 19.4)
    box(stone, 0x7f7a71, x, 0.12, 14, 0.3, 0.24, 19.6)
    for (let z = 5.2; z < 23.6; z += 1.6) box(stone, 0x726e66, x, 0.48, z, 0.08, 0.5, 1.1)
  }
  // Roadside shrine with a stone lantern in front.
  frame(-31, 0, 30, PI / 2, () => {
    box(stone, 0x6f6a61, 0, 0.15, 0, 2.6, 0.3, 3.1)
    box(stone, 0x8a8478, -1.2, 1.25, 0, 0.18, 1.9, 2.9)
    box(stone, 0x8a8478, 1.2, 1.25, 0, 0.18, 1.9, 2.9)
    box(stone, 0x8a8478, 0, 1.25, -1.35, 2.4, 1.9, 0.2)
    box(plain, 0x5b1712, 0, 2.28, 0.1, 2.9, 0.16, 3.2)
    for (const s of [-1, 1]) frame(s * 0.75, 2.5, 0.1, PI / 2, () => box(plain, 0x29292b, 0, 0, 0, 3.4, 0.1, 1.7), s * 0.42)
    box(plain, 0x29292b, 0, 2.86, 0.1, 0.16, 0.12, 3.4)
    box(wood, 0x3a2418, 0, 0.62, -0.7, 1.5, 0.64, 0.8)
    // The small god inside, face eaten away.
    box(stone, 0x5c5850, 0, 1.15, -0.95, 0.5, 0.46, 0.38)
    put(ball, stone, 0x5c5850, 0, 1.5, -0.95, 0.16, 0.2, 0.15)
    for (let k = 0; k < 5; k++) {
      const x = -0.5 + k * 0.25
      pipe(plain, 0xb52418, v(x, 0.94, -0.45), v(x, 1.12, -0.45), 0.025, 6)
    }
    put(drum, bronze, 0x5a4a2a, 0, 1.0, -0.35, 0.16, 0.14, 0.16)
  })
  const candle = map.lamps.find(l => l.kind === 'candle' && l.y > -1)
  if (candle) {
    box(stone, 0x77736a, candle.x, 0.3, candle.z, 0.5, 0.6, 0.5)
    box(stone, 0x77736a, candle.x, 0.84, candle.z, 0.32, 0.3, 0.32)
    put(pyramid, stone, 0x5f5b55, candle.x, 1.12, candle.z, 0.4, 0.26, 0.4)
  }
  // The raiders' camp.
  frame(-29.5, 0, 51.5, 0.15, () => {
    for (const s of [-1, 1]) frame(s * 0.65, 0.95, 0, PI / 2, () => box(cloth, 0x5d5a33, 0, 0, 0, 3.2, 2.15, 0.06), -s * 0.6)
    box(cloth, 0x4a4729, 0, 1.92, 0, 0.12, 0.08, 3.3)
    for (const z of [-1.6, 1.6]) pipe(plain, 0x222222, v(0, 0, z), v(0, 1.9, z), 0.025, 5)
    box(plain, 0xd17a2a, 0.8, 0.05, 1.9, 0.6, 0.1, 0.9)
  })
  const crate = (x, z, w, d, h, color) => {
    box(wood, color, x, h / 2, z, w, h, d)
    box(plain, 0x2a2a2a, x, h - 0.08, z, w + 0.02, 0.05, d + 0.02)
    box(plain, 0x2a2a2a, x, 0.1, z, w + 0.02, 0.05, d + 0.02)
  }
  for (const c of map.boxes.filter(c => c.kind === 'crate')) crate(c.x, c.z, c.w, c.d, c.h, 0x7a6748)
  for (const g of map.boxes.filter(c => c.kind === 'generator')) {
    box(plain, 0xb8761f, g.x, 0.65, g.z, g.w, 1.0, g.d)
    box(plain, 0x222222, g.x, 0.08, g.z, g.w + 0.1, 0.16, g.d + 0.1)
    box(plain, 0x333333, g.x + 0.4, 1.18, g.z, 0.4, 0.06, 0.6)
    pipe(plain, 0x111111, v(g.x - 0.8, 0.4, g.z), v(-19.5, 0.02, 57.6), 0.02, 4)
  }
  const work = map.lamps.find(l => l.kind === 'worklight')
  if (work) {
    for (let k = 0; k < 3; k++) {
      const a = k * PI * 2 / 3
      pipe(plain, 0x2a2a2a, v(work.x, work.y - 0.2, work.z), v(work.x + Math.cos(a) * 0.7, 0, work.z + Math.sin(a) * 0.7), 0.025, 5)
    }
    frame(work.x, work.y, work.z, -2.4, () => {
      box(plain, 0x1c1c1c, 0, 0, 0, 0.5, 0.36, 0.18)
      box(lit, 0xf4f8ff, 0, 0, -0.095, 0.44, 0.3, 0.01)
    }, -0.25)
  }
  // Table, tools and a rope coil by the tent.
  box(wood, 0x5c4630, -25.5, 0.74, 55.2, 1.4, 0.06, 0.8)
  for (const [dx, dz] of [[-0.6, -0.32], [0.6, -0.32], [-0.6, 0.32], [0.6, 0.32]]) box(plain, 0x2b2b2b, -25.5 + dx, 0.37, 55.2 + dz, 0.04, 0.74, 0.04)
  put(quad, cloth, 0xd8c9a0, -25.6, 0.78, 55.2, 0.7, 0.5, 1, flat(0.3))
  for (const [x, z, a] of [[-23.8, 54.2, 0.3], [-24.2, 54.6, -0.2]]) {
    pipe(wood, 0x6b5030, v(x, 0, z), v(x + Math.sin(a) * 0.3, 1.15, z + 0.2), 0.025, 5)
  }
  put(ring, plain, 0x8b7550, -27.4, 0.06, 54.8, 0.28, 0.22, 0.28, turn(PI / 2, 0, 0))

  // Helipad: painted mark and four flares.
  const pad = map.zombie.heli
  put(quad, ink, 0xffffff, pad.x, 0.025, pad.z, 8.6, 8.6, 1, flat(0), cells('pad'))
  for (let k = 0; k < 4; k++) {
    const a = k * PI / 2 + PI / 4
    const x = pad.x + Math.cos(a) * 4.9, z = pad.z + Math.sin(a) * 4.9
    box(plain, 0x9a2018, x, 0.04, z, 0.08, 0.08, 0.3)
    extraLamps.push({ x, y: 0.12, z, kind: 'flare' })
  }

  // Old graveyard wall around everything, with gaps where it has fallen.
  for (let i = 0; i < 3; i++) {
    const along = i === 2
    const length = along ? 73 : 58, mid0 = along ? 0 : 33
    for (let t = -length / 2; t < length / 2; t += 2.4) {
      if (random() < 0.12) continue
      const h = 0.9 + random() * 0.5
      const x = along ? t + 1.2 : (i ? 36.4 : -36.4), z = along ? 62.4 : mid0 + t + 1.2
      box(stone, 0x6d675c, x, h / 2, z, along ? 2.36 : 0.5, h, along ? 0.5 : 2.36)
      box(stone, 0x58534b, x, h + 0.05, z, along ? 2.4 : 0.6, 0.1, along ? 0.6 : 2.4)
    }
  }
  // Boulders where the sinkhole collapsed.
  for (const r of map.boxes.filter(c => c.kind === 'rubble' && !c.y)) {
    rock(r.x, r.h * 0.4, r.z, Math.max(r.w, r.d) * 0.55, 0x6f685d, r.h / Math.max(r.w, r.d) * 1.6)
    for (let k = 0; k < 4; k++) rock(r.x + (random() - 0.5) * r.w, 0.1, r.z + (random() - 0.5) * r.d, 0.25 + random() * 0.2)
  }
  for (let z = 5; z < 22; z += 1.3) {
    for (const x of [22.3, 26.7]) rock(x + (random() - 0.5) * 0.4, map.cells.floor[(Math.floor(z) - map.cells.z0) * map.cells.w + Math.floor(x) - map.cells.x0] + 0.1, z, 0.25 + random() * 0.25, 0x5f584e)
  }
  // Boulders along the foot of the cliff.
  for (let x = -35; x < 35; x += 1.7 + random() * 2) {
    if (Math.abs(x) < 4.5 || (x > 20.5 && x < 28.5)) continue
    rock(x, 0.15, 3.9, 0.3 + random() * 0.3, 0x5d564c)
  }
  // Roots and vines hanging over the cliff.
  for (let x = -35; x < 35; x += 0.9 + random() * 1.6) {
    const len = 1 + random() * 4
    pipe(wood, 0x2b2620, v(x, 9.05, 4.02), v(x + (random() - 0.5) * 0.4, 9 - len, 4.04), 0.02 + random() * 0.03, 4)
  }

  // ---------- Tomb ----------
  setLevel(B)
  // Entrance: carved jambs, lintel and the smashed stone doors.
  for (const j of map.boxes.filter(c => c.kind === 'jamb')) {
    box(stone, 0x86817a, j.x, B + j.h / 2, j.z, j.w, j.h, j.d)
    for (let y = B + 0.6; y < B + 4.6; y += 0.9) box(stone, 0x6b675f, j.x, y, j.z + 0.51, j.w * 0.7, 0.06, 0.02)
  }
  box(stone, 0x7a756d, 0, -1.3, 3.5, 6, 0.6, 1.1)
  box(stone, 0x5d5953, 0, -1.65, 3.5, 6.2, 0.12, 1.2)
  for (let x = -1.8; x <= 1.8; x += 0.6) put(pebble, bronze, 0x6b5a2e, x, -1.3, 4.07, 0.07, 0.07, 0.04)
  for (const s of [-1, 1]) {
    frame(s * 8.6, B, 3.55, s * 0.08, () => {
      box(stone, 0x6f6b63, 0, 1.6, 0, 1.6, 3.2, 0.25)
      for (let k = 0; k < 4; k++) for (let m = 0; m < 3; m++) put(pebble, bronze, 0x4a4030, -0.5 + m * 0.5, 0.6 + k * 0.7, -0.13, 0.05, 0.05, 0.03)
    }, 0.12)
  }
  // Pillars.
  for (const p of map.boxes.filter(c => c.kind === 'pillar')) {
    const top = B + p.h
    if (p.w <= 1) {
      box(stone, 0x7d786f, p.x, B + p.h / 2, p.z, p.w, p.h, p.d)
      box(stone, 0x67635c, p.x, B + 0.2, p.z, p.w + 0.24, 0.4, p.d + 0.24)
      box(stone, 0x67635c, p.x, top - 0.25, p.z, p.w + 0.2, 0.5, p.d + 0.2)
    } else {
      const king = p.z < -45
      box(stone, 0x5e5a54, p.x, B + 0.25, p.z, p.w, 0.5, p.d)
      pipe(lacquer, king ? 0x1d1a18 : 0x6e1712, v(p.x, B + 0.5, p.z), v(p.x, top - 0.6, p.z), 0.48, 16)
      for (const y of [B + 1.4, top - 1.6]) pipe(bronze, 0x8a6a2a, v(p.x, y, p.z), v(p.x, y + 0.12, p.z), 0.5, 16)
      box(wood, 0x4a2a1a, p.x, top - 0.45, p.z, p.w + 0.2, 0.3, p.d + 0.2)
      box(wood, 0x3b2216, p.x, top - 0.15, p.z, p.w + 0.6, 0.3, p.d + 0.6)
      // Peeling paint near the floor.
      if (!king) for (let k = 0; k < 4; k++) box(plain, 0x3a2a22, p.x + Math.cos(k * 1.7) * 0.47, B + 0.9 + k * 0.4, p.z + Math.sin(k * 1.7) * 0.47, 0.05, 0.22, 0.12)
    }
  }
  // Beams under the hall and burial chamber ceilings.
  for (let z = -42.5; z <= -25; z += 4.4) box(wood, 0x3b2418, 0, B + 5.62, z, 40, 0.38, 0.42)
  for (const x of [-13, -5, 5, 13]) box(wood, 0x341f15, x, B + 5.3, -34, 0.36, 0.3, 20)
  for (let z = -60; z <= -49; z += 3.6) box(wood, 0x2a1812, 0, B + 6.1, z, 30, 0.4, 0.44)
  // Guardian beasts at the entrance.
  for (const g of map.boxes.filter(c => c.kind === 'guardian')) {
    frame(g.x, B, g.z, PI, () => {
      box(stone, 0x6b675f, 0, 0.35, 0, 1.1, 0.7, 1.1)
      box(stone, 0x77726a, 0, 1.05, 0.1, 0.7, 0.75, 0.9)
      put(ball, stone, 0x77726a, 0, 1.55, -0.28, 0.34, 0.34, 0.36)
      box(stone, 0x6f6a62, 0, 1.47, -0.6, 0.3, 0.22, 0.32)
      for (const s of [-1, 1]) {
        put(pyramid, stone, 0x5c5850, s * 0.18, 1.92, -0.2, 0.1, 0.36, 0.1)
        box(stone, 0x6f6a62, s * 0.22, 0.88, -0.32, 0.18, 0.4, 0.2)
        box(lit, 0x2a0805, s * 0.13, 1.6, -0.58, 0.07, 0.05, 0.02)
      }
      put(ball, stone, 0x5c5850, 0, 1.4, 0.55, 0.12, 0.3, 0.12)
    })
  }
  // Coffins. Lids on the coffins that ghouls burst out of are separate meshes.
  const ghoulKeys = new Set(map.zombie.ghouls.map(s => s.x + ',' + s.z))
  const lids = new Map()
  const lidMaterial = new T.MeshPhongMaterial({ map: grain.map, color: 0x2a1410, shininess: 60, specular: 0x121110 })
  function coffin(c, n) {
    const longX = c.w > c.d, length = Math.max(c.w, c.d), width = Math.min(c.w, c.d)
    const yaw = longX ? PI / 2 : 0
    const tint = [0x3a1a14, 0x22140f, 0x4a2116][n % 3]
    const base = c.y ?? B
    frame(c.x, base, c.z, yaw + (n % 2 ? PI : 0), () => {
      const body = c.h - 0.16
      // Chinese coffin: wider and taller at the head.
      box(lacquer, tint, 0, body / 2, 0, width * 0.9, body, length * 0.94)
      box(lacquer, tint, 0, body * 0.55, -length * 0.47, width * 0.98, body * 1.1, 0.1)
      box(plain, 0x7a5a24, 0, body * 0.55, -length * 0.52, width * 0.5, body * 0.5, 0.02)
      box(plain, 0x111111, 0, 0.04, 0, width * 0.95, 0.08, length * 0.98)
      const key = c.x + ',' + c.z
      if (ghoulKeys.has(key)) return
      const ajar = n % 4 === 1
      frame(ajar ? width * 0.25 : 0, body, ajar ? 0.2 : 0, ajar ? 0.25 : 0, () => {
        box(lacquer, tint, 0, 0.08, 0, width * 1.02, 0.16, length)
        box(lacquer, tint, 0, 0.18, 0, width * 0.7, 0.06, length * 0.96)
      })
      if (n % 3 === 0) put(quad, ink, 0xffffff, 0, body + 0.215, 0.1, 0.12, 0.34, 1, flat(0.2), sub('talisman' + (n % 4), 0.3, 0.4))
    })
    const key = c.x + ',' + c.z
    if (ghoulKeys.has(key)) {
      const lid = new T.Group()
      const slab = new T.Mesh(new T.BoxGeometry(width * 1.02, 0.16, length), lidMaterial)
      const ridge = new T.Mesh(new T.BoxGeometry(width * 0.7, 0.06, length * 0.96), lidMaterial)
      ridge.position.y = 0.11
      lid.add(slab, ridge)
      lid.position.set(c.x, base + c.h - 0.08, c.z)
      lid.rotation.y = yaw
      group.add(lid)
      movers.push(lid)
      lids.set(key, { lid, x: c.x, z: c.z, y: base + c.h - 0.08, yaw, rest: lid.position.clone() })
    }
  }
  map.boxes.filter(c => c.kind === 'coffin').forEach(coffin)
  // Bronze ding with burnt-out incense.
  for (const c of map.boxes.filter(c => c.kind === 'cauldron')) {
    for (let k = 0; k < 3; k++) {
      const a = k * PI * 2 / 3
      pipe(bronze, 0x2f4a38, v(c.x + Math.cos(a) * 0.45, B, c.z + Math.sin(a) * 0.45), v(c.x + Math.cos(a) * 0.4, B + 0.55, c.z + Math.sin(a) * 0.4), 0.08, 8)
    }
    put(half, bronze, 0x355a45, c.x, B + 0.95, c.z, 0.72, 0.45, 0.72, bowl)
    pipe(bronze, 0x3c6550, v(c.x, B + 0.9, c.z), v(c.x, B + 1.1, c.z), 0.74, 18)
    for (const s of [-1, 1]) put(ring, bronze, 0x2f4a38, c.x + s * 0.55, B + 1.25, c.z, 0.16, 0.16, 0.16, turn(0, 0, 0))
    pipe(lit, 0x5a1a08, v(c.x, B + 1.1, c.z), v(c.x, B + 1.115, c.z), 0.68, 18)
    extraLamps.push({ x: c.x, y: B + 1.3, z: c.z, kind: 'big' })
    for (let k = 0; k < 9; k++) pipe(plain, 0x7b2a1a, v(c.x + (random() - 0.5) * 0.8, B + 1.1, c.z + (random() - 0.5) * 0.8), v(c.x + (random() - 0.5) * 0.9, B + 1.4, c.z + (random() - 0.5) * 0.9), 0.008, 4)
  }
  // Stone officials with worn faces.
  for (const s of map.boxes.filter(c => c.kind === 'statue')) {
    frame(s.x, B, s.z, 0, () => {
      box(stone, 0x5f5b54, 0, 0.2, 0, 1, 0.4, 1)
      put(drum, stone, 0x8a857c, 0, 1.0, 0, 0.36, 1.2, 0.3)
      box(stone, 0x8a857c, 0, 1.75, 0, 0.62, 0.4, 0.4)
      put(ball, stone, 0x8a857c, 0, 2.08, 0, 0.17, 0.21, 0.18)
      box(stone, 0x6f6a62, 0, 2.3, 0, 0.32, 0.1, 0.3)
      box(stone, 0x7a756c, 0, 1.45, 0.3, 0.12, 0.62, 0.06)
      for (const f of [-1, 1]) box(stone, 0x7f7a71, f * 0.2, 1.4, 0.22, 0.16, 0.18, 0.2)
    })
  }
  // Dais, the king's sarcophagus, the altar and the great lamps.
  const dais = map.boxes.find(c => c.kind === 'dais')
  if (dais) {
    box(stone, 0x6a655c, dais.x, B + dais.h / 2, dais.z, dais.w, dais.h, dais.d)
    box(stone, 0x57534c, dais.x, B + dais.h - 0.03, dais.z, dais.w + 0.1, 0.06, dais.d + 0.1)
    for (let x = -5.5; x <= 5.5; x += 1.1) box(stone, 0x4c4842, dais.x + x, B + dais.h * 0.5, dais.z + dais.d / 2 + 0.01, 0.9, 0.22, 0.02)
  }
  const sarcophagus = map.boxes.find(c => c.kind === 'sarcophagus')
  let king = null
  if (sarcophagus) {
    const s = sarcophagus, base = s.y, h = s.h - 0.2
    box(lacquer, 0x15100e, s.x, base + h / 2, s.z, s.w, h, s.d)
    box(plain, 0x8f6a22, s.x, base + h - 0.05, s.z, s.w + 0.04, 0.06, s.d + 0.04)
    box(plain, 0x8f6a22, s.x, base + 0.08, s.z, s.w + 0.06, 0.12, s.d + 0.06)
    put(quad, ink, 0xffffff, s.x, base + h * 0.5, s.z + s.d / 2 + 0.01, 0.22, 0.6, 1, null, sub('talisman1', 0.3, 0.4))
    // Movable lid, chains and talismans.
    const lid = new T.Group()
    const lidMat = new T.MeshPhongMaterial({ map: grain.map, color: 0x17110f, shininess: 70, specular: 0x161412 })
    const gold = new T.MeshPhongMaterial({ color: 0xa47a2a, shininess: 60, specular: 0xffd27a })
    const slab = new T.Mesh(new T.BoxGeometry(s.w + 0.1, 0.22, s.d + 0.1), lidMat)
    const crown = new T.Mesh(new T.BoxGeometry(s.w * 0.7, 0.12, s.d * 0.92), lidMat)
    crown.position.y = 0.17
    const band = new T.Mesh(new T.BoxGeometry(s.w + 0.12, 0.05, s.d + 0.12), gold)
    band.position.y = -0.06
    lid.add(slab, crown, band)
    const paperMat = new T.MeshLambertMaterial({ map: atlas.map, side: T.DoubleSide, alphaTest: 0.3 })
    const talismans = []
    for (let k = 0; k < 7; k++) {
      const g = new T.PlaneGeometry(0.16, 0.42)
      const [u, vv, uw, vh] = sub('talisman' + (k % 4), 0.3, 0.4)
      const uvs = g.attributes.uv
      for (let i = 0; i < uvs.count; i++) uvs.setXY(i, u + uvs.getX(i) * uw, vv + uvs.getY(i) * vh)
      const paper = new T.Mesh(g, paperMat)
      paper.rotation.set(-PI / 2, 0, (random() - 0.5) * 0.6)
      paper.position.set((random() - 0.5) * 1.6, 0.24, -1.7 + k * 0.56)
      lid.add(paper)
      talismans.push(paper)
    }
    lid.position.set(s.x, base + h + 0.11, s.z)
    group.add(lid)
    const chainMat = new T.MeshPhongMaterial({ color: 0x3a3633, shininess: 40, specular: 0x666055 })
    const linkGeo = new T.TorusGeometry(0.06, 0.016, 5, 10)
    const chains = new T.Group()
    for (const z of [-1.2, 0, 1.2]) {
      // Down one side, over the lid and down the other side.
      const path = [], side = s.w / 2 + 0.07, crest = base + h + 0.37
      for (let y = base + 0.15; y < base + h + 0.2; y += 0.12) path.push([-side, y, 0])
      for (let x = -side; x <= side; x += 0.12) path.push([x, Math.abs(x) < s.w * 0.36 ? crest : base + h + 0.26, 1])
      for (let y = base + h + 0.2; y > base + 0.15; y -= 0.12) path.push([side, y, 0])
      path.forEach(([x, y, across], k) => {
        const link = new T.Mesh(linkGeo, chainMat)
        link.position.set(s.x + x, y, s.z + z)
        if (across) link.rotation.set(k % 2 ? PI / 2 : 0, 0, 0)
        else link.rotation.set(PI / 2, k % 2 ? PI / 2 : 0, 0, 'YXZ')
        chains.add(link)
      })
    }
    group.add(chains)
    movers.push(lid, chains)
    king = { lid, chains, talismans, rest: lid.position.clone(), top: base + h }
  }
  for (const a of map.boxes.filter(c => c.kind === 'altar')) {
    box(stone, 0x6d685f, a.x, B + 0.1, a.z, 1, 0.2, 1)
    put(drum, stone, 0x7a756c, a.x, B + 0.6, a.z, 0.32, 0.8, 0.32)
    put(half, stone, 0x857f75, a.x, B + 1.02, a.z, 0.42, 0.14, 0.42, bowl)
    for (let k = 0; k < 8; k++) {
      const ang = k * PI / 4
      put(ball, stone, 0x8b857a, a.x + Math.cos(ang) * 0.36, B + 1.05, a.z + Math.sin(ang) * 0.36, 0.13, 0.06, 0.2, turn(0, -ang, 0))
    }
  }
  for (const l of map.boxes.filter(c => c.kind === 'lampstand')) {
    put(drum, bronze, 0x4a3a1c, l.x, B + 0.08, l.z, 0.34, 0.16, 0.34)
    pipe(bronze, 0x5c4824, v(l.x, B, l.z), v(l.x, B + 1.95, l.z), 0.07, 10)
    for (const y of [B + 0.7, B + 1.4]) put(ring, bronze, 0x6a5428, l.x, y, l.z, 0.12, 0.12, 0.12, turn(PI / 2, 0, 0))
    put(half, bronze, 0x6a5428, l.x, B + 2.12, l.z, 0.3, 0.16, 0.3, bowl)
  }
  // Lamp fittings for wall sconces, floor stands, pillar brackets and candles.
  const { w: W, x0: X0, z0: Z0, floor } = map.cells
  const solidAt = (x, z) => Number.isNaN(floor[Math.floor(z - Z0) * W + Math.floor(x - X0)])
  for (const l of map.lamps) {
    if (l.kind === 'wall') {
      const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dz]) => solidAt(l.x + dx * 0.5, l.z + dz * 0.5)) ?? [1, 0]
      const wx = l.x + side[0] * 0.3, wz = l.z + side[1] * 0.3
      box(bronze, 0x3c3020, wx, l.y - 0.18, wz, side[0] ? 0.04 : 0.16, 0.4, side[1] ? 0.04 : 0.16)
      pipe(bronze, 0x4a3a20, v(wx, l.y - 0.25, wz), v(l.x, l.y - 0.1, l.z), 0.025, 5)
      put(half, bronze, 0x5a4626, l.x, l.y - 0.02, l.z, 0.13, 0.1, 0.13, bowl)
    } else if (l.kind === 'stand' || (l.kind === 'candle' && l.y < -1)) {
      const base = B
      pipe(plain, 0x26221d, v(l.x, base, l.z), v(l.x, l.y - 0.08, l.z), l.kind === 'stand' ? 0.04 : 0.025, 6)
      for (let k = 0; k < 3; k++) {
        const a = k * PI * 2 / 3
        pipe(plain, 0x26221d, v(l.x, base + 0.25, l.z), v(l.x + Math.cos(a) * 0.25, base, l.z + Math.sin(a) * 0.25), 0.02, 4)
      }
      if (l.kind === 'stand') put(half, bronze, 0x5a4626, l.x, l.y - 0.02, l.z, 0.18, 0.12, 0.18, bowl)
      else {
        box(plain, 0x26221d, l.x, l.y - 0.09, l.z, 0.3, 0.02, 0.3)
        for (let k = 0; k < 4; k++) pipe(plain, 0xe8dcc0, v(l.x + (k % 2 - 0.5) * 0.14, l.y - 0.08, l.z + ((k >> 1) - 0.5) * 0.14), v(l.x + (k % 2 - 0.5) * 0.14, l.y - 0.08 + 0.06 + k * 0.03, l.z + ((k >> 1) - 0.5) * 0.14), 0.025, 6)
      }
    } else if (l.kind === 'pillar') {
      box(bronze, 0x3c3020, l.x, l.y - 0.2, l.z - 0.08, 0.12, 0.3, 0.2)
      put(half, bronze, 0x5a4626, l.x, l.y - 0.02, l.z, 0.15, 0.1, 0.15, bowl)
    }
  }
  // Chest of gold, burial urns and the pit fence.
  for (const c of map.boxes.filter(c => c.kind === 'chest')) {
    box(wood, 0x4a2c18, c.x, B + 0.3, c.z, c.w, 0.6, c.d)
    for (const s of [-1, 1]) box(bronze, 0x8a6a2a, c.x + s * (c.w / 2 - 0.12), B + 0.3, c.z, 0.06, 0.62, c.d + 0.02)
    frame(c.x, B + 0.6, c.z + c.d / 2, 0, () => box(wood, 0x4a2c18, 0, 0.35, -0.04, c.w, 0.7, 0.08), 0.35)
    for (let k = 0; k < 14; k++) put(pebble, bronze, 0xd8a838, c.x + (random() - 0.5) * 1.1, B + 0.6 + random() * 0.12, c.z + (random() - 0.5) * 0.6, 0.09, 0.05, 0.14, turn(0, random() * 3, 0))
  }
  for (const u of map.boxes.filter(c => c.kind === 'urn')) {
    const tint = [0x5a3a24, 0x4f6a5a, 0x6b4a2a][Math.abs(Math.round(u.x * 7 + u.z)) % 3]
    put(ball, bronze, tint, u.x, B + 0.45, u.z, 0.33, 0.45, 0.33)
    pipe(bronze, tint, v(u.x, B + 0.8, u.z), v(u.x, B + 0.92, u.z), 0.17, 12)
    put(half, bronze, 0x2a2420, u.x, B + 0.92, u.z, 0.2, 0.08, 0.2)
    put(quad, cloth, 0x9a1f15, u.x, B + 0.86, u.z + 0.18, 0.22, 0.14, 1)
  }
  for (const f of map.boxes.filter(c => c.kind === 'fence')) {
    const along = f.w > f.d
    const n = Math.round(Math.max(f.w, f.d) / 0.7)
    for (let k = 0; k <= n; k++) {
      const t = -0.5 + k / n
      const x = f.x + (along ? t * f.w : 0), z = f.z + (along ? 0 : t * f.d)
      box(wood, 0x3a2c20, x, B + 0.42, z, 0.09, 0.84, 0.09)
      if (k % 3 === 0) {
        put(pebble, plain, 0xd8cfb8, x, B + 0.92, z, 0.1, 0.11, 0.12)
        box(plain, 0x111111, x, B + 0.92, z + (along ? 0.1 : 0), 0.08, 0.03, 0.02)
      }
    }
    box(wood, 0x43342a, f.x, B + 0.62, f.z, along ? f.w : 0.06, 0.07, along ? 0.06 : f.d)
    box(wood, 0x43342a, f.x, B + 0.3, f.z, along ? f.w : 0.06, 0.07, along ? 0.06 : f.d)
  }
  // Bones: skulls and long bones in the pit, along the bone gallery and by dead raiders.
  const skull = (x, y, z, yaw = random() * 6) => {
    frame(x, y, z, yaw, () => {
      put(pebble, plain, 0xd6ccb4, 0, 0.1, 0, 0.1, 0.1, 0.12)
      box(plain, 0xc9bea6, 0, 0.03, -0.06, 0.1, 0.05, 0.08)
      for (const s of [-1, 1]) box(plain, 0x0c0a08, s * 0.035, 0.11, -0.105, 0.035, 0.03, 0.02)
    })
  }
  const bone = (x, y, z, length = 0.4) => {
    const a = random() * PI
    const dx = Math.cos(a) * length / 2, dz = Math.sin(a) * length / 2
    pipe(plain, 0xcfc3a8, v(x - dx, y + 0.03, z - dz), v(x + dx, y + 0.03 + random() * 0.05, z + dz), 0.022, 5)
    put(pebble, plain, 0xd8cdb2, x - dx, y + 0.03, z - dz, 0.035, 0.03, 0.035)
    put(pebble, plain, 0xd8cdb2, x + dx, y + 0.04, z + dz, 0.035, 0.03, 0.035)
  }
  for (let k = 0; k < (mobile ? 30 : 60); k++) {
    const x = -9 + (random() - 0.5) * 3.6, z = -16.5 + (random() - 0.5) * 3.6
    if (k % 4 === 0) skull(x, B + random() * 0.1, z)
    else bone(x, B + random() * 0.12, z)
  }
  for (let z = -56; z < -11; z += 0.7 + random()) {
    for (const x of [-28.6, -25.4]) {
      if (random() < 0.35) skull(x + (random() - 0.5) * 0.3, B, z)
      else bone(x, B, z, 0.3 + random() * 0.2)
    }
  }
  for (let z = -54; z < -12; z += 3.2) {
    for (const s of [-1, 1]) {
      const x = -27 + s * 1.82
      box(wood, 0x2e241b, x, B + 1.35, z, 0.36, 0.05, 2)
      for (let k = 0; k < 5; k++) skull(x, B + 1.375, z - 0.8 + k * 0.4, s > 0 ? -PI / 2 : PI / 2)
    }
  }
  // Earlier raiders who never got out.
  for (const [x, z, yaw] of [[27.2, -16, 0.4], [-11, -19.5, 2.2], [3.2, -46.4, -0.6], [-27, -33, 1.2]]) {
    skull(x, B, z, yaw)
    for (let k = 0; k < 4; k++) bone(x + (random() - 0.5) * 0.9, B, z + (random() - 0.5) * 0.9)
    for (let k = 0; k < 4; k++) pipe(plain, 0xc8bca0, v(x + 0.25, B + 0.06, z - 0.1 + k * 0.08), v(x + 0.5, B + 0.06, z - 0.12 + k * 0.08), 0.015, 4)
    put(half, plain, 0x3c4030, x + 0.6, B, z - 0.4, 0.17, 0.12, 0.21)
    box(plain, 0x222222, x - 0.5, B + 0.05, z + 0.3, 0.12, 0.1, 0.2)
  }
  // Wall murals in the great hall.
  for (const [x, z, yaw] of [[-19.98, -38, PI / 2], [19.98, -30, -PI / 2]]) {
    frame(x, B + 2.6, z, yaw, () => put(quad, ink, 0xc8b89a, 0, 0, 0, 7, 1.75, 1, null, cells('mural')))
  }
  // Effigies stand along the side chamber wall; their heads can turn.
  const effigies = []
  const paperMat = new T.MeshLambertMaterial({ map: atlas.map, side: T.DoubleSide })
  const faceGeo = new T.PlaneGeometry(0.3, 0.34)
  {
    const [u, vv, uw, vh] = cells('effigy')
    const uvs = faceGeo.attributes.uv
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, u + uvs.getX(i) * uw, vv + uvs.getY(i) * vh)
  }
  for (const e of map.boxes.filter(c => c.kind === 'effigy')) {
    frame(e.x, B, e.z, PI, () => {
      put(pyramid, plain, 0x2a3f6b, 0, 0.55, 0, 0.4, 1.1, 0.32)
      box(plain, 0xb53a3a, 0, 1.08, 0, 0.34, 0.36, 0.24)
      for (const s of [-1, 1]) {
        frame(s * 0.22, 1.18, 0, 0, () => box(plain, 0x3f6fb7, 0, -0.22, 0, 0.09, 0.46, 0.09), s * 0.05)
        box(plain, 0xefe8da, s * 0.24, 0.72, 0, 0.07, 0.08, 0.07)
      }
      put(quad, ink, 0xffffff, 0, 0.62, 0.163, 0.3, 0.85, 1, null, cells('robe'))
      pipe(wood, 0x5a4630, v(0, 0, 0), v(0, 1.3, 0.05), 0.02, 4)
    })
    const head = new T.Group()
    const skullMesh = new T.Mesh(new T.SphereGeometry(0.17, 12, 9), new T.MeshLambertMaterial({ color: 0xefe8da }))
    skullMesh.scale.set(1, 1.08, 0.92)
    const face = new T.Mesh(faceGeo, paperMat)
    face.position.z = 0.158
    const hair = new T.Mesh(new T.SphereGeometry(0.175, 12, 6, 0, PI * 2, 0, PI * 0.45), new T.MeshLambertMaterial({ color: 0x111111 }))
    hair.position.y = 0.02
    head.add(skullMesh, face, hair)
    head.position.set(e.x, B + 1.45, e.z)
    head.rotation.y = PI
    group.add(head)
    movers.push(head)
    effigies.push({ head, x: e.x, z: e.z, rest: PI })
  }
  // Cobwebs in the corners of the side chambers and corridors.
  const webGeo = new T.PlaneGeometry(1, 1)
  {
    const p = webGeo.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, (p.getX(i) + 0.5) * (p.getY(i) + 0.5) * -0.35)
    webGeo.computeVertexNormals()
  }
  const webCanvas = document.createElement('canvas')
  webCanvas.width = webCanvas.height = 256
  {
    const c = webCanvas.getContext('2d')
    c.strokeStyle = '#ffffffb0'
    c.lineWidth = 1.2
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * PI / 2
      c.beginPath()
      c.moveTo(0, 256)
      c.lineTo(Math.sin(a) * 360, 256 - Math.cos(a) * 360)
      c.stroke()
    }
    for (let r = 26; r < 360; r *= 1.28) {
      c.beginPath()
      for (let k = 0; k <= 8; k++) {
        const a = (k / 8) * PI / 2, sag = k % 2 ? 0.9 : 1
        c.lineTo(Math.sin(a) * r * sag, 256 - Math.cos(a) * r * sag)
      }
      c.stroke()
    }
  }
  const webTex = new T.CanvasTexture(webCanvas)
  const webMat = new T.MeshLambertMaterial({ map: webTex, color: 0xd8d8cc, transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false })
  for (const room of map.zombie.rooms) {
    const ry = room.y ?? B
    for (const [cx, cz, yaw] of [[room.x0, room.z0, PI / 4], [room.x1, room.z0, -PI / 4], [room.x0, room.z1, 3 * PI / 4], [room.x1, room.z1, -3 * PI / 4]]) {
      if (random() < 0.4) continue
      const web = new T.Mesh(webGeo, webMat)
      const s = 0.9 + random() * 0.8
      web.scale.set(s * 1.4, s, 1)
      web.position.set(cx + Math.sin(yaw) * 0.4, ry + room.height - s * 0.45, cz + Math.cos(yaw) * 0.4)
      web.rotation.y = yaw
      group.add(web)
    }
  }
  // ---------- Basement Floor 2 (地下二層) ----------
  setLevel(B2)
  // Dark basalt altar dais and ornate lotus pedestal for the true pearl.
  const dais2 = map.boxes.find(c => c.kind === 'dais2')
  if (dais2) {
    box(stone, 0x454340, dais2.x, B2 + dais2.h / 2, dais2.z, dais2.w, dais2.h, dais2.d)
    box(stone, 0x363432, dais2.x, B2 + dais2.h - 0.03, dais2.z, dais2.w + 0.14, 0.06, dais2.d + 0.14)
    box(plain, 0x6b1e16, dais2.x, B2 + dais2.h + 0.005, dais2.z, dais2.w - 0.5, 0.015, dais2.d - 0.5)
  }
  for (const a of map.boxes.filter(c => c.kind === 'altar2')) {
    const base = a.y ?? B2 + 0.4
    box(stone, 0x3e4642, a.x, base + 0.12, a.z, 1.15, 0.24, 1.15)
    put(drum, stone, 0x495650, a.x, base + 0.64, a.z, 0.36, 0.82, 0.36)
    put(ring, bronze, 0x9b7a32, a.x, base + 0.45, a.z, 0.37, 0.37, 0.37, turn(PI / 2, 0, 0))
    put(ring, bronze, 0x9b7a32, a.x, base + 0.85, a.z, 0.37, 0.37, 0.37, turn(PI / 2, 0, 0))
    put(half, stone, 0x566860, a.x, base + 1.08, a.z, 0.48, 0.16, 0.48, bowl)
    for (let k = 0; k < 10; k++) {
      const ang = k * PI / 5
      put(ball, bronze, 0x8f7436, a.x + Math.cos(ang) * 0.42, base + 1.12, a.z + Math.sin(ang) * 0.42, 0.13, 0.07, 0.22, turn(0, -ang, 0))
    }
  }
  for (const p of map.boxes.filter(c => c.kind === 'pillar2')) {
    const top = B2 + p.h
    box(stone, 0x45423d, p.x, B2 + 0.28, p.z, p.w + 0.1, 0.56, p.d + 0.1)
    pipe(lacquer, 0x161414, v(p.x, B2 + 0.56, p.z), v(p.x, top - 0.56, p.z), 0.5, 16)
    for (const y of [B2 + 1.4, B2 + 3.2, top - 1.3]) pipe(bronze, 0x7c5e24, v(p.x, y, p.z), v(p.x, y + 0.12, p.z), 0.52, 16)
    box(wood, 0x351c14, p.x, top - 0.4, p.z, p.w + 0.24, 0.3, p.d + 0.24)
    box(wood, 0x26140e, p.x, top - 0.12, p.z, p.w + 0.65, 0.28, p.d + 0.65)
  }
  // Ceiling beams across B2.
  for (let z = -94; z <= -79; z += 3.8) box(wood, 0x221410, 0, B2 + 5.45, z, 26, 0.38, 0.42)
  for (const x of [-8.5, 8.5]) box(wood, 0x1e120e, x, B2 + 5.15, -86.5, 0.36, 0.3, 17)
  // Flanking tall bronze braziers beside the true pearl altar.
  for (const l of map.boxes.filter(c => c.kind === 'lampstand2')) {
    put(drum, bronze, 0x45351a, l.x, B2 + 0.1, l.z, 0.38, 0.2, 0.38)
    pipe(bronze, 0x574320, v(l.x, B2, l.z), v(l.x, B2 + 2.02, l.z), 0.08, 10)
    for (const y of [B2 + 0.7, B2 + 1.45]) put(ring, bronze, 0x6e5628, l.x, y, l.z, 0.13, 0.13, 0.13, turn(PI / 2, 0, 0))
    put(half, bronze, 0x6e5628, l.x, B2 + 2.2, l.z, 0.34, 0.18, 0.34, bowl)
  }
  // Stone sentinels lining the east and west walls of B2, watching the center.
  for (const s of map.boxes.filter(c => c.kind === 'statue2')) {
    frame(s.x, B2, s.z, s.x < 0 ? PI / 2 : -PI / 2, () => {
      box(stone, 0x4b4843, 0, 0.2, 0, 1, 0.4, 1)
      put(drum, stone, 0x6e6a62, 0, 1.0, 0, 0.36, 1.2, 0.3)
      box(stone, 0x6e6a62, 0, 1.75, 0, 0.62, 0.4, 0.4)
      put(ball, stone, 0x6e6a62, 0, 2.08, 0, 0.17, 0.21, 0.18)
      box(stone, 0x56524b, 0, 2.3, 0, 0.32, 0.1, 0.3)
      box(stone, 0x625e57, 0, 1.45, 0.3, 0.12, 0.62, 0.06)
    })
  }
  // Funeral mural behind the true pearl altar and bones in the dark corners.
  frame(0, B2 + 3.0, -94.96, 0, () => put(quad, ink, 0x9c8e78, 0, 0, 0, 10, 2.4, 1, null, cells('mural')))
  for (const [cx, cz] of [[-11.8, -79.2], [11.8, -79.2], [-11.8, -94.0], [11.8, -94.0]]) {
    for (let k = 0; k < 5; k++) {
      if (k % 2 === 0) skull(cx + (random() - 0.5) * 1.4, B2, cz + (random() - 0.5) * 1.2)
      else bone(cx + (random() - 0.5) * 1.4, B2, cz + (random() - 0.5) * 1.2, 0.35 + random() * 0.2)
    }
  }
  // Secret wall slab behind the sarcophagus (z = -61.1), hiding the stairs
  // down to B2 until all three masters die and the zombie king explodes.
  const b2EntryWall = new T.Group()
  {
    const slabMat = new T.MeshLambertMaterial({ map: mats.brick.map, normalMap: mats.brick.normalMap, color: 0x8f887d })
    const trimMat = new T.MeshLambertMaterial({ color: 0x3b3630 })
    const sealMat = new T.MeshLambertMaterial({ map: atlas.map, color: 0x9c281c, alphaTest: 0.3, side: T.DoubleSide })
    const slab = new T.Mesh(new T.BoxGeometry(4.2, 4.0, 0.36), slabMat)
    slab.position.set(0, 2.0, 0)
    b2EntryWall.add(slab)
    for (const y of [0.2, 3.85]) {
      const bar = new T.Mesh(new T.BoxGeometry(4.3, 0.22, 0.44), trimMat)
      bar.position.set(0, y, 0)
      b2EntryWall.add(bar)
    }
    const sigil = new T.Mesh(new T.PlaneGeometry(0.42, 1.15), sealMat)
    const [u, vv, uw, vh] = sub('talisman0', 0.3, 0.4)
    const uvs = sigil.geometry.attributes.uv
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, u + uvs.getX(i) * uw, vv + uvs.getY(i) * vh)
    sigil.position.set(0, 2.2, 0.2)
    b2EntryWall.add(sigil)
    b2EntryWall.position.set(0, B, -61.15)
    group.add(b2EntryWall)
    movers.push(b2EntryWall)
  }
  // Heavy iron-bound stone gate at the B2 threshold (z = -78), slamming shut
  // once the player enters B2 and grinding upward once all cursed NPCs fall.
  const b2Gate = new T.Group()
  {
    const gateMat = new T.MeshLambertMaterial({ map: grit.map, color: 0x3e3a36 })
    const ironMat = new T.MeshPhongMaterial({ color: 0x201d1b, shininess: 35, specular: 0x4c4438 })
    const studMat = new T.MeshPhongMaterial({ color: 0x7d5f26, shininess: 48, specular: 0xc9a04a })
    const slab = new T.Mesh(new T.BoxGeometry(4.2, 3.95, 0.42), gateMat)
    slab.position.set(0, 1.975, 0)
    b2Gate.add(slab)
    for (const y of [0.35, 1.35, 2.45, 3.55]) {
      const bar = new T.Mesh(new T.BoxGeometry(4.26, 0.18, 0.48), ironMat)
      bar.position.set(0, y, 0)
      b2Gate.add(bar)
      for (let x = -1.6; x <= 1.61; x += 0.64) {
        const stud = new T.Mesh(pebble, studMat)
        stud.scale.set(0.06, 0.06, 0.05)
        stud.position.set(x, y, -0.25)
        b2Gate.add(stud)
      }
    }
    for (const x of [-1.95, 0, 1.95]) {
      const stile = new T.Mesh(new T.BoxGeometry(0.2, 3.95, 0.48), ironMat)
      stile.position.set(x, 1.975, 0)
      b2Gate.add(stile)
    }
    b2Gate.position.set(0, B2 + 3.95, -78.0)
    group.add(b2Gate)
    movers.push(b2Gate)
  }
  // Blood writing over the corridor, hidden until someone comes close.
  // A faint glow keeps the warning legible beyond the flashlight.
  const writingMat = new T.MeshLambertMaterial({ map: atlas.map, emissive: 0x8a1a10, emissiveMap: atlas.map, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  const writingGeo = new T.PlaneGeometry(4, 1)
  {
    const [u, vv, uw, vh] = cells('blood')
    const uvs = writingGeo.attributes.uv
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, u + uvs.getX(i) * uw, vv + uvs.getY(i) * vh)
  }
  const writing = new T.Mesh(writingGeo, writingMat)
  writing.position.set(0, -1.72, -7.985)
  group.add(writing)
  movers.push(writing)
  setLevel(0)
  return { movers, extraLamps, lids, king, effigies, writing, atlas, b2EntryWall, b2Gate }
}
