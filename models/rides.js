import * as T from 'three'
import { parts, release, sides, PI } from './parts.js'
import { paperTexture } from './masters.js'

// How the three exorcists arrive: the monk's auspicious cloud, the Taoist's
// flying sword with its trail of light, and the ghost hunter's motorbike.
// Each ride is placed every frame by public/rite.js from crypt.arrival().
const { clamp, lerp } = T.MathUtils

function softTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.3, 'rgba(255,255,255,.5)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  return new T.CanvasTexture(c)
}

// 祥雲: billows of warm white over a golden underside, curled at the ends,
// with a soft glow around it.
export function createCloud() {
  const root = new T.Group()
  const soft = softTexture()
  const material = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x6a4a14, transparent: true, opacity: 1 })
  const b = parts(true)
  const puffs = [[0, 0, 0, 1.25], [0.62, -0.04, 0.12, 0.92], [-0.64, -0.02, -0.1, 0.95], [0.3, 0.08, -0.42, 0.8], [-0.28, 0.06, 0.44, 0.82],
    [1.12, -0.1, -0.12, 0.62], [-1.12, -0.1, 0.16, 0.64], [0.05, 0.16, 0.05, 0.7], [0.82, -0.08, 0.5, 0.55], [-0.8, -0.08, -0.5, 0.55]]
  for (const [x, y, z, r] of puffs) {
    b.oval(0xfff6de, x * 1000, y * 1000 + 40, z * 1000, r * 760, r * 380, r * 620)
    b.oval(0xe7b45a, x * 1000, y * 1000 - 70, z * 1000, r * 700, r * 220, r * 560)
  }
  // Curling cloud scrolls in gold at either end.
  for (const s of sides) {
    b.ring(0xf1c35a, s * 1280, 20, 0, 170, 34, PI / 2, 0, 0)
    b.ring(0xf1c35a, s * 1420, 120, 80, 90, 24, PI / 2, 0, 0)
  }
  const body = b.mesh(root, material)
  const glows = [[0, 0, 0, 3.4, 0.5], [0.9, 0, 0, 1.8, 0.4], [-0.9, 0, 0, 1.8, 0.4], [0, -0.3, 0, 2.6, 0.35]].map(([x, y, z, size, a]) => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: soft, color: 0xffd47a, transparent: true, opacity: a, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
    s.position.set(x, y, z)
    s.scale.setScalar(size)
    s.userData.base = a
    root.add(s)
    return s
  })
  let clock = 0
  return {
    root,
    // fade 0..1; bob in metres.
    update(dt, fade = 1) {
      clock += dt
      body.scale.set(1 + Math.sin(clock * 1.3) * 0.03, 1 + Math.sin(clock * 1.7) * 0.06, 1 + Math.cos(clock * 1.1) * 0.03)
      body.rotation.y = Math.sin(clock * 0.4) * 0.15
      material.opacity = fade
      for (const g of glows) g.material.opacity = g.userData.base * fade * (0.85 + 0.15 * Math.sin(clock * 2.3))
      root.visible = fade > 0.01
    },
    dispose() {
      root.removeFromParent()
      release(root)
      for (const g of glows) g.material.dispose()
      soft.dispose()
    },
  }
}

// A ribbon of light behind a moving point.
function ribbon(color, samples = 26, width = 0.34) {
  const positions = new Float32Array(samples * 2 * 3), colors = new Float32Array(samples * 2 * 3)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  const index = []
  for (let i = 0; i < samples - 1; i++) {
    const a = i * 2
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  geometry.setIndex(index)
  const tint = new T.Color(color)
  for (let i = 0; i < samples; i++) {
    const k = Math.pow(1 - i / (samples - 1), 1.6)
    for (const e of [0, 1]) colors.set([tint.r * k, tint.g * k, tint.b * k], (i * 2 + e) * 3)
  }
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }))
  mesh.frustumCulled = false
  const history = []
  const side = new T.Vector3()
  return {
    mesh,
    clear() { history.length = 0; mesh.visible = false },
    // Push the newest point; across gives the ribbon's width direction.
    push(point, across) {
      history.unshift({ p: point.clone(), a: across.clone() })
      if (history.length > samples) history.pop()
      mesh.visible = history.length > 1
      for (let i = 0; i < samples; i++) {
        const h = history[Math.min(i, history.length - 1)]
        const w = width * (1 - i / samples * 0.7)
        side.copy(h.a).multiplyScalar(w / 2)
        positions.set([h.p.x - side.x, h.p.y - side.y, h.p.z - side.z, h.p.x + side.x, h.p.y + side.y, h.p.z + side.z], i * 6)
      }
      geometry.attributes.position.needsUpdate = true
      geometry.computeBoundingSphere()
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      mesh.material.dispose()
    },
  }
}

// 飛劍: a long steel blade that glows cyan along its edges, with a gold guard,
// a red-wrapped grip and a tassel. Its trail is drawn in world space.
export function createSword() {
  const root = new T.Group()
  const soft = softTexture()
  const steel = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x0a2a32 })
  const b = parts(true)
  // Lying flat, point towards -z, the rider stands on it.
  b.box(0xc9d4dc, 0, 0, -380, 150, 26, 1300, 10)
  b.box(0xeaf6ff, 0, 14, -380, 36, 8, 1240, 3)
  b.box(0xd6aa48, 0, 0, 300, 330, 46, 60, 12)
  b.box(0x7a1a14, 0, 0, 470, 56, 46, 300, 14)
  b.oval(0xd6aa48, 0, 0, 640, 80, 70, 80)
  const blade = b.mesh(root, steel)
  const tassel = new T.Mesh(new T.CylinderGeometry(0.004, 0.03, 0.42, 6), new T.MeshLambertMaterial({ color: 0xb0201a }))
  tassel.geometry.translate(0, -0.21, 0)
  tassel.position.set(0, 0, 0.67)
  root.add(tassel)
  const edge = new T.Sprite(new T.SpriteMaterial({ map: soft, color: 0x6ff6ff, transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
  edge.scale.set(1.2, 0.5, 1)
  edge.position.set(0, 0.05, -0.38)
  root.add(edge)
  const trail = ribbon(0x5ff0ff, 30, 0.42)
  const at = new T.Vector3(), across = new T.Vector3()
  let clock = 0, scene = null
  return {
    root,
    // power 0..1 brightens the glow; trail draws the ribbon while flying.
    update(dt, { power = 1, trailing = true } = {}) {
      clock += dt
      if (root.parent && root.parent !== scene) {
        scene = root.parent
        scene.add(trail.mesh)
      }
      edge.material.opacity = 0.55 * power * (0.8 + 0.2 * Math.sin(clock * 9))
      steel.emissive.setRGB(0.04 * power, 0.16 * power, 0.2 * power)
      tassel.rotation.x = Math.sin(clock * 11) * 0.5 * power + 0.9 * power
      if (trailing && root.visible) {
        root.updateMatrixWorld()
        at.set(0, 0, 0.3).applyMatrix4(root.matrixWorld)
        across.set(1, 0, 0).transformDirection(root.matrixWorld)
        trail.push(at, across)
      } else trail.clear()
    },
    dispose() {
      root.removeFromParent()
      trail.dispose()
      release(root)
      tassel.material.dispose()
      edge.material.dispose()
      soft.dispose()
    },
  }
}

// The ghost hunter's motorbike: black tank with gold pinstripes, chrome,
// knobbly tyres, a headlight with a visible beam and a talisman flag.
export function createBike(beamMaterial) {
  const root = new T.Group()
  const soft = softTexture()
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  const glow = new T.MeshBasicMaterial({ vertexColors: true, fog: false })
  let b = parts(true)
  const black = 0x15161a, chrome = 0x9aa2aa, rubber = 0x101012, gold = 0xd6aa48, red = 0x8a1a14
  // Frame, tank, seat, engine and pipes. Forward is -z.
  b.box(black, 0, 800, -180, 300, 220, 520, 90)
  b.box(gold, 0, 860, -180, 304, 16, 440, 4)
  b.box(red, 0, 820, -180, 306, 40, 300, 8)
  b.box(0x0c0c0e, 0, 850, 260, 280, 90, 560, 40)
  b.box(black, 0, 760, 560, 260, 90, 260, 30, -0.2)
  b.box(0x3a3c40, 0, 470, -60, 300, 300, 400, 50)
  for (const s of sides) b.rod(0x55585c, [s * 120, 520, -100], [s * 150, 620, -60], 40, 40, 8)
  b.rod(chrome, [140, 380, 0], [160, 380, 640], 42, 50, 10)
  b.rod(0x222224, [160, 380, 640], [160, 380, 720], 52, 52, 10)
  // Front fork, bars and headlight.
  for (const s of sides) b.rod(chrome, [s * 90, 340, -720], [s * 80, 1000, -560], 26, 26, 8)
  b.rod(black, [-380, 1080, -520], [380, 1080, -520], 18, 18, 8)
  for (const s of sides) b.rod(rubber, [s * 300, 1080, -520], [s * 400, 1080, -520], 26, 26, 8)
  b.box(black, 0, 960, -680, 220, 200, 160, 50)
  b.rod(chrome, [0, 960, -760], [0, 960, -800], 100, 104, 16)
  // Rear frame and the flag pole.
  b.rod(black, [0, 760, 300], [0, 380, 640], 30, 30, 8)
  b.rod(0x3a2a1a, [-110, 800, 640], [-110, 1900, 660], 12, 10, 6)
  b.box(0xd6aa48, 0, 780, 780, 220, 140, 20, 6)
  b.mesh(root, material)
  // Lamps.
  b = parts()
  b.rod(0xfff6d8, [0, 960, -806], [0, 960, -812], 92, 92, 16)
  b.box(0xff2a1a, 0, 800, 700, 160, 50, 30, 10)
  b.mesh(root, glow)
  // Wheels spin about x.
  const wheels = [-720, 640].map(z => {
    const w = new T.Group()
    w.position.set(0, 0.34, z / 1000)
    root.add(w)
    const p = parts(true)
    p.ring(rubber, 0, 0, 0, 260, 72, 0, PI / 2, 0)
    p.rod(chrome, [-40, 0, 0], [40, 0, 0], 190, 190, 20)
    p.rod(black, [-50, 0, 0], [50, 0, 0], 60, 60, 12)
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * PI * 2
      p.box(0x2a2a2e, 0, Math.sin(a) * 120, Math.cos(a) * 120, 30, 30, 200, 0, a, 0, 0)
    }
    p.mesh(w, material)
    return w
  })
  // Talisman flag on the pole.
  const flag = new T.Mesh(new T.PlaneGeometry(0.34, 0.5, 6, 1), new T.MeshLambertMaterial({ map: paperTexture(['敕', '令', '收', '妖'], '#e8c34c'), side: T.DoubleSide }))
  flag.geometry.translate(0.17, 0, 0)
  flag.position.set(-0.11, 1.68, 0.66)
  flag.rotation.y = PI / 2
  root.add(flag)
  const flagBase = Float32Array.from(flag.geometry.attributes.position.array)
  // Headlight beam and lens.
  const beam = beamMaterial ? new T.Mesh(coneGeometry(), beamMaterial) : null
  if (beam) {
    // The beam's shader fades along local +z, so turn it to face forward.
    beam.position.set(0, 0.96, -0.81)
    beam.rotation.set(-0.12, PI, 0)
    beam.scale.set(3.2, 3.2, 14)
    beam.frustumCulled = false
    root.add(beam)
  }
  const lens = new T.Sprite(new T.SpriteMaterial({ map: soft, color: 0xfff2cc, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
  lens.position.set(0, 0.96, -0.83)
  lens.scale.setScalar(0.9)
  root.add(lens)
  let clock = 0, spin = 0
  const last = new T.Vector3(), now = new T.Vector3()
  let placed = false
  return {
    root,
    // light 0..1 for the headlamp; lean is the roll in radians.
    update(dt, { light = 1, lean = 0 } = {}) {
      clock += dt
      now.copy(root.position)
      const moved = placed ? now.distanceTo(last) : 0
      last.copy(now)
      placed = true
      spin += moved / 0.33
      for (const w of wheels) w.rotation.x = -spin
      root.rotation.z = lean
      const pos = flag.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = flagBase[i * 3]
        pos.setZ(i, Math.sin(clock * 9 + x * 14) * 0.05 * (x / 0.34) * (0.4 + Math.min(1, moved / Math.max(dt, 0.001) / 8)))
      }
      pos.needsUpdate = true
      if (beam) beam.visible = light > 0.01
      lens.material.opacity = light
      lens.visible = light > 0.01
    },
    dispose() {
      root.removeFromParent()
      // The beam's material belongs to the caller.
      beam?.removeFromParent()
      release(root)
      beam?.geometry.dispose()
      lens.material.dispose()
      soft.dispose()
    },
  }
}

function coneGeometry() {
  const g = new T.CylinderGeometry(0.03, 1, 1, 20, 1, true)
  g.translate(0, -0.5, 0)
  g.rotateX(-PI / 2)
  return g
}
