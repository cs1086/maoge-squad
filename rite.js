import * as T from 'three'
import { TIMES, RITE, LINES, LINE_TIME, MASTERS, arrival } from './crypt.js'
import { createCloud, createSword, createBike } from './models/rides.js'
import { paperTexture } from './models/masters.js'
import { parts, sides, PI } from './models/parts.js'
import { sounds } from './dread.js'

// The exorcists' rite in 屍王古墓, on the client: the bronze bell on the old
// tree, the locked tomb gates, the masters' entrance (the monk's cloud and
// Buddha light, the Taoist's flying sword, the ghost hunter's motorbike),
// their speech bubbles, the golden seal over the burial chamber, and the
// king's poison breath. Everything follows state.zombie and a local clock.
const { clamp, smoothstep, damp } = T.MathUtils
const ease = t => t * t * (3 - 2 * t)
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const MANTRA = ['唵', '嘛', '呢', '叭', '咪', '吽']
const KINDS = ['monk', 'taoist', 'hunter']
const BRUSH = '"Kaiti TC","STKaiti","KaiTi",serif'

function canvasTexture(size, draw) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

// The seal wheel: the six-syllable mantra between two rings round a lotus.
function wheelTexture() {
  return canvasTexture(512, (x, S) => {
    x.translate(S / 2, S / 2)
    x.strokeStyle = x.fillStyle = x.shadowColor = '#fff'
    x.shadowBlur = 10
    x.lineWidth = 9
    for (const r of [238, 168]) { x.beginPath(); x.arc(0, 0, r, 0, PI * 2); x.stroke() }
    x.lineWidth = 3
    for (const r of [226, 180, 64]) { x.beginPath(); x.arc(0, 0, r, 0, PI * 2); x.stroke() }
    x.font = `700 54px ${BRUSH}`
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    MANTRA.forEach((ch, i) => {
      x.save()
      x.rotate(i / 6 * PI * 2)
      x.fillText(ch, 0, -203)
      x.restore()
    })
    // An eight-petalled lotus with spokes.
    for (let i = 0; i < 8; i++) {
      x.save()
      x.rotate(i / 8 * PI * 2)
      x.beginPath()
      x.ellipse(0, -108, 26, 52, 0, 0, PI * 2)
      x.stroke()
      x.fillRect(-2, -166, 4, 40)
      x.restore()
    }
    x.font = `700 80px ${BRUSH}`
    x.fillText('佛', 0, 4)
  })
}

function ringTexture() {
  return canvasTexture(128, (x, S) => {
    const g = x.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S / 2)
    g.addColorStop(0, 'rgba(255,255,255,0)')
    g.addColorStop(0.75, 'rgba(255,255,255,.9)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, S, S)
  })
}

function glyphTexture(ch) {
  return canvasTexture(128, (x, S) => {
    x.fillStyle = x.shadowColor = '#fff'
    x.shadowBlur = 16
    x.font = `700 92px ${BRUSH}`
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(ch, S / 2, S / 2 + 4)
  })
}

// The golden curtain over a doorway: rising streaks, a bright frame, and the
// turning mantra wheel. form reveals it from the floor up; power fades it.
function sealMaterial(wheel, size) {
  return new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, form: { value: 0 }, power: { value: 0 }, wheel: { value: wheel },
      size: { value: new T.Vector2(size.x, size.y) }, color: { value: new T.Color(0xffc24a) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float time, form, power;
      uniform sampler2D wheel;
      uniform vec2 size;
      uniform vec3 color;
      varying vec2 vUv;
      void main() {
        vec2 d = min(vUv, 1.0 - vUv) * size;
        float edge = exp(-min(d.x, d.y) * 5.0);
        float streak = 0.5 + 0.5 * sin(vUv.x * size.x * 7.0 + sin(vUv.y * 4.0 + time * 1.3) * 2.0);
        streak *= 0.55 + 0.45 * sin(vUv.y * size.y * 4.0 - time * 4.0 + vUv.x * 13.0);
        float rise = 1.0 - smoothstep(form * 1.2 - 0.18, form * 1.2, vUv.y);
        vec2 c = (vUv - 0.5) * size / min(size.x, size.y) * 1.08;
        float a = time * 0.35;
        vec2 r = mat2(cos(a), -sin(a), sin(a), cos(a)) * c;
        float g = texture2D(wheel, r + 0.5).a * step(abs(r.x), 0.5) * step(abs(r.y), 0.5);
        float flicker = 0.9 + 0.1 * sin(time * 23.0) * sin(time * 7.0);
        float alpha = ((0.08 + 0.2 * streak) * rise + 0.95 * edge * rise + g * 0.95 * smoothstep(0.55, 1.0, form)) * power * flicker;
        gl_FragColor = vec4(color * alpha, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
  })
}

// A shaft of Buddha light from the sky, brightest round the monk and fading
// up into the clouds, with slow rays turning in it. Soft at its silhouette
// so the monk inside stays readable.
function shaftMaterial(height) {
  return new T.ShaderMaterial({
    uniforms: { power: { value: 0 }, time: { value: 0 }, height: { value: height }, color: { value: new T.Color(0xffd590) } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = -mv.xyz;
        vNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float power, time, height;
      uniform vec3 color;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float facing = clamp(abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0);
        float m = clamp(vUv.y, 0.0, 1.0) * height;
        float fall = exp(-m / 14.0) * smoothstep(0.0, 1.6, m);
        float around = vUv.x * 6.2831853;
        float rays = 0.55 + 0.45 * sin(around * 9.0 + time * 0.7) * sin(around * 4.0 - time * 0.45 + m * 0.12);
        float a = power * fall * pow(facing, 2.6) * rays * 0.3;
        gl_FragColor = vec4(color * a, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
  })
}

// The bronze temple bell: a flared lathe shell with raised bands, bosses,
// striking seats and a dragon loop, hung from an iron chain.
function buildBell() {
  const pivot = new T.Group()
  const material = new T.MeshPhongMaterial({ vertexColors: true, shininess: 46, specular: 0x5c4a26 })
  const bronze = 0x5f5636, bright = 0x8c7444, patina = 0x4c6a58
  const profile = [[0, 560], [170, 545], [300, 500], [395, 410], [440, 260], [448, 60], [460, -160], [490, -360], [532, -500], [556, -560], [520, -560], [470, -470], [430, -250], [410, 60], [360, 360], [0, 450]]
    .map(([r, y]) => new T.Vector2(r, y))
  const b = parts(true)
  b.add(new T.LatheGeometry(profile, 28), bronze, 0, 0, 0)
  for (const [y, r] of [[330, 408], [40, 452], [-330, 492], [-520, 548]]) b.ring(bright, 0, y, 0, r, 13, PI / 2, 0, 0)
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * PI * 2 + PI / 4
    b.box(bright, Math.sin(a) * 452, 185, Math.cos(a) * 452, 30, 290, 18, 0, 0, a, 0)
    // Nine bosses in each panel.
    for (let k = 0; k < 9; k++) {
      const pa = a + PI / 4 + ((k % 3) - 1) * 0.2, py = 110 + Math.floor(k / 3) * 85
      b.oval(patina, Math.sin(pa) * 452, py, Math.cos(pa) * 452, 34, 34, 34)
    }
  }
  // Lotus striking seats front and back.
  for (const a of [0, PI]) {
    b.rod(bright, [Math.sin(a) * 470, -170, Math.cos(a) * 470], [Math.sin(a) * 492, -170, Math.cos(a) * 492], 82, 82, 16)
    b.rod(patina, [Math.sin(a) * 492, -170, Math.cos(a) * 492], [Math.sin(a) * 500, -170, Math.cos(a) * 500], 50, 50, 16)
  }
  // The dragon loop on the crown.
  b.ring(bright, 0, 640, 0, 105, 30, 0, 0, 0)
  for (const s of sides) b.oval(bright, s * 118, 590, 0, 70, 80, 70)
  const bell = new T.Group()
  b.mesh(bell, material)
  bell.position.y = -1.36
  pivot.add(bell)
  // Iron chain up to the branch, and red prayer ribbons.
  const c = parts()
  for (let i = 0; i < 5; i++) c.ring(0x2a2622, 0, -130 - i * 120, 0, 50, 13, 0, i % 2 ? PI / 2 : 0, 0)
  c.box(0x2a2622, 0, -20, 0, 140, 40, 60, 10)
  c.mesh(pivot, material)
  const ribbons = sides.map(s => {
    const r = new T.Mesh(new T.PlaneGeometry(0.09, 0.9), new T.MeshLambertMaterial({ color: 0xa3140e, side: T.DoubleSide }))
    r.geometry.translate(0, -0.45, 0)
    r.position.set(s * 0.06, -0.1, 0.03)
    pivot.add(r)
    return r
  })
  pivot.traverse(o => { if (o.isMesh) o.castShadow = true })
  return { pivot, ribbons }
}

// The iron gate at the foot of the tomb stairs: two barred leaves, a chain
// with a padlock across them, and talismans pasted over the bars.
function buildGate(spec, B, paper) {
  const root = new T.Group()
  root.position.set(spec.x, B, spec.z)
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  const iron = 0x26221e, rust = 0x4a2c1a
  const w = spec.w / 2 * 1000, h = spec.h * 1000
  const leaves = sides.map(s => {
    const hinge = new T.Group()
    hinge.position.set(s * spec.w / 2, 0, 0)
    root.add(hinge)
    const b = parts(true)
    const d = -s
    for (const y of [70, h * 0.36, h * 0.72, h - 70]) b.box(rust, d * w / 2, y, 0, w, 64, 56, 8)
    b.box(iron, d * 32, h / 2, 0, 64, h, 70, 8)
    b.box(iron, d * (w - 34), h / 2, 0, 68, h, 70, 8)
    for (let x = 180; x < w - 80; x += 165) {
      b.rod(iron, [d * x, 70, 0], [d * x, h + 120, 0], 19, 19, 6)
      b.rod(rust, [d * x, h + 120, 0], [d * x, h + 300, 0], 26, 2, 6)
    }
    b.ring(rust, d * w / 2, h * 0.54, 0, 230, 18)
    b.mesh(hinge, material)
    // Talismans pasted over the bars, facing the stairs.
    for (const [x, y, r] of [[0.55, 1.75, 0.12], [0.95, 2.6, -0.2]]) {
      const p = new T.Mesh(new T.PlaneGeometry(0.22, 0.6), paper)
      p.position.set(d * x, y, 0.05)
      p.rotation.z = r
      hinge.add(p)
    }
    return hinge
  })
  // Chain wound across the meeting stiles and a padlock.
  const c = parts(true)
  for (let i = 0; i < 9; i++) c.ring(0x3a3631, -400 + i * 100, 1550 + Math.sin(i) * 30, 60, 48, 12, 0, i % 2 ? PI / 2 : 0, 0)
  c.box(0x6a5a2a, 0, 1380, 80, 150, 180, 70, 16)
  c.ring(0x8a8a86, 0, 1500, 80, 55, 14)
  const chain = new T.Group()
  c.mesh(chain, material)
  root.add(chain)
  root.traverse(o => { if (o.isMesh) o.castShadow = true })
  return { root, leaves, chain }
}

// Boards nailed across the collapsed sinkhole passage.
function buildBoards(spec, B, paper) {
  const root = new T.Group()
  root.position.set(spec.x, B, spec.z)
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  const planks = []
  for (let i = 0; i < 7; i++) {
    const b = parts(true)
    b.box(i % 2 ? 0x5a4630 : 0x4e3c28, 0, 0, 0, spec.w * 1000 + 300, 300, 60, 10)
    for (const s of sides) b.oval(0x2a2a2a, s * (spec.w * 500 - 80), 0, 32, 24, 24, 12)
    const g = new T.Group()
    b.mesh(g, material)
    g.userData.rest = new T.Vector3(0, 0.35 + i * 0.43, 0.05)
    g.userData.tilt = (i % 3 - 1) * 0.04
    root.add(g)
    planks.push(g)
  }
  const p = new T.Mesh(new T.PlaneGeometry(0.24, 0.62), paper)
  p.position.set(0.3, 0, 0.05)
  planks[3].add(p)
  return { root, planks }
}

export function rite({ scene, camera, map, hud, glow, puffs, beam, pan, level, director, mobile }) {
  const spec = map.zombie, B = map.b1 ?? map.bottom
  const paper = new T.MeshLambertMaterial({ map: paperTexture(['敕', '令', '封', '墓']), side: T.DoubleSide })
  const disposables = [paper]
  const distance = p => Math.hypot(p.x - camera.position.x, (p.y ?? 0) - camera.position.y, p.z - camera.position.z)
  let quake = 0

  // ——— Bell ———
  const bell = buildBell()
  bell.pivot.position.set(spec.bell.x, spec.bell.y + 1.36, spec.bell.z)
  scene.add(bell.pivot)
  const swing = { ax: 0, az: 0, vx: 0, vz: 0 }
  const wave = new T.Sprite(new T.SpriteMaterial({ map: ringTexture(), color: 0xffd98a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
  wave.position.set(spec.bell.x, spec.bell.y, spec.bell.z)
  wave.visible = false
  scene.add(wave)
  disposables.push(wave.material.map, wave.material)
  let waveAge = 9
  // A push along (dx, dz) swings the bell's mouth that way.
  function strike(dx, dz, power) {
    const len = Math.hypot(dx, dz) || 1
    swing.vx -= dz / len * power
    swing.vz += dx / len * power
  }

  // ——— Gates ———
  const gate = buildGate(spec.gates[0], B, paper)
  const boards = buildBoards(spec.gates[1], B, paper)
  scene.add(gate.root, boards.root)
  const loose = []
  let gateOpen = 0, gateState = 'shut', qiFrom = null
  function shutGates() {
    gateState = 'shut'
    gateOpen = 0
    qiFrom = null
    loose.length = 0
    gate.root.add(gate.chain)
    gate.chain.position.set(0, 0, 0)
    gate.chain.rotation.set(0, 0, 0)
    for (const p of boards.planks) {
      boards.root.add(p)
      p.position.copy(p.userData.rest)
      p.rotation.set(0, 0, p.userData.tilt)
    }
    for (const l of gate.leaves) l.rotation.y = 0
  }
  function toss(obj, velocity, spin) {
    scene.attach(obj)
    loose.push({ obj, velocity, spin, still: false })
  }
  function burstGates(instant) {
    if (gateState !== 'shut') return
    gateState = 'open'
    gateOpen = instant ? 1 : 0
    if (instant) {
      gate.chain.removeFromParent()
      for (const p of boards.planks) p.removeFromParent()
      gate.leaves[0].rotation.y = 1.7
      gate.leaves[1].rotation.y = -1.7
      return
    }
    toss(gate.chain, vec(0, 1.2, -2.5), vec(3, 1, 2))
    for (const p of boards.planks) toss(p, vec((Math.random() - 0.5) * 3, 1 + Math.random() * 2, -3 - Math.random() * 3), vec(Math.random() * 5, Math.random() * 5, Math.random() * 5))
    const at = vec(spec.gates[0].x, B + 1.5, spec.gates[0].z), hole = vec(spec.gates[1].x, B + 1, spec.gates[1].z)
    sounds.clang(Math.max(0.15, level(at, 0.05)), pan(at))
    sounds.creak(level(at, 0.05) * 0.8, pan(at))
    puffs.puff(at, 8, 3, 2.4)
    puffs.puff(hole, 8, 3, 2.4)
    if (distance(at) < 16) quake = Math.max(quake, 0.35)
  }
  function settleLoose(dt) {
    for (const l of loose) {
      if (l.still) continue
      l.velocity.y -= 12 * dt
      l.obj.position.addScaledVector(l.velocity, dt)
      l.obj.rotation.x += l.spin.x * dt
      l.obj.rotation.y += l.spin.y * dt
      l.obj.rotation.z += l.spin.z * dt
      if (l.obj.position.y > B + 0.05) continue
      l.obj.position.y = B + 0.05
      if (Math.abs(l.velocity.y) < 1.5) {
        l.still = true
        l.obj.rotation.x = l.obj.rotation.z = 0
      } else {
        l.velocity.multiplyScalar(0.3)
        l.velocity.y = Math.abs(l.velocity.y)
      }
    }
  }

  // ——— Rides and the Buddha light ———
  const cloud = createCloud(), sword = createSword(), bike = createBike(beam)
  for (const r of [cloud, sword, bike]) {
    r.root.visible = false
    scene.add(r.root)
  }
  const parked = arrival('hunter', TIMES.arrival).bike
  const swordRest = arrival('taoist', 4.3)
  const shaft = new T.Mesh(new T.CylinderGeometry(3.2, 2.1, 60, 32, 1, true), shaftMaterial(60))
  shaft.geometry.translate(0, 30, 0)
  shaft.frustumCulled = false
  shaft.visible = false
  scene.add(shaft)
  disposables.push(shaft.geometry, shaft.material)
  const moteMaterial = new T.SpriteMaterial({ map: glow, color: 0xffd98a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false })
  disposables.push(moteMaterial)
  const motes = Array.from({ length: mobile ? 14 : 28 }, () => {
    const s = new T.Sprite(moteMaterial)
    s.scale.setScalar(0.12 + Math.random() * 0.14)
    s.userData = { a: Math.random() * PI * 2, r: 0.4 + Math.random() * 2.2, h: Math.random() * 14, v: 0.6 + Math.random() * 1.2 }
    s.visible = false
    scene.add(s)
    return s
  })
  // One golden light, made with the scene so its shaders never recompile:
  // first the descent, then the seal and its shattering.
  const holy = new T.PointLight(0xffc96a, 0, 20, 1.3)
  scene.add(holy)
  const qi = new T.Sprite(new T.SpriteMaterial({ map: glow, color: 0x7ff8ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
  qi.visible = false
  scene.add(qi)
  disposables.push(qi.material)

  // ——— Seal ———
  const wheel = wheelTexture()
  disposables.push(wheel)
  const doors = spec.seal.doors.map(d => {
    const wide = d.w > d.d
    const size = { x: wide ? d.w : d.d, y: d.h }
    const mesh = new T.Mesh(new T.PlaneGeometry(size.x, size.y), sealMaterial(wheel, size))
    mesh.position.set(d.x, B + d.h / 2, d.z)
    if (!wide) mesh.rotation.y = PI / 2
    mesh.visible = false
    scene.add(mesh)
    disposables.push(mesh.geometry, mesh.material)
    return { d, mesh, size, across: wide ? vec(1, 0, 0) : vec(0, 0, 1) }
  })
  // Shards for the shattering, one instanced batch.
  const shardCount = mobile ? 60 : 120
  const shardGeo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 0.16, 0, -0.1, -0.08, 0, 0.12, -0.06, 0], 3))
  const shardMat = new T.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })
  const shards = new T.InstancedMesh(shardGeo, shardMat, shardCount)
  shards.frustumCulled = false
  shards.visible = false
  scene.add(shards)
  disposables.push(shardGeo, shardMat)
  const shardState = Array.from({ length: shardCount }, () => ({ p: vec(), v: vec(), r: vec(), s: vec() }))
  const shockGeo = new T.RingGeometry(0.85, 1, 48)
  shockGeo.rotateX(-PI / 2)
  const shock = new T.Mesh(shockGeo, new T.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }))
  shock.visible = false
  scene.add(shock)
  disposables.push(shockGeo, shock.material)
  const glyphMats = MANTRA.map(ch => new T.SpriteMaterial({ map: glyphTexture(ch), color: 0xffd36a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
  for (const m of glyphMats) disposables.push(m.map, m)
  const glyphs = doors.flatMap(door => MANTRA.map((_, i) => {
    const s = new T.Sprite(glyphMats[i])
    s.scale.setScalar(0.55)
    s.visible = false
    s.userData = { door, i }
    scene.add(s)
    return s
  }))
  let sealForm = 0, sealPower = 0, shardAge = 9

  // ——— Poison mist ———
  const mist = Array.from({ length: mobile ? 36 : 70 }, () => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glow, color: 0x6aa032, transparent: true, opacity: 0, depthWrite: false }))
    s.visible = false
    scene.add(s)
    disposables.push(s.material)
    return { s, age: 1, life: 1, v: vec(), size: 1 }
  })
  let mistNext = 0, breathEmit = 0, swirlEmit = 0
  function puffMist(at, velocity, size, life) {
    const m = mist[mistNext++ % mist.length]
    m.age = 0
    m.life = life
    m.size = size
    m.s.position.copy(at)
    m.v.copy(velocity)
    m.s.material.rotation = Math.random() * PI * 2
    m.s.visible = true
  }

  // ——— Speech bubbles ———
  const bubble = document.createElement('div')
  bubble.className = 'speech'
  bubble.hidden = true
  const who = document.createElement('b'), words = document.createElement('span')
  bubble.append(who, words)
  ;(hud ?? document.body).append(bubble)
  const shown = { id: null, start: -99, lastT: 0 }
  const screen = vec(), headAt = vec(), bubbleSize = new T.Vector2()
  let measured = null

  // ——— Match tracking ———
  let clock = 0, riteName = null, riteClock = 0, lastState = null, stage = null, seal = 'none', round = null
  let cues = new Set()
  const once = (key, fn) => {
    if (cues.has(key)) return
    cues.add(key)
    fn()
  }
  function reset() {
    shutGates()
    swing.ax = swing.az = swing.vx = swing.vz = 0
    cues = new Set()
    sealForm = sealPower = 0
    shardAge = waveAge = 9
    for (const m of mist) {
      m.s.visible = false
      m.age = m.life
    }
    for (const r of [cloud, sword, bike]) r.root.visible = false
    shown.id = null
    bubble.hidden = true
  }
  reset()

  const speaker = () => shown.id && clock - shown.start < LINE_TIME + 0.3 ? LINES[shown.id][0] : null
  // A master's situation for their body; nightfall's actors read it.
  function situation(p, moving) {
    const kind = p.kind, t = riteClock, turned = p.role === 'zombie', dead = p.role === 'dead' || !p.hp
    let mode = 'stand'
    if (dead) mode = 'down'
    else if (turned) mode = p.down > 0 ? 'down' : 'undead'
    else if (stage === 'arrival') mode = arrival(kind, t).ride ? 'ride' : 'pose'
    else if (riteName === 'mist') mode = 'mist'
    else if (moving > 0.25) mode = 'run'
    else if (riteName === 'chant' || riteName === 'guard') mode = kind === 'monk' ? 'chant' : 'ready'
    return {
      mode, t, moving, turned, down: dead || p.down > 0, flash: p.flash || 0, floor: p.y,
      talk: !dead && speaker() === kind ? clock - shown.start : -1,
      holy: kind === 'monk' && !turned && !dead && ((stage === 'arrival' && t < 12.4) || seal === 'chant' || seal === 'up') ? 1 : 0,
      reading: kind === 'hunter' && riteName === 'watch',
      sheathed: !(stage === 'arrival' && t < 5.6),
    }
  }
  // While they arrive, bodies follow the shared flight exactly.
  const place = kind => stage === 'arrival' ? arrival(kind, riteClock) : null

  function update(dt, state, me, view, cast) {
    clock += dt
    quake = 0
    const z = state.zombie
    if (round !== state.round) {
      round = state.round
      reset()
    }
    if (state !== lastState) {
      lastState = state
      if (z.rite !== riteName) {
        riteName = z.rite
        riteClock = z.riteTime
      } else {
        const err = z.riteTime - riteClock
        riteClock += Math.abs(err) > 0.4 ? err : err * 0.2
      }
    }
    riteClock += dt
    const was = stage, wasSeal = seal
    stage = z.stage
    seal = z.seal
    if (stage === 'bell' && was && was !== 'bell') reset()
    const t = riteClock, arriving = stage === 'arrival'
    const masterAt = kind => {
      const p = state.players.find(q => q.kind === kind)
      return p && (view.where(p.id) ?? p)
    }

    // Bell: the toll that calls the masters, and every bullet that hits it.
    if (arriving && was === 'bell') {
      const ringer = state.players.find(p => p.id === z.ringer)
      const from = ringer ? vec(spec.bell.x - ringer.x, 0, spec.bell.z - ringer.z) : vec(0, 0, -1)
      strike(from.x, from.z, 0.8)
      waveAge = 0
      sounds.toll(Math.min(1, level(bell.pivot.position, 0.03) * 1.4), pan(bell.pivot.position))
    }
    const g = 9.8 / 1.36
    swing.vx += (-g * Math.sin(swing.ax) - swing.vx * 0.35) * dt
    swing.vz += (-g * Math.sin(swing.az) - swing.vz * 0.35) * dt
    swing.ax += swing.vx * dt
    swing.az += swing.vz * dt
    bell.pivot.rotation.set(swing.ax, 0, swing.az)
    bell.ribbons.forEach((r, i) => r.rotation.set(Math.sin(clock * 2.1 + i) * 0.15 - swing.ax * 0.5, 0, Math.sin(clock * 1.3 + i * 2) * 0.1 - swing.az * 0.5))
    waveAge += dt
    wave.visible = waveAge < 2.2
    if (wave.visible) {
      const k = waveAge / 2.2
      wave.scale.setScalar(1 + ease(k) * 18)
      wave.material.opacity = (1 - k) * 0.45
    }

    // Gates: shut until the Taoist's sword qi breaks them open.
    if (stage === 'bell') {
      if (gateState !== 'shut') shutGates()
    } else if (arriving) {
      if (t >= 12.2 && !qiFrom && gateState === 'shut') {
        const from = masterAt('taoist')
        qiFrom = { from: from ? vec(from.x, (from.y ?? 0) + 1.5, from.z) : vec(3, 1.5, 30), age: 0 }
        sounds.qi(Math.max(0.2, level(qiFrom.from, 0.06)), pan(qiFrom.from))
      }
    } else if (gateState === 'shut' && !qiFrom) burstGates(was !== 'arrival')
    if (qiFrom) {
      qiFrom.age += dt
      const k = Math.min(1, qiFrom.age / 0.42)
      const to = vec(spec.gates[0].x, B + 2, spec.gates[0].z + 0.3)
      qi.position.lerpVectors(qiFrom.from, to, ease(k))
      qi.scale.setScalar(1.4 + Math.sin(k * PI) * 1.2)
      qi.material.opacity = 1 - smoothstep(k, 0.85, 1)
      qi.visible = k < 1
      if (k >= 1) {
        qiFrom = null
        burstGates(false)
      }
    } else qi.visible = false
    if (gateState === 'open' && gateOpen < 1) {
      gateOpen = Math.min(1, gateOpen + dt / 0.9)
      const a = 1.7 * (1 - Math.pow(1 - gateOpen, 3))
      gate.leaves[0].rotation.y = a
      gate.leaves[1].rotation.y = -a
    }
    settleLoose(dt)

    // Rides.
    const monkPose = arrival('monk', t), taoPose = arrival('taoist', t)
    cloud.root.visible = arriving && t < 8
    if (cloud.root.visible) {
      const after = Math.max(0, t - 5.1)
      cloud.root.position.set(monkPose.x, (t < 5.1 ? monkPose.y : 0.42) - 0.12 + after * after * 1.6, monkPose.z)
      cloud.update(dt, clamp(1 - after / 2.6, 0, 1) * smoothstep(t, 0, 0.4))
    }
    sword.root.visible = arriving && t < 5.7
    if (sword.root.visible) {
      sword.root.scale.setScalar(1)
      if (t < 4.3) {
        sword.root.position.set(taoPose.x, taoPose.y - 0.02, taoPose.z)
        sword.root.rotation.set(0, taoPose.yaw, 0)
      } else if (t < 4.6) {
        // Hovering while he steps off.
        sword.root.position.set(swordRest.x, swordRest.y - 0.02 + Math.sin(t * 9) * 0.03, swordRest.z)
        sword.root.rotation.set(0, swordRest.yaw, 0)
      } else {
        // Back to its scabbard in an arc, turning end over end.
        const k = clamp((t - 4.6) / 1.1, 0, 1)
        const at = masterAt('taoist') ?? taoPose
        const home = vec(at.x + Math.sin(at.yaw ?? 0) * 0.15, (at.y ?? 0) + 1.35, at.z + Math.cos(at.yaw ?? 0) * 0.15)
        sword.root.position.lerpVectors(vec(swordRest.x, swordRest.y, swordRest.z), home, ease(k))
        sword.root.position.y += Math.sin(k * PI) * 2.2
        sword.root.rotation.set(-PI / 2 * ease(k), swordRest.yaw + k * PI * 3, 0)
        sword.root.scale.setScalar(1 - 0.55 * ease(k))
      }
      sword.update(dt, { power: 1, trailing: t > 0.5 })
      if (t > 2.2) once('whoosh', () => sounds.whoosh(Math.max(0.2, level(sword.root.position, 0.05) * 1.2), pan(sword.root.position), 1.1))
      if (t > 4.6) once('sheathe', () => sounds.whoosh(level(sword.root.position, 0.08), pan(sword.root.position), 0.5))
    } else sword.update(dt, { power: 0, trailing: false })
    // The bike stays parked, headlight on, where it stopped.
    bike.root.visible = !!stage && stage !== 'bell'
    if (bike.root.visible) {
      const pose = arriving ? arrival('hunter', t).bike : parked
      bike.root.position.set(pose.x, 0, pose.z)
      bike.root.rotation.y = pose.yaw
      const u = clamp((t - 1.4) / 3.5, 0, 1)
      const lean = arriving ? -0.3 * ease(clamp((u - 0.7) / 0.3, 0, 1)) * (1 - smoothstep(t, 4.9, 5.4)) : 0
      bike.update(dt, { light: 1, lean })
      if (arriving && t > 1.35) once('engine', () => sounds.motorbike(Math.min(1, level(bike.root.position, 0.04) * 1.3 + 0.15)))
      if (arriving && t > 4.3 && t < 5) once('skid', () => puffs.puff(vec(pose.x, 0.1, pose.z), 7, 1.6, 2))
    }
    if (arriving && t > 0.2 && t < 12) once('heaven', () => sounds.heaven(0.55))
    if (arriving && t > 4.65) once('land', () => sounds.thud(level(vec(monkPose.x, 0, monkPose.z), 0.06) * 0.6, pan(vec(monkPose.x, 0, monkPose.z))))

    // Buddha light over the descending monk.
    const light = arriving ? smoothstep(t, 0, 0.6) * (1 - smoothstep(t, 5.2, 7)) : 0
    shaft.visible = light > 0.01
    shaft.material.uniforms.power.value = light
    shaft.material.uniforms.time.value = clock
    shaft.position.set(monkPose.x, monkPose.y - 0.3, monkPose.z)
    moteMaterial.opacity = light * 0.9
    for (const s of motes) {
      s.visible = light > 0.01
      if (!s.visible) continue
      const u = s.userData
      u.h = (u.h - dt * u.v + 14) % 14
      u.a += dt * 0.4
      s.position.set(monkPose.x + Math.cos(u.a) * u.r, monkPose.y + u.h - 1, monkPose.z + Math.sin(u.a) * u.r)
    }

    // Lines over the masters' heads, typed out as they speak.
    const line = z.line
    if (line && (line.id !== shown.id || line.t + 0.3 < shown.lastT)) {
      shown.id = line.id
      shown.start = clock - line.t
      const kind = LINES[line.id][0]
      const at = masterAt(kind) ?? camera.position
      const l = Math.max(0.15, level(at, 0.05))
      if (kind === 'monk') sounds.muyu(l * 0.7, pan(at))
      else if (kind === 'taoist') sounds.handbell(l * 0.6, pan(at))
      else if (line.id === 'go') sounds.rack(l * 0.8, pan(at))
    }
    if (line) shown.lastT = line.t
    const age = clock - shown.start
    if (!shown.id || age > LINE_TIME + 0.6 || state.phase === 'end') bubble.hidden = true
    else showLine(age, cast)

    // The seal: forming during the chant, holding, then shattering.
    if (seal === 'chant' && wasSeal !== 'chant') {
      const m = masterAt('monk')
      sounds.chant(m ? level(m, 0.05) + 0.25 : 0.5, m ? pan(m) : 0, RITE.chant / 7)
    }
    const formTarget = seal === 'chant' ? clamp(t / RITE.chant, 0, 1) : seal === 'up' ? 1 : sealForm
    sealForm = seal === 'none' ? 0 : damp(sealForm, formTarget, 6, dt)
    sealPower = seal === 'broken' ? Math.max(0, sealPower - dt * 4) : damp(sealPower, seal === 'chant' || seal === 'up' ? 1 : 0, 5, dt)
    let nearDoor = Infinity
    for (const door of doors) {
      door.mesh.visible = sealPower > 0.01
      const u = door.mesh.material.uniforms
      u.time.value = clock
      u.form.value = sealForm
      u.power.value = sealPower
      nearDoor = Math.min(nearDoor, distance({ x: door.d.x, y: B + 1.6, z: door.d.z }))
    }
    if (seal === 'up' && wasSeal === 'chant') {
      const at = vec(doors[0].d.x, B + 2, doors[0].d.z)
      sounds.toll(0.35 * level(at, 0.03) + 0.1, pan(at))
      if (nearDoor < 24) {
        director.jolt(0.35, '#c88a10')
        quake = Math.max(quake, 0.3)
      }
    }
    // Mantra glyphs fly from the monk's hands to the doors while he chants.
    const monk = seal === 'chant' && masterAt('monk')
    for (const s of glyphs) {
      const { door, i } = s.userData
      const k = monk ? clamp((t - i * 0.25) / 1.2, 0, 1) : 0
      s.visible = k > 0 && k < 1
      if (!s.visible) continue
      const from = vec(monk.x, (monk.y ?? B) + 1.4, monk.z)
      const to = vec(door.d.x, B + 1.4 + (i % 3) * 0.6, door.d.z).addScaledVector(door.across, (i - 2.5) * 0.5)
      s.position.lerpVectors(from, to, ease(k))
      s.position.y += Math.sin(k * PI) * 1.2
      glyphMats[i].opacity = Math.sin(k * PI)
    }
    if (seal === 'broken' && wasSeal === 'up') shatter(state, view)
    updateShards(dt)

    // The golden light: the descent, the seal, the shattering.
    const main = doors[0].d
    if (light > 0.01) {
      holy.position.set(monkPose.x, monkPose.y + 4, monkPose.z + 0.6)
      holy.intensity = 32 * light
      holy.distance = 26
    } else if (shardAge < 0.8) {
      holy.intensity = 60 * (1 - shardAge / 0.8)
      holy.distance = 22
    } else if (sealPower > 0.01) {
      // High against the curtain, so it lights the room, not the monk's face.
      holy.position.set(main.x, B + 3.4, main.z - 0.5)
      holy.intensity = 10 * sealPower * (0.9 + 0.1 * Math.sin(clock * 5))
      holy.distance = 18
    } else if (arriving && t < 12.4) {
      // The monk's own glow while he speaks.
      holy.position.set(monkPose.x, 2.4, monkPose.z)
      holy.intensity = 6
      holy.distance = 10
    } else holy.intensity = 0

    // The king's breath: green poison pouring over the three masters.
    let poison = 0
    if (stage === 'rising' && riteName === 'mist') {
      poison = smoothstep(t, RITE.mist - 0.2, RITE.mist + 0.3) * (1 - smoothstep(t, 6, 8))
      const kp = state.players.find(p => p.kind === 'king')
      const k = kp && (view.where(kp.id) ?? kp)
      const targets = KINDS.map(masterAt).filter(Boolean)
      if (k && targets.length && t > RITE.mist && t < RITE.mist + 2.2 && (breathEmit -= dt) <= 0) {
        breathEmit = mobile ? 0.05 : 0.025
        const aim = targets[Math.floor(Math.random() * targets.length)]
        const centre = targets.reduce((c, a) => c.add(vec(a.x, 0, a.z)), vec()).divideScalar(targets.length)
        const toward = vec(centre.x - k.x, 0, centre.z - k.z).normalize()
        const mouth = vec(k.x + toward.x * 0.35, (k.y ?? B) + 1.9, k.z + toward.z * 0.35)
        const dir = vec(aim.x - mouth.x, (aim.y ?? B) + 1.5 - mouth.y, aim.z - mouth.z)
        dir.multiplyScalar(1.6 * 1.1).add(vec((Math.random() - 0.5) * 1.5, (Math.random() - 0.3) * 0.8, (Math.random() - 0.5) * 1.5))
        puffMist(mouth, dir, 0.6 + Math.random() * 0.5, 1.4 + Math.random() * 0.8)
      }
      if (t > RITE.mist + 0.6 && t < RITE.mist + 3.2 && (swirlEmit -= dt) <= 0) {
        // It coils round the masters as they choke.
        swirlEmit = mobile ? 0.12 : 0.06
        for (const a of targets) {
          const ang = Math.random() * PI * 2
          puffMist(vec(a.x + Math.cos(ang) * 0.5, (a.y ?? B) + 0.6 + Math.random() * 1.4, a.z + Math.sin(ang) * 0.5),
            vec(Math.cos(ang) * 0.5, 0.25 + Math.random() * 0.3, Math.sin(ang) * 0.5), 1 + Math.random() * 0.8, 2.2 + Math.random())
        }
      }
      if (t > RITE.mist) once('hiss', () => {
        const at = k ?? vec(0, B, -55)
        sounds.hiss(level(at, 0.05) + 0.2, pan(at), 2.6)
      })
      if (t > RITE.mist + 0.45) once('choke', () => KINDS.forEach((kind, i) => {
        const a = masterAt(kind)
        if (a) setTimeout(() => sounds.choke(level(a, 0.06) * 0.9, pan(a), [0.8, 1.1, 1][i]), i * 160)
      }))
      if (t > 5.25) once('turn', () => {
        KINDS.forEach((kind, i) => {
          const a = masterAt(kind)
          if (a) setTimeout(() => sounds.roar(level(a, 0.06) * 0.7, pan(a)), i * 120)
        })
        if (targets.some(a => distance({ x: a.x, y: (a.y ?? 0) + 1.5, z: a.z }) < 16)) {
          director.jolt(0.9, '#3a6a10')
          sounds.stinger(0.8)
          quake = Math.max(quake, 0.7)
        }
      })
    }
    for (const m of mist) {
      if (!m.s.visible) continue
      const k = (m.age += dt) / m.life
      if (k >= 1) {
        m.s.visible = false
        continue
      }
      m.s.position.addScaledVector(m.v, dt)
      m.v.multiplyScalar(Math.exp(-dt * 1.6))
      m.s.scale.setScalar(m.size * (0.5 + k * 2.2))
      m.s.material.opacity = 0.42 * Math.sin(k * PI)
      m.s.material.rotation += dt * 0.3
    }
    return {
      poison, quake,
      hum: sealPower * clamp(2 / (1 + nearDoor * 0.15), 0, 1),
      headlight: bike.root.visible ? bike.root : null,
    }
  }

  // The bubble sits over the speaker's head, or becomes a caption when the
  // speaker is out of sight.
  function showLine(age, cast) {
    const [kind, text] = LINES[shown.id]
    bubble.hidden = false
    if (bubble.dataset.line !== shown.id) {
      bubble.dataset.speaker = kind
      bubble.dataset.line = shown.id
      who.textContent = MASTERS[kind]
    }
    const typed = text.slice(0, Math.min(text.length, Math.floor(age * 15) + 1))
    if (words.textContent !== typed) words.textContent = typed
    const actor = cast.get(kind)
    let seen = false
    if (actor?.root.parent && actor.root.visible) {
      actor.head.getWorldPosition(headAt)
      headAt.y += 0.42
      screen.copy(headAt).project(camera)
      seen = screen.z < 1 && Math.abs(screen.x) < 0.9 && screen.y < 0.86 && screen.y > -0.6 && headAt.distanceTo(camera.position) < 38
    }
    bubble.classList.toggle('caption', !seen)
    if (!seen) {
      bubble.style.left = bubble.style.top = ''
      return
    }
    // Keep the whole bubble on screen; its tail slides to stay over the head.
    // Measure only when the text changes, not every frame.
    if (measured !== typed) {
      measured = typed
      bubbleSize.set(bubble.offsetWidth, bubble.offsetHeight)
    }
    const x = (screen.x + 1) / 2 * innerWidth, y = (1 - screen.y) / 2 * innerHeight
    const half = bubbleSize.x / 2, edge = 10
    const left = clamp(x, edge + half, Math.max(edge + half, innerWidth - edge - half))
    bubble.style.left = left.toFixed(1) + 'px'
    bubble.style.top = Math.max(y, bubbleSize.y + 11 + edge).toFixed(1) + 'px'
    bubble.style.setProperty('--tail', clamp(50 + (x - left) / Math.max(1, bubbleSize.x) * 100, 12, 88).toFixed(1) + '%')
  }

  function shatter(state, view) {
    // Every door bursts into gold shards; a ring of light sweeps the floor.
    shardAge = 0
    let n = 0
    for (const door of doors) {
      for (let i = 0; i < shardCount / doors.length; i++, n++) {
        const st = shardState[n]
        st.p.set(door.d.x, B + Math.random() * door.d.h, door.d.z).addScaledVector(door.across, (Math.random() - 0.5) * door.size.x)
        const out = Math.random() < 0.5 ? -1 : 1
        st.v.set(door.d.inward.x * out * (2 + Math.random() * 5), Math.random() * 4, door.d.inward.z * out * (2 + Math.random() * 5))
          .addScaledVector(door.across, (Math.random() - 0.5) * 4)
        st.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
        st.s.set(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4)
      }
    }
    shards.visible = true
    const monk = state.players.find(p => p.kind === 'monk')
    const at = monk ? (view.where(monk.id) ?? monk) : vec(0, B, -53)
    shock.position.set(at.x, B + 0.05, at.z)
    shock.visible = true
    holy.position.set(at.x, B + 2, at.z)
    const here = vec(at.x, B + 1.5, at.z)
    sounds.shatter(Math.min(1, level(here, 0.04) + 0.25), pan(here))
    if (distance(here) < 22) {
      director.jolt(0.8, '#d49a10')
      quake = Math.max(quake, 0.8)
    }
  }
  const m4 = new T.Matrix4(), q4 = new T.Quaternion(), e4 = new T.Euler(), one = vec(1, 1, 1)
  function updateShards(dt) {
    shardAge += dt
    if (shardAge > 1.6) {
      shards.visible = shock.visible = false
      return
    }
    for (let i = 0; i < shardCount; i++) {
      const st = shardState[i]
      st.v.y -= 6 * dt
      st.p.addScaledVector(st.v, dt)
      st.r.addScaledVector(st.s, dt)
      m4.compose(st.p, q4.setFromEuler(e4.set(st.r.x, st.r.y, st.r.z)), one)
      shards.setMatrixAt(i, m4)
    }
    shards.instanceMatrix.needsUpdate = true
    shardMat.opacity = 1 - shardAge / 1.6
    const k = Math.min(1, shardAge / 0.9)
    shock.scale.setScalar(0.5 + ease(k) * 17)
    shock.material.opacity = (1 - k) * 0.9
  }

  // Free meshes built here; the shared talisman texture stays cached.
  function free(root) {
    root.removeFromParent()
    root.traverse(o => {
      if (!o.isMesh) return
      o.geometry.dispose()
      if (o.material !== paper) o.material.dispose()
    })
  }

  return {
    update, situation, place,
    // A bullet that stops at the bell swings it and makes it ring.
    shot(event, shooter) {
      const b = spec.bell
      if (!shooter || stage === 'bell' || Math.hypot(event.x - b.x, event.y - b.y, event.z - b.z) > b.r + 0.25) return
      strike(b.x - shooter.x, b.z - shooter.z, 0.3)
      sounds.toll(0.25 * level(event, 0.05), pan(event))
    },
    dispose() {
      for (const r of [cloud, sword, bike]) r.dispose()
      free(bell.pivot)
      free(gate.root)
      free(gate.chain)
      free(boards.root)
      for (const p of boards.planks) free(p)
      scene.remove(wave, shaft, holy, qi, shards, shock, ...motes, ...glyphs, ...doors.map(d => d.mesh), ...mist.map(m => m.s))
      for (const d of disposables) d.dispose()
      bubble.remove()
    },
  }
}
