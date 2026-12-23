import * as T from 'three'
import { createUndead } from './models/undead.js'
import { createSoldier } from './models.js'
import { createHeli } from './models/heli.js'
import { glowTexture } from './world/crypt-art.js'
import { sounds, ambience, silence } from './dread.js'
import { gunshot } from './audio.js'
import { haunt } from './haunt.js'
import { TIMES } from './crypt.js'
import { createMaster } from './models/masters.js'
import { rite } from './rite.js'

// Everything in 屍王古墓 that follows the match rather than the map: the pearl,
// the rescue helicopter, flashlights, the king's awakening, ghouls bursting
// from their coffins, the undead bodies and the horror sound mix. The
// exorcists' rite has its own module, public/rite.js.
const { clamp, smoothstep, lerp, damp } = T.MathUtils
const PI = Math.PI
const LAND_YAW = 2.28
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)

// Distance along a ray to an axis-aligned map box, or `limit` if it misses.
let slabNear = 0, slabFar = 0
function slab(p, d, lo, hi) {
  if (Math.abs(d) < 1e-9) return p >= lo && p <= hi
  let a = (lo - p) / d, c = (hi - p) / d
  if (a > c) [a, c] = [c, a]
  slabNear = Math.max(slabNear, a)
  slabFar = Math.min(slabFar, c)
  return slabNear <= slabFar
}
function rayBox(o, f, b, limit) {
  slabNear = 0
  slabFar = limit
  const base = b.y ?? 0
  return slab(o.x, f.x, b.x - b.w / 2, b.x + b.w / 2) && slab(o.y, f.y, base, base + b.h) &&
    slab(o.z, f.z, b.z - b.d / 2, b.z + b.d / 2) ? slabNear : limit
}
const ease = t => t * t * (3 - 2 * t)
// The king sleeps through these stages.
const CALM = new Set(['bell', 'arrival', 'explore'])
const CINE = new Set(['twist', 'crash', 'truth', 'clear'])
const MASTER = new Set(['monk', 'taoist', 'hunter'])
const KING_RED = new T.Color(0xff2a14), POISON = new T.Color(0x7dff2e)

// What each player looks like. Escaped raiders sit inside the helicopter,
// the exploded king vanishes into gibs, and cursed NPCs show hideous faces.
export function look(p, stage) {
  if (p.role === 'escaped') return null
  if (p.kind === 'king') return CALM.has(stage) || p.role === 'dead' ? null : 'king'
  if (p.kind === 'ghoul') return p.role === 'dead' ? null : 'ghoul'
  if (MASTER.has(p.kind)) return stage === 'bell' ? null : p.kind
  if (p.role === 'cursed') return 'cursed'
  if (p.role === 'dead') return p.bot ? 'cursed' : 'raider'
  return p.role === 'zombie' ? 'zombie' : 'raider'
}

// A light cone seen from outside: bright at the lamp, fading with distance
// and towards its silhouette.
function beamMaterial(color, strength) {
  return new T.ShaderMaterial({
    uniforms: { color: { value: new T.Color(color) }, strength: { value: strength } },
    vertexShader: `
      varying float along;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        along = position.z;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = -mv.xyz;
        vNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float strength;
      varying float along;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        // Clamped: interpolation can carry along past 1, and pow() of a
        // negative base is NaN, which bloom then smears over the HDR frame.
        float facing = clamp(abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0);
        float t = clamp(along, 0.0, 1.0);
        float a = strength * pow(1.0 - t, 1.7) * pow(facing, 1.4) * smoothstep(0.0, 0.08, t);
        gl_FragColor = vec4(color, a);
      }`,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
  })
}

function beamGeometry() {
  // Unit cone along +z with its apex at the origin, so lookAt aims it.
  const g = new T.CylinderGeometry(0.03, 1, 1, 20, 1, true)
  g.translate(0, -0.5, 0)
  g.rotateX(-PI / 2)
  return g
}

// Small puffs of tomb dust for lids and stone.
function dust(scene, map) {
  const material = () => new T.SpriteMaterial({ map, color: 0x6a6257, transparent: true, depthWrite: false, opacity: 0 })
  const pool = Array.from({ length: 28 }, () => {
    const sprite = new T.Sprite(material())
    sprite.visible = false
    scene.add(sprite)
    return { sprite, age: 1, life: 1, velocity: vec(), size: 1 }
  })
  let next = 0
  function puff(at, count = 6, spread = 1, size = 2.2) {
    for (let i = 0; i < count; i++) {
      const p = pool[next++ % pool.length]
      p.age = 0
      p.life = 1.2 + Math.random() * 1.2
      p.size = size * (0.6 + Math.random() * 0.6)
      p.sprite.position.set(at.x + (Math.random() - 0.5) * spread, at.y + Math.random() * 0.3, at.z + (Math.random() - 0.5) * spread)
      p.velocity.set((Math.random() - 0.5) * 1.6, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 1.6)
      p.sprite.visible = true
    }
  }
  function update(dt) {
    for (const p of pool) {
      if (!p.sprite.visible) continue
      const t = (p.age += dt) / p.life
      if (t >= 1) {
        p.sprite.visible = false
        continue
      }
      p.sprite.position.addScaledVector(p.velocity, dt)
      p.velocity.multiplyScalar(Math.exp(-dt * 1.8))
      p.sprite.scale.setScalar(p.size * (0.4 + Math.sqrt(t)))
      p.sprite.material.opacity = 0.42 * (1 - t) * Math.min(1, t * 8)
    }
  }
  function dispose() {
    for (const p of pool) {
      scene.remove(p.sprite)
      p.sprite.material.dispose()
    }
  }
  return { puff, update, dispose }
}

// Loose bits thrown by the awakening: chain links and talismans.
function debris(floorAt) {
  const items = []
  function toss(obj, velocity, spin, paper = false) {
    items.push({ obj, velocity, spin, paper, still: false, phase: Math.random() * 6 })
  }
  function update(dt) {
    for (const it of items) {
      if (it.still) continue
      const o = it.obj
      it.phase += dt
      if (it.paper) {
        // Paper drifts and rocks as it falls.
        it.velocity.y = Math.max(it.velocity.y - 3 * dt, -0.9)
        it.velocity.x += Math.sin(it.phase * 3.1) * dt * 2
        it.velocity.z += Math.cos(it.phase * 2.3) * dt * 2
        it.velocity.multiplyScalar(Math.exp(-dt * 0.9))
      } else it.velocity.y -= 16 * dt
      o.position.addScaledVector(it.velocity, dt)
      o.rotation.x += it.spin.x * dt
      o.rotation.y += it.spin.y * dt
      o.rotation.z += it.spin.z * dt
      const floor = floorAt(o.position.x, o.position.z) + (it.paper ? 0.012 : 0.02)
      if (o.position.y > floor) continue
      o.position.y = floor
      if (it.paper || Math.abs(it.velocity.y) < 2) {
        it.still = true
        if (it.paper) o.rotation.set(-PI / 2, 0, o.rotation.z)
        else o.rotation.x = PI / 2 + (Math.random() - 0.5) * 0.4
      } else {
        it.velocity.set(it.velocity.x * 0.4, -it.velocity.y * 0.25, it.velocity.z * 0.4)
        it.spin.multiplyScalar(0.4)
      }
    }
  }
  return { toss, update, clear() { items.length = 0 } }
}

export function nightfall({ scene, camera, world, map, renderer, hud, mobile }) {
  const B = map.b1 ?? map.bottom, B2 = map.bottom
  const glow = glowTexture()
  const director = haunt({ scene, camera, world, map, hud })
  const puffs = dust(scene, glow)
  const pad = map.zombie.heli
  const sarcophagus = map.boxes.find(b => b.kind === 'sarcophagus')
  const dais = map.boxes.find(b => b.kind === 'dais')
  const inside = (b, x, z, m = 0) => b && Math.abs(x - b.x) < b.w / 2 - m && Math.abs(z - b.z) < b.d / 2 - m
  const floorAt = (x, z) => inside(sarcophagus, x, z) ? sarcophagus.y + sarcophagus.h - 0.2 : inside(dais, x, z) ? B + dais.h : B
  const bits = debris(floorAt)

  // The luminous pearl: a pale green orb with a halo and its own light.
  const pearl = new T.Group()
  const orb = new T.Mesh(new T.SphereGeometry(0.11, 20, 14), new T.MeshBasicMaterial({ color: 0xe6fff6 }))
  const aura = new T.Sprite(new T.SpriteMaterial({ map: glow, color: 0x6dffd0, transparent: true, depthWrite: false, blending: T.AdditiveBlending }))
  aura.scale.setScalar(1.3)
  const pearlLight = new T.PointLight(0x8dffd9, 0, 11, 1.4)
  // A red glow hangs about the king once he wakes, and flashes on detonation.
  const kingLight = new T.PointLight(0xff2a14, 0, 9, 1.4)
  scene.add(kingLight)
  // Eerie close-up horror light for the B2 possessed-self ending reveal.
  const revealLight = new T.PointLight(0xa8ffd2, 0, 9, 1.3)
  scene.add(revealLight)
  pearl.add(orb, aura, pearlLight)
  scene.add(pearl)

  // Zombie king detonation VFX: jagged splintered gore, charred bone & robe shards.
  const gibCount = mobile ? 48 : 96
  const gibGeo = new T.TetrahedronGeometry(0.11, 0)
  gibGeo.scale(1.5, 0.55, 0.85)
  const gibMat = new T.MeshLambertMaterial({ color: 0xffffff })
  const gibs = new T.InstancedMesh(gibGeo, gibMat, gibCount)
  gibs.frustumCulled = false
  gibs.visible = false
  const gibPalette = [0x4a0706, 0x6b100b, 0x260807, 0x161f36, 0x8f8266, 0x323b2c]
  for (let i = 0; i < gibCount; i++) gibs.setColorAt(i, new T.Color(gibPalette[i % gibPalette.length]))
  if (gibs.instanceColor) gibs.instanceColor.needsUpdate = true
  scene.add(gibs)
  const gibState = Array.from({ length: gibCount }, () => ({ p: vec(), v: vec(), r: vec(), s: vec(), sc: 1 }))
  const boomRingGeo = new T.RingGeometry(0.75, 1, 48)
  boomRingGeo.rotateX(-PI / 2)
  const boomRingMat = new T.MeshBasicMaterial({ color: 0xff4624, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })
  const boomRing = new T.Mesh(boomRingGeo, boomRingMat)
  boomRing.visible = false
  scene.add(boomRing)
  const gibM4 = new T.Matrix4(), gibQ4 = new T.Quaternion(), gibE4 = new T.Euler(), gibS = vec()
  let exploded = false, boomAge = 9, boomPos = vec(0, B + 1.5, -57.5)
  let b2EntryPos = 0, b2GateState = 'none', b2GateY = B2 + 3.95
  // Lazy-pooled actors for the dual endings (`truth` flashback & `clear` squad flight).
  const TRUTH_CREW = [
    { sx: -1.45, sz: -84.6, wx: -1.25, wz: -86.25, dieAt: 4.85 },
    { sx: -2.45, sz: -85.8, wx: -2.15, wz: -87.05, dieAt: 5.45 },
    { sx: 1.55, sz: -84.4, wx: 1.28, wz: -86.1, dieAt: 6.1 },
    { sx: 2.55, sz: -85.6, wx: 2.15, wz: -86.85, dieAt: 6.75 },
    { sx: -3.3, sz: -86.8, wx: -2.85, wz: -87.2, dieAt: 7.4 },
    { sx: 3.3, sz: -86.9, wx: 2.85, wz: -87.2, dieAt: 8.05 },
  ]
  const TRUTH_SHOTS = [4.65, 4.95, 5.3, 5.65, 6.0, 6.35, 6.7, 7.05, 7.4, 7.8, 8.15]
  const CLEAR_SEATS = [
    { x: -0.66, z: -0.45, yaw: -PI / 2 + 0.22 },
    { x: -0.66, z: 0.42, yaw: -PI / 2 + 0.05 },
    { x: -0.52, z: 1.54, yaw: 0.22 },
    { x: 0.28, z: 1.54, yaw: -0.18 },
    { x: 0.66, z: -0.86, yaw: PI / 2 + 0.35 },
    { x: 0.66, z: 1.46, yaw: PI / 2 - 0.32 },
  ]
  let flashProtag = null
  const flashCrew = []
  function getFlashProtag() {
    if (!flashProtag) {
      flashProtag = createSoldier('cursed')
      flashProtag.root.visible = false
      scene.add(flashProtag.root)
    }
    return flashProtag
  }
  function ensureFlashCrew(count) {
    while (flashCrew.length < count) {
      const s = createSoldier('raider')
      s.root.visible = false
      scene.add(s.root)
      flashCrew.push(s)
    }
  }
  function attachTo(soldier, parent) {
    if (soldier.root.parent !== parent) parent.add(soldier.root)
  }
  function hideFlashActors() {
    if (flashProtag) {
      flashProtag.root.visible = false
      attachTo(flashProtag, scene)
    }
    for (const s of flashCrew) {
      s.root.visible = false
      attachTo(s, scene)
    }
    revealLight.intensity = 0
  }
  const cineCues = new Set()
  const cineOnce = (key, fn) => {
    if (cineCues.has(key)) return
    cineCues.add(key)
    fn()
  }
  const cinematic = {
    active: false, stage: '', black: 0, card: '', cardTone: '', cardAlpha: 0,
    hideActors: false, canShoot: false, showHand: false, calm: false, bubble: null,
  }
  const camLocalPos = vec(), camLocalLook = vec(), camWorldPos = vec(), camWorldLook = vec(), tmpWorld = vec()
  const crashStart = { pos: vec(pad.x, 24, pad.z), yaw: LAND_YAW }
  let cineClock = 0, lastCineSnap = -1, nextTwistLaugh = 0, muzzlePulse = 0

  // Flashlights. Every lamp exists from the start so the shaders never change.
  const torch = new T.SpotLight(0xfff0d8, 0, 32, 0.5, 0.6, 1.15)
  torch.castShadow = !mobile
  torch.shadow.mapSize.set(1024, 1024)
  torch.shadow.camera.near = 0.25
  torch.shadow.camera.far = 34
  torch.shadow.bias = -0.0006
  torch.shadow.normalBias = 0.03
  scene.add(torch, torch.target)
  // How far the torch's hotspot reaches: the nearest body or map box in the
  // middle of the beam, out to TORCH_REACH, where it shines at full power.
  const TORCH_REACH = 6
  let reach = TORCH_REACH
  const ahead = new T.Vector3()
  function hotspot(state, view) {
    const o = camera.position
    ahead.set(0, 0, -1).applyQuaternion(camera.quaternion)
    let near = ahead.y < -1e-3 ? Math.min(TORCH_REACH, (B - o.y) / ahead.y) : TORCH_REACH
    for (const p of state.players) {
      const at = p.id !== view.id && view.where(p.id)
      if (!at) continue
      const rx = at.x - o.x, ry = at.y + 1.1 - o.y, rz = at.z - o.z
      const along = rx * ahead.x + ry * ahead.y + rz * ahead.z
      if (along < 0.2 || along >= near) continue
      if (Math.hypot(rx - ahead.x * along, ry - ahead.y * along, rz - ahead.z * along) < 0.5 + along * 0.15) near = along
    }
    for (const b of map.boxes) {
      if (Math.abs(b.x - o.x) > b.w / 2 + near || Math.abs(b.z - o.z) > b.d / 2 + near) continue
      near = rayBox(o, ahead, b, near)
    }
    return Math.max(0.3, near)
  }
  const crewLights = Array.from({ length: mobile ? 1 : 2 }, () => {
    const light = new T.SpotLight(0xfff0d8, 0, 26, 0.45, 0.6, 1.4)
    scene.add(light, light.target)
    return light
  })
  const coneGeo = beamGeometry()
  const coneMat = beamMaterial(0xfff1d0, 0.2)
  const lensMat = new T.SpriteMaterial({ map: glow, color: 0xfff4dc, transparent: true, depthWrite: false, blending: T.AdditiveBlending })
  const beams = new Map()
  function beamFor(id) {
    let beam = beams.get(id)
    if (!beam) {
      const cone = new T.Mesh(coneGeo, coneMat)
      cone.frustumCulled = false
      const lens = new T.Sprite(lensMat)
      scene.add(cone, lens)
      beam = { cone, lens, seen: 0 }
      beams.set(id, beam)
    }
    return beam
  }

  // Rescue helicopter with a searchlight and its visible beam.
  const heli = createHeli()
  heli.root.rotation.order = 'YXZ'
  heli.root.visible = false
  scene.add(heli.root)
  const search = new T.SpotLight(0xf2f6ff, 0, 70, 0.3, 0.45, 1.1)
  scene.add(search, search.target)
  const searchCone = new T.Mesh(coneGeo, beamMaterial(0xe8f0ff, 0.16))
  searchCone.frustumCulled = false
  searchCone.visible = false
  scene.add(searchCone)
  const route = [vec(150, 60, 185), vec(95, 46, 128), vec(48, 26, 78), vec(pad.x, 10, pad.z)]
  const bezier = new T.CubicBezierCurve3(...route)
  const leaveFrom = { position: vec(pad.x, 0, pad.z), yaw: LAND_YAW, set: false }
  let heliState = 'away'

  function placeHeli(dt, z, time, clock) {
    const root = heli.root
    if (z.heli !== heliState) {
      if (z.heli === 'leaving') {
        leaveFrom.position.copy(heliState === 'away' ? vec(pad.x, 0, pad.z) : root.position)
        leaveFrom.yaw = heliState === 'away' ? LAND_YAW : root.rotation.y
      }
      heliState = z.heli
    }
    root.visible = heliState !== 'away'
    if (!root.visible) return
    let pitch = 0, roll = 0
    if (heliState === 'inbound') {
      const t = clamp(1 - time / TIMES.escape, 0, 1)
      if (t < 0.78) {
        const u = ease(t / 0.78) * 0.999
        root.position.copy(bezier.getPoint(u))
        const ahead = bezier.getTangent(u)
        root.rotation.y = Math.atan2(-ahead.x, -ahead.z)
        pitch = -0.16 * (1 - u)
        roll = 0.08 * Math.sin(u * PI)
      } else {
        const u = ease((t - 0.78) / 0.22)
        root.position.set(pad.x, lerp(10, 0, u), pad.z)
        const start = Math.atan2(-bezier.getTangent(0.999).x, -bezier.getTangent(0.999).z)
        let turn = LAND_YAW - start
        turn = Math.atan2(Math.sin(turn), Math.cos(turn))
        root.rotation.y = start + turn * u
        pitch = 0.05 * (1 - u)
      }
    } else if (heliState === 'landed') {
      root.position.set(pad.x, 0, pad.z)
      root.rotation.y = LAND_YAW
    } else if (z.stage === 'twist') {
      // Smooth takeoff into the blood-moon sky, then hover steadily forever while the pilot stares.
      const lift = ease(clamp(cineClock / 5.0, 0, 1))
      const run = clamp((cineClock - 1.2) / 6.0, 0, 1)
      const yaw = leaveFrom.yaw
      const forward = vec(-Math.sin(yaw), 0, -Math.cos(yaw))
      root.position.copy(leaveFrom.position).addScaledVector(forward, ease(run) * 28)
      root.position.y = leaveFrom.position.y + lift * 24
      root.rotation.y = yaw
      pitch = -0.09 * smoothstep(cineClock, 0.6, 2.5) * (1 - 0.55 * ease(run))
    } else if (z.stage === 'crash') {
      // Out-of-control spiral dive after the player shoots the pilot dead.
      const u = clamp(cineClock / 2.2, 0, 1)
      const e = u * u
      root.position.set(
        crashStart.pos.x + Math.sin(cineClock * 2.4) * 5 * u,
        Math.max(1.5, crashStart.pos.y - e * 22),
        crashStart.pos.z + Math.cos(cineClock * 2.1) * 5 * u,
      )
      root.rotation.y = crashStart.yaw + u * u * 5.2
      pitch = -0.14 - e * 0.82
      roll = e * 1.25 + Math.sin(cineClock * 8) * 0.16
    } else if (z.stage === 'truth') {
      if (cineClock < 12.8) {
        // Shot 3: helicopter waits idling on the moonlit helipad.
        root.position.set(pad.x, 0, pad.z)
        root.rotation.y = LAND_YAW
      } else {
        // Shot 4: hovering smoothly in the night sky, then rolling violently after the pilot is shot at 16.0s.
        const t = cineClock - 12.8
        const shotU = clamp((cineClock - 16.0) / 2.4, 0, 1)
        root.position.set(pad.x - 10, 18 - shotU * shotU * 9, pad.z - 12)
        root.rotation.y = LAND_YAW + shotU * shotU * 1.9
        pitch = -0.06 - shotU * shotU * 0.52
        roll = shotU * shotU * 0.85
      }
    } else if (z.stage === 'clear') {
      // Calm triumphant climb into the starry moonlight with the whole squad safe on board.
      const lift = ease(clamp(cineClock / 5.5, 0, 1))
      const run = clamp((cineClock - 1.5) / 10, 0, 1)
      const yaw = leaveFrom.yaw
      const forward = vec(-Math.sin(yaw), 0, -Math.cos(yaw))
      root.position.copy(leaveFrom.position).addScaledVector(forward, run * run * 48)
      root.position.y = leaveFrom.position.y + lift * 22 + run * 12
      root.rotation.y = yaw
      pitch = -0.08 * smoothstep(cineClock, 0.8, 3.0)
    } else {
      const t = clamp(1 - time / TIMES.end, 0, 1)
      const lift = ease(Math.min(1, t / 0.35))
      const yaw = leaveFrom.yaw
      const forward = vec(-Math.sin(yaw), 0, -Math.cos(yaw))
      const run = Math.max(0, t - 0.25) / 0.75
      root.position.copy(leaveFrom.position).addScaledVector(forward, run * run * 190)
      root.position.y = leaveFrom.position.y + lift * 14 + run * 40
      root.rotation.y = yaw
      pitch = -0.22 * smoothstep(t, 0.2, 0.45)
    }
    // A little hover wobble.
    root.position.y += Math.sin(clock * 1.7) * 0.06 * (root.position.y > 0.2 ? 1 : 0)
    root.rotation.x = pitch
    root.rotation.z = roll + Math.sin(clock * 1.3) * 0.015 * (root.position.y > 0.2 ? 1 : 0)
    heli.update(dt, 1)
  }

  function aimSearch(clock) {
    const root = heli.root
    const on = root.visible && heliState !== 'leaving'
    search.intensity = on ? 900 : 0
    searchCone.visible = on
    if (!on) return false
    root.updateMatrixWorld()
    if (heliState === 'landed') {
      // From the door, sweeping between the two ways out of the tomb.
      search.position.set(1.3, 2.3, -0.4).applyMatrix4(root.matrixWorld)
      const s = 0.5 + 0.5 * Math.sin(clock * 0.45)
      search.target.position.set(lerp(1, 24, s), 0, lerp(23, 21, s))
    } else {
      search.position.set(0, 0.45, -3.2).applyMatrix4(root.matrixWorld)
      const ahead = vec(Math.sin(clock * 0.6) * 4, -root.position.y - 2, -16 - root.position.y * 0.8)
      ahead.applyAxisAngle(vec(0, 1, 0), root.rotation.y)
      search.target.position.copy(search.position).add(ahead)
    }
    search.target.updateMatrixWorld()
    const length = Math.min(60, search.position.distanceTo(search.target.position) * 1.15)
    searchCone.position.copy(search.position)
    searchCone.lookAt(search.target.position)
    searchCone.scale.set(length * 0.3, length * 0.3, length)
    return true
  }
  // Until the helicopter needs it, its searchlight is the motorbike's lamp.
  function aimHeadlight(bike) {
    bike.updateMatrixWorld()
    search.intensity = 150
    search.position.set(0, 0.96, -0.86).applyMatrix4(bike.matrixWorld)
    search.target.position.set(0, -0.4, -14).applyMatrix4(bike.matrixWorld)
    search.target.updateMatrixWorld()
  }

  // The exorcists: bell, gates, rides, speech, seal and poison.
  const bikeBeam = beamMaterial(0xfff1d0, 0.18)
  const ritual = rite({ scene, camera, map, hud, glow, puffs, beam: bikeBeam, pan, level, director, mobile })
  const cast = new Map()

  // The awakening: the sarcophagus lid is thrown off, chains burst and the
  // seals scatter. Ghouls later shove their own coffin lids aside.
  const king = world.king
  const chainRest = king ? king.chains.children.map(c => ({ c, position: c.position.clone(), rotation: c.rotation.clone() })) : []
  const sealRest = king ? king.talismans.map(t => ({ t, position: t.position.clone(), rotation: t.rotation.clone() })) : []
  let awakened = false, lidFlight = null, quake = 0, roared = false, lampsOutAt = -1
  const opened = new Set(), lidFlights = []
  function restoreTomb() {
    awakened = false
    exploded = false
    boomAge = 9
    gibs.visible = boomRing.visible = false
    b2EntryPos = 0
    b2GateState = 'none'
    b2GateY = B2 + 3.95
    if (world.b2EntryWall) {
      world.b2EntryWall.visible = true
      world.b2EntryWall.position.set(0, B, -61.15)
    }
    if (world.b2Gate) world.b2Gate.position.set(0, B2 + 3.95, -78.0)
    hideFlashActors()
    heli.setPilot({ turn: 0, tilt: 0, grin: 0, light: 0, horror: true, slump: 0 })
    cineCues.clear()
    cineClock = 0
    lastCineSnap = -1
    nextTwistLaugh = 0
    muzzlePulse = 0
    Object.assign(cinematic, {
      active: false, stage: '', black: 0, card: '', cardTone: '', cardAlpha: 0,
      hideActors: false, canShoot: false, showHand: false, calm: false, bubble: null,
    })
    lidFlight = null
    roared = false
    lampsOutAt = -1
    bits.clear()
    if (king) {
      king.lid.position.copy(king.rest)
      king.lid.rotation.set(0, 0, 0)
      for (const { c, position, rotation } of chainRest) {
        c.position.copy(position)
        c.rotation.copy(rotation)
      }
      king.chains.visible = true
      for (const { t, position, rotation } of sealRest) {
        king.lid.add(t)
        t.position.copy(position)
        t.rotation.copy(rotation)
      }
    }
    for (const lid of world.lids.values()) {
      lid.lid.position.copy(lid.rest)
      lid.lid.rotation.set(0, lid.yaw, 0)
    }
    opened.clear()
    lidFlights.length = 0
  }

  function triggerKingExplosion(at, instant) {
    exploded = true
    if (!awakened) awaken(instant)
    boomPos.copy(at)
    if (instant) {
      b2EntryPos = 1
      if (world.b2EntryWall) world.b2EntryWall.visible = false
      return
    }
    boomAge = 0
    gibs.visible = boomRing.visible = true
    boomRing.position.set(at.x, B + 0.14, at.z)
    for (let i = 0; i < gibCount; i++) {
      const st = gibState[i]
      const ang = Math.random() * PI * 2
      const spd = 2.5 + Math.random() * 11
      st.p.set(at.x + (Math.random() - 0.5) * 0.6, at.y + 0.6 + Math.random() * 1.1, at.z + (Math.random() - 0.5) * 0.6)
      st.v.set(Math.cos(ang) * spd, 2.8 + Math.random() * 7.5, Math.sin(ang) * spd)
      st.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
      st.s.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
      st.sc = 0.45 + Math.random() * 0.95
    }
    puffs.puff(at, 18, 3.6, 4.0)
    puffs.puff(vec(0, B + 1.4, -61.0), 10, 3.6, 2.8)
    sounds.kingExplode(1)
    sounds.stoneDoor(0.85, pan(vec(0, B, -61)), false)
    director.jolt(1, '#6a1208')
    quake = Math.max(quake, 1.5)
  }

  function updateBoom(dt) {
    if (boomAge < 3.6) {
      boomAge += dt
      for (let i = 0; i < gibCount; i++) {
        const st = gibState[i]
        st.v.y -= 15 * dt
        st.p.addScaledVector(st.v, dt)
        st.r.addScaledVector(st.s, dt)
        const f = floorAt(st.p.x, st.p.z) + 0.08
        if (st.p.y < f) {
          st.p.y = f
          st.v.x *= 0.55
          st.v.z *= 0.55
          st.v.y = Math.abs(st.v.y) * 0.25
          st.s.multiplyScalar(0.5)
        }
        const fade = 1 - smoothstep(boomAge, 2.6, 3.6)
        gibS.setScalar(st.sc * fade)
        gibM4.compose(st.p, gibQ4.setFromEuler(gibE4.set(st.r.x, st.r.y, st.r.z)), gibS)
        gibs.setMatrixAt(i, gibM4)
      }
      gibs.instanceMatrix.needsUpdate = true
      const rk = clamp(boomAge / 0.85, 0, 1)
      boomRing.scale.setScalar(0.6 + ease(rk) * 16)
      boomRingMat.opacity = (1 - rk) * 0.95
      boomRing.visible = rk < 1
      if (boomAge >= 3.6) gibs.visible = false
    }
    if (exploded && world.b2EntryWall && b2EntryPos < 1) {
      b2EntryPos = Math.min(1, b2EntryPos + dt / 1.8)
      world.b2EntryWall.position.y = B - ease(b2EntryPos) * 4.3
      world.b2EntryWall.position.x = (Math.random() - 0.5) * 0.06 * (1 - b2EntryPos)
      if (b2EntryPos >= 1) world.b2EntryWall.visible = false
    }
  }
  // Upside down on the dais, resting on its raised crown.
  const lidEnd = () => king && { position: vec(king.rest.x + 3, B + dais.h + 0.25, king.rest.z + 0.5), rotation: new T.Euler(0, 0.25, -PI + 0.06) }
  function awaken(instant) {
    awakened = true
    if (!king) return
    if (instant) {
      const end = lidEnd()
      king.lid.position.copy(end.position)
      king.lid.rotation.copy(end.rotation)
      king.chains.visible = false
      for (const { t } of sealRest) t.removeFromParent()
      return
    }
    lidFlight = { age: 0 }
    quake = 1.4
    lampsOutAt = 0
    director.stutter(2.2)
    const pos = king.rest.clone()
    sounds.quake(1)
    sounds.crack(1, pan(pos))
    puffs.puff(pos, 10, 2.5, 3)
    for (const { c } of chainRest) {
      const out = vec(c.position.x - pos.x, 0, c.position.z - pos.z).normalize()
      bits.toss(c, vec(out.x * (2 + Math.random() * 4), 2 + Math.random() * 4, out.z * (2 + Math.random() * 4) + (Math.random() - 0.5) * 2),
        vec(Math.random() * 12, Math.random() * 12, Math.random() * 12))
    }
    for (const { t } of sealRest) {
      scene.attach(t)
      bits.toss(t, vec((Math.random() - 0.5) * 3, 2.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3),
        vec((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8), true)
    }
  }
  function flyLid(dt) {
    if (!lidFlight || !king) return
    const t = (lidFlight.age += dt)
    const lid = king.lid, rest = king.rest, end = lidEnd()
    if (t < 0.3) {
      // The lid shudders and lifts against the chains.
      lid.position.set(rest.x + (Math.random() - 0.5) * 0.05, rest.y + t * 0.6, rest.z + (Math.random() - 0.5) * 0.05)
      lid.rotation.set((Math.random() - 0.5) * 0.06, 0, (Math.random() - 0.5) * 0.06)
      return
    }
    const u = Math.min(1, (t - 0.3) / 0.75)
    const from = vec(rest.x, rest.y + 0.18, rest.z)
    lid.position.lerpVectors(from, end.position, u)
    lid.position.y += Math.sin(u * PI) * 2.2
    lid.rotation.set(0, end.rotation.y * u, end.rotation.z * ease(u))
    if (u >= 1) {
      lidFlight = null
      sounds.thud(1, pan(end.position))
      sounds.stone(0.8, pan(end.position))
      puffs.puff(end.position, 8, 3, 2.6)
      quake = Math.max(quake, 0.6)
    }
  }
  function burstCoffin(ghoul, instant) {
    let best = null, near = 2.2
    for (const [key, lid] of world.lids) {
      const d = Math.hypot(lid.x - ghoul.x, lid.z - ghoul.z)
      if (d < near && !opened.has(key)) { near = d; best = key }
    }
    if (best === null) return
    opened.add(best)
    const lid = world.lids.get(best)
    const side = (lid.x * 7 + lid.z * 3) % 2 < 1 ? 1 : -1
    const box = lid.lid.children[0].geometry.parameters
    const across = vec(Math.cos(lid.yaw), 0, -Math.sin(lid.yaw)).multiplyScalar(side * (box.width + 0.25))
    const end = vec(lid.x + across.x, B + 0.09, lid.z + across.z)
    const flight = { lid, from: lid.rest.clone(), end, side, age: instant ? 1 : 0 }
    if (instant) {
      lid.lid.position.copy(end)
      lid.lid.rotation.set(0, lid.yaw + side * 0.3, 0)
      return
    }
    lidFlights.push(flight)
    sounds.crack(0.9 * level(end), pan(end))
    sounds.growl(0.8 * level(end), pan(end), 0.8)
    puffs.puff(lid.rest, 6, 1.5, 1.8)
  }
  function flyLids(dt) {
    for (let i = lidFlights.length - 1; i >= 0; i--) {
      const f = lidFlights[i]
      const u = Math.min(1, (f.age += dt) / 0.55)
      f.lid.lid.position.lerpVectors(f.from, f.end, ease(u))
      f.lid.lid.position.y += Math.sin(u * PI) * 0.9
      f.lid.lid.rotation.set(0, f.lid.yaw + f.side * 0.3 * u, f.side * Math.sin(u * PI) * 1.2)
      if (u >= 1) {
        lidFlights.splice(i, 1)
        sounds.thud(0.8 * level(f.end), pan(f.end))
        puffs.puff(f.end, 5, 1.6, 1.8)
      }
    }
  }

  // Sound placement relative to the camera.
  function pan(p) {
    const dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, dz)
    const yaw = camera.rotation.y
    return clamp((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / (d + 0.01), -1, 1)
  }
  function level(p, falloff = 0.12) {
    const d = Math.hypot(p.x - camera.position.x, (p.y - camera.position.y) * 1.6, p.z - camera.position.z)
    return 1 / (1 + d * falloff)
  }

  // Bodies. Raiders reuse the soldier model; the dead have their own rigs.
  // The masters keep one body from their entrance to their death.
  function actor(kind) {
    if (MASTER.has(kind)) {
      const body = createMaster(kind)
      const a = {
        kind, root: body.root, head: body.head, growl: 0, pitch: { monk: 0.78, taoist: 0.9, hunter: 1 }[kind], foot: 0,
        fire: () => body.fire(), hurt: () => body.hurt(),
        dispose() {
          if (cast.get(kind) === a) cast.delete(kind)
          body.dispose()
        },
        update(dt, p, moving) {
          const at = ritual.place(kind)
          if (at) {
            body.root.position.set(at.x, at.y, at.z)
            body.root.rotation.y = at.yaw
          }
          const s = ritual.situation(p, moving)
          body.update(dt, s)
          // No footsteps on a cloud, a sword or a motorbike.
          if (s.mode === 'ride') a.foot = 0.3
          if (s.turned && !a.growl) a.growl = 1 + Math.random() * 2
        },
      }
      cast.set(kind, a)
      return a
    }
    if (kind === 'cursed') {
      const soldier = createSoldier('cursed')
      return {
        kind, root: soldier.root, fire: w => soldier.fire(w), hurt() {}, dispose: () => soldier.dispose(),
        growl: 0.6 + Math.random() * 1.8, pitch: 0.78 + Math.random() * 0.44,
        update(dt, p, moving) {
          const dead = !p.hp || p.role === 'dead'
          soldier.update(dt, { moving: dead ? 0 : moving, crouch: false, pitch: p.pitch, dead, weapon: 'claw', grounded: !p.vy, grin: 1 })
        },
      }
    }
    if (kind === 'raider') {
      const soldier = createSoldier('raider')
      let clock = 0
      return {
        kind, root: soldier.root, fire: w => soldier.fire(w), hurt() {}, dispose: () => soldier.dispose(), growl: 0,
        update(dt, p, moving) {
          clock += dt
          const dead = !p.hp || p.role === 'dead'
          soldier.update(dt, { moving: dead ? 0 : moving, crouch: p.crouch, pitch: p.pitch, dead, weapon: p.weapon, grounded: !p.vy })
          // The bitten shake as the curse takes them.
          const fit = p.role === 'bitten' ? 1 - p.turn / 2 : 0
          soldier.root.rotation.z = Math.sin(clock * 37) * 0.07 * fit
          soldier.root.rotation.x = Math.sin(clock * 23) * 0.05 * fit
        },
      }
    }
    const body = createUndead(kind)
    return {
      kind, root: body.root, fire: () => body.fire(), hurt: () => body.hurt(), dispose: () => body.dispose(),
      growl: 1 + Math.random() * 4, pitch: kind === 'king' ? 0.55 : kind === 'ghoul' ? 0.8 + Math.random() * 0.15 : 0.9 + Math.random() * 0.3,
      update(dt, p, moving) {
        const rise = kind === 'king' && stage === 'rising' ? smoothstep(TIMES.rising - stageTime, 0.5, 2.3) : 1
        body.update(dt, { moving, pitch: p.pitch, down: p.down > 0, rise, flash: p.flash, feeding: p.speed === 0 && p.down <= 0 })
      },
    }
  }

  // Local stage clock: state.time only arrives with each snapshot.
  let lastState = null, stageTime = 0, stage = 'bell', round = null, clock = 0, seen = new Set(), wasStage = null
  let pearlSeen = 0
  function update(dt, state, me, view) {
    clock += dt
    const z = state.zombie
    if (!z) return
    if (state !== lastState) {
      lastState = state
      stageTime = state.time
    } else stageTime = Math.max(0, stageTime - dt)
    if (round !== state.round) {
      round = state.round
      restoreTomb()
      seen = new Set(state.players.filter(p => p.kind === 'ghoul').map(p => p.id))
      for (const p of state.players) if (p.kind === 'ghoul') burstCoffin(p, true)
      wasStage = z.stage
      if (!CALM.has(z.stage)) awaken(true)
      if (z.kingExploded) triggerKingExplosion(vec(0, B + 1.5, -57.5), true)
      if (z.b2Door === 'shut') {
        b2GateState = 'shut'
        b2GateY = B2
        if (world.b2Gate) world.b2Gate.position.y = B2
      }
    }
    stage = z.stage
    if (z.stage !== wasStage) {
      if (z.stage === 'rising' && !awakened) awaken(false)
      if (CALM.has(z.stage) && awakened) restoreTomb()
      if (CINE.has(z.stage)) {
        if (z.stage === 'crash') {
          crashStart.pos.copy(heli.root.visible ? heli.root.position : vec(pad.x, 24, pad.z))
          crashStart.yaw = heli.root.visible ? heli.root.rotation.y : LAND_YAW
        }
        cineClock = z.twistTime ?? 0
        lastCineSnap = z.twistTime ?? 0
        nextTwistLaugh = Math.max(4.8, cineClock + 1.8)
        cineCues.clear()
      }
      wasStage = z.stage
    }
    if (z.kingExploded && !exploded) {
      const kp = state.players.find(p => p.kind === 'king')
      const at = kp ? (view.where(kp.id) ?? kp) : map.zombie.king
      triggerKingExplosion(vec(at.x, Math.max(B + 0.5, at.y ?? B + 1.5), at.z), false)
    }
    // B2 heavy stone gate: slams down when entering B2, grinds up when unlocked.
    if (z.b2Door !== b2GateState) {
      const prevDoor = b2GateState
      b2GateState = z.b2Door
      if (b2GateState === 'shut' && prevDoor !== 'shut') {
        const doorAt = vec(0, B2 + 1.5, -78.0)
        sounds.stoneDoor(1, pan(doorAt), true)
        puffs.puff(vec(0, B2 + 0.4, -78.2), 12, 3.6, 2.6)
        director.jolt(0.75, '#1a2c10')
        quake = Math.max(quake, 0.9)
        // Chorus of eerie grinning laughter right as the door slams shut.
        for (let i = 0; i < 3; i++) {
          setTimeout(() => sounds.creepyLaugh(0.62, (i - 1) * 0.7, 0.8 + i * 0.16), 380 + i * 240)
        }
      } else if (b2GateState === 'open' && prevDoor === 'shut') {
        const doorAt = vec(0, B2 + 1.5, -78.0)
        sounds.stoneDoor(0.85, pan(doorAt), false)
        puffs.puff(vec(0, B2 + 0.4, -78.2), 8, 3.2, 2.2)
        quake = Math.max(quake, 0.35)
      }
    }
    if (world.b2Gate) {
      const targetY = b2GateState === 'shut' ? B2 : B2 + 3.95
      const speed = b2GateState === 'shut' ? 14 : 1.9
      b2GateY += Math.sign(targetY - b2GateY) * Math.min(Math.abs(targetY - b2GateY), speed * dt)
      world.b2Gate.position.y = b2GateY
    }
    for (const p of state.players) {
      if (p.kind !== 'ghoul' || seen.has(p.id)) continue
      seen.add(p.id)
      burstCoffin(p, false)
    }
    flyLid(dt)
    flyLids(dt)
    updateBoom(dt)
    bits.update(dt)
    puffs.update(dt)
    // The king's roar, a moment after the lid flies.
    if (stage === 'rising' && !roared && TIMES.rising - stageTime > 0.9) {
      roared = true
      const k = state.players.find(p => p.kind === 'king')
      sounds.roar(1, k ? pan(k) : 0)
      quake = Math.max(quake, 1)
    }
    if (lampsOutAt >= 0) {
      lampsOutAt += dt
      const tomb = world.lamps.filter(l => l.y < -1)
      if (lampsOutAt < 0.2) for (const l of tomb) world.setLamp(l.i, false)
      else if (lampsOutAt > 1.6) {
        for (const l of tomb) world.setLamp(l.i, true)
        lampsOutAt = -1
      }
    }
    quake = Math.max(0, quake - dt * 0.7)
    director.update(dt, state, me)

    // Pearl: on the altar, in a carrier's hands, or resting on the B2 altar during the flashback.
    const t = z.treasure
    const carrier = t.carrier && state.players.find(p => p.id === t.carrier)
    const inTruthB2 = stage === 'truth' && cineClock < 9.2
    const mine = !inTruthB2 && !CINE.has(stage) && carrier && carrier.id === me.id && me.role === 'human'
    pearl.visible = inTruthB2 || (!CINE.has(stage) && !(carrier && carrier.role === 'escaped'))
    if (inTruthB2) {
      const b2t = map.zombie.b2.treasure
      pearl.position.set(b2t.x, b2t.y + 0.16 + Math.sin(clock * 1.6) * 0.03, b2t.z)
    } else if (mine) {
      pearl.position.set(-0.2, -0.26, -0.48).applyQuaternion(camera.quaternion).add(camera.position)
    } else if (carrier) {
      const at = view.where(carrier.id)
      if (at) pearl.position.set(at.x - Math.sin(at.yaw) * 0.35, at.y + 1.12, at.z - Math.cos(at.yaw) * 0.35)
      else pearl.position.set(t.x, t.y, t.z)
    } else pearl.position.set(t.x, t.y + (t.home ? 0.14 : 0) + Math.sin(clock * 1.6) * 0.03, t.z)
    const pulse = 0.82 + 0.18 * Math.sin(clock * 3.2)
    const realBoost = t.real || inTruthB2 ? 1.45 : 1
    orb.scale.setScalar(t.real || inTruthB2 ? 1.25 : 1)
    orb.material.color.setRGB(0.85 * pulse + 0.1, 1, 0.95)
    aura.scale.setScalar((mine ? 0.5 : 1.25 * realBoost) * pulse)
    pearlLight.intensity = (mine ? 3 : 6 * realBoost) * pulse
    // The cursed pearl calls the curious, and whispers to whoever holds it.
    if (mine && (pearlSeen -= dt) <= 0) {
      pearlSeen = 7 + Math.random() * 6
      sounds.whisper(0.35, (Math.random() - 0.5) * 0.6)
    }

    // Place helicopter first so child passengers in `truth` & `clear` use up-to-date transforms.
    if (CINE.has(stage)) {
      if (z.twistTime !== lastCineSnap) {
        lastCineSnap = z.twistTime
        const err = z.twistTime - cineClock
        cineClock += Math.abs(err) > 0.45 ? err : err * 0.2
      }
      cineClock += dt
    }
    placeHeli(dt, z, stageTime, clock)
    muzzlePulse = Math.max(0, muzzlePulse - dt * 9)

    // Dual-ending cinematic choreography: `twist` (interactive standoff) -> `crash` (GAME OVER) -> `truth` (real flashback), or `clear` (MISSION CLEAR).
    if (stage === 'twist') {
      const tc = cineClock
      hideFlashActors()
      const turnU = ease(clamp((tc - 2.8) / 1.4, 0, 1))
      const turn = turnU * PI + (tc > 4.2 ? Math.sin(tc * 27) * 0.045 : 0)
      const grin = tc < 2.9 ? 0.04 : lerp(0.1, 0.32, ease(clamp((tc - 2.9) / 1.3, 0, 1))) + (tc > 4.2 ? Math.abs(Math.sin(tc * 14)) * 0.14 : 0)
      const tilt = tc < 2.9 ? 0 : 0.15 * turnU + (tc > 4.2 ? Math.sin(tc * 17) * 0.045 : 0)
      const flickerCabin = tc > 2.7 ? (Math.sin(tc * 35) * Math.sin(tc * 11) > -0.35 ? 1 : 0.28) : 1
      const cabColor = tc < 2.8 ? 0xffb470 : tc < 4.2 ? 0xa6ff88 : (Math.sin(tc * 7) > 0 ? 0xa6ff88 : 0xff6252)
      const cabIntensity = (tc < 2.8 ? 2.4 : lerp(2.6, 4.4, turnU)) * flickerCabin
      heli.setPilot({ turn, tilt, grin, light: cabIntensity, color: cabColor, horror: true, slump: 0 })
      if (tc >= 2.8) cineOnce('neckCrack', () => sounds.neckCrack(0.95))
      if (tc >= 4.2) {
        cineOnce('pilotSting', () => {
          sounds.twistSting(1)
          sounds.creepyLaugh(0.85, 0, 0.78)
          director.jolt(0.75, '#3b0907')
          nextTwistLaugh = tc + 2.3
        })
        if (tc >= nextTwistLaugh) {
          nextTwistLaugh = tc + 2.1 + Math.random() * 1.4
          sounds.creepyLaugh(0.74, (Math.random() - 0.5) * 0.28, 0.72 + Math.random() * 0.18)
        }
      }
      Object.assign(cinematic, {
        active: true, stage: 'twist', black: 0, card: '', cardTone: '', cardAlpha: 0,
        hideActors: false, canShoot: tc >= 4.2, showHand: tc >= 3.2, calm: false, bubble: null,
      })
    } else if (stage === 'crash') {
      const tc = cineClock
      hideFlashActors()
      const slump = ease(clamp(tc / 0.55, 0, 1))
      const strobe = Math.sin(tc * 24) > 0 ? 5.2 : 0.45
      heli.setPilot({
        turn: PI * (1 - slump * 0.38), tilt: 0.22 * slump, grin: 0.22,
        light: tc < 2.2 ? strobe : 0, color: 0xff2818, horror: true, slump,
      })
      cineOnce('crashStart', () => {
        director.jolt(1, '#8a0806')
        sounds.alarm(0.9)
      })
      if (tc >= 2.2) cineOnce('crashHit', () => sounds.heliCrash(1))
      const cardIn = clamp((tc - 2.45) / 0.45, 0, 1)
      const cardOut = 1 - clamp((tc - 4.15) / 0.55, 0, 1)
      Object.assign(cinematic, {
        active: true, stage: 'crash', black: tc >= 2.2 ? 1 : 0,
        card: tc >= 2.45 ? 'GAME OVER' : '', cardTone: 'over', cardAlpha: cardIn * cardOut,
        hideActors: true, canShoot: false, showHand: false, calm: false, bubble: null,
      })
    } else if (stage === 'truth') {
      const tc = cineClock
      const protag = getFlashProtag()
      const names = state.players.filter(p => p.kind === 'raider' && p.id !== me.id).map(p => p.name)
      const speakerName = names[0] || '阿龍'
      let bubble = null
      if (tc < 9.2) {
        // Shots 1 & 2: Basement Floor 2 under warm normal torchlight.
        attachTo(protag, scene)
        protag.root.visible = true
        protag.root.position.set(0, B2 + 0.4, -88.3)
        ensureFlashCrew(TRUTH_CREW.length)
        if (tc < 4.4) {
          // Shot 1: Protagonist suddenly gets possessed in place; normal teammates walk over worried.
          if (tc >= 0.7) cineOnce('t1laugh1', () => sounds.creepyLaugh(0.55, 0, 0.94))
          if (tc >= 2.6) cineOnce('t1laugh2', () => sounds.creepyLaugh(0.62, 0, 0.88))
          protag.root.rotation.set(0, PI, 0)
          protag.update(dt, { possessed: true, armed: true, weapon: 'rifle', pitch: -0.32, grin: 0.92, grounded: true })
          const walkU = ease(clamp(tc / 3.6, 0, 1))
          const stepAmt = tc < 3.5 ? 0.28 : 0
          for (let i = 0; i < flashCrew.length; i++) {
            const s = flashCrew[i]
            if (i >= TRUTH_CREW.length) { s.root.visible = false; continue }
            const slot = TRUTH_CREW[i]
            attachTo(s, scene)
            s.root.visible = true
            const px = lerp(slot.sx, slot.wx, walkU), pz = lerp(slot.sz, slot.wz, walkU)
            s.root.position.set(px, B2, pz)
            s.root.rotation.set(0, Math.atan2(px, pz + 88.3), 0)
            s.update(dt, { moving: stepAmt, pitch: -0.38, weapon: 'rifle', grounded: true })
          }
          if (tc >= 0.9 && tc < 4.0) {
            const lead = flashCrew[0].root.position
            bubble = { speaker: speakerName, role: 'ally', text: '你怎麼了？還好嗎？', x: lead.x, y: lead.y + 1.95, z: lead.z }
          }
          revealLight.position.set(0, B2 + 2.9, -85.4)
          revealLight.color.setHex(0xffc88a)
          revealLight.distance = 16
          revealLight.intensity = 11.5
        } else {
          // Shot 2: Possessed protagonist suddenly opens fire and slaughters all normal teammates.
          const targetIdx = clamp(Math.floor((tc - 4.4) / 0.75), 0, TRUTH_CREW.length - 1)
          const tgt = TRUTH_CREW[targetIdx]
          const aimYaw = Math.atan2(-tgt.wx, -(tgt.wz + 88.3)) + Math.sin(tc * 11) * 0.14
          protag.root.rotation.set(0, aimYaw, 0)
          for (let k = 0; k < TRUTH_SHOTS.length; k++) {
            if (tc >= TRUTH_SHOTS[k]) cineOnce('t2shot' + k, () => {
              protag.fire('rifle')
              gunshot('rifle', 3.5, 0)
              muzzlePulse = 1
            })
          }
          if (tc >= 4.95) cineOnce('t2scream', () => sounds.scream(0.5, -0.25))
          if (tc >= 5.2) cineOnce('t2laugh1', () => sounds.creepyLaugh(0.75, 0, 0.9))
          if (tc >= 7.1) cineOnce('t2laugh2', () => sounds.creepyLaugh(0.8, 0.1, 0.84))
          protag.update(dt, { possessed: true, armed: true, weapon: 'rifle', pitch: -0.08, grin: 1, grounded: true })
          for (let i = 0; i < flashCrew.length; i++) {
            const s = flashCrew[i]
            if (i >= TRUTH_CREW.length) { s.root.visible = false; continue }
            const slot = TRUTH_CREW[i]
            attachTo(s, scene)
            s.root.visible = true
            s.root.position.set(slot.wx, B2, slot.wz)
            s.root.rotation.set(0, Math.atan2(slot.wx, slot.wz + 88.3), 0)
            s.update(dt, { moving: 0, pitch: -0.25, weapon: 'rifle', dead: tc >= slot.dieAt, grounded: true })
          }
          revealLight.position.set(0.2, B2 + 2.6, -86.6)
          revealLight.color.setHex(muzzlePulse > 0.2 ? 0xffdb9c : 0xffbe7c)
          revealLight.distance = 17
          revealLight.intensity = 10.5 + muzzlePulse * 14
        }
        heli.setPilot({ turn: 0, tilt: 0, grin: 0, light: 0, horror: false, slump: 0 })
      } else if (tc < 12.8) {
        // Shot 3: Possessed protagonist sprints across the moonlit graveyard straight into the idling helicopter, laughing wildly.
        for (const s of flashCrew) { s.root.visible = false; attachTo(s, scene) }
        attachTo(protag, scene)
        protag.root.visible = true
        const u = clamp((tc - 9.2) / 3.4, 0, 1)
        const px = lerp(15.6, 22.8, u), pz = lerp(38.2, 46.6, u)
        protag.root.position.set(px, 0, pz)
        protag.root.rotation.set(0, Math.atan2(-(22.8 - 15.6), -(46.6 - 38.2)), 0)
        protag.update(dt, { moving: 1, armed: true, possessed: false, weapon: 'rifle', pitch: 0.05, grin: 1, grounded: true })
        heli.setPilot({ turn: 0, tilt: 0, grin: 0, light: 7.5, color: 0xffc67d, horror: false, slump: 0 })
        revealLight.position.set(lerp(px, pad.x, 0.42) - 1.5, 3.6, lerp(pz, pad.z, 0.42) + 1.8)
        revealLight.color.setHex(0xe0eaff)
        revealLight.distance = 22
        revealLight.intensity = 14
        if (tc >= 9.4) cineOnce('t3laugh1', () => sounds.creepyLaugh(0.8, 0, 0.92))
        if (tc >= 11.1) cineOnce('t3laugh2', () => sounds.creepyLaugh(0.85, 0.12, 0.86))
      } else {
        // Shot 4: Inside the helicopter — normal pilot glances back worriedly, and protagonist immediately shoots him dead.
        for (const s of flashCrew) { s.root.visible = false; attachTo(s, scene) }
        attachTo(protag, heli.root)
        protag.root.visible = true
        protag.root.position.set(-0.56, 0.66, -0.05)
        protag.root.rotation.set(0, -0.44, 0)
        const raiseU = ease(clamp((tc - 15.1) / 0.7, 0, 1))
        const shotPilot = tc >= 16.0
        if (shotPilot) {
          cineOnce('t4shoot', () => {
            protag.fire('rifle')
            gunshot('rifle', 1.2, 0)
            sounds.alarm(0.75)
            muzzlePulse = 1
          })
        }
        protag.update(dt, {
          possessed: true, armed: true, seated: true, weapon: 'rifle',
          pitch: lerp(-0.32, 0.04, raiseU), grin: 1, headYaw: -0.15, grounded: true,
        })
        const lookBack = ease(clamp((tc - 13.0) / 1.1, 0, 1))
        const slump = shotPilot ? ease(clamp((tc - 16.0) / 0.55, 0, 1)) : 0
        const cabColor = shotPilot ? (Math.sin(tc * 22) > 0 ? 0xff2c1a : 0xffaa60) : 0xffc47e
        const cabLight = shotPilot ? (Math.sin(tc * 22) > 0 ? 4.8 : 1.4) : 4.2
        heli.setPilot({
          turn: -2.15 * lookBack * (1 - slump * 0.45),
          tilt: 0.15 * slump, grin: 0, light: cabLight + muzzlePulse * 8, color: cabColor,
          horror: false, slump,
        })
        heli.root.updateMatrixWorld(true)
        tmpWorld.set(0.2, 1.85, -0.45).applyMatrix4(heli.root.matrixWorld)
        revealLight.position.copy(tmpWorld)
        revealLight.color.setHex(muzzlePulse > 0.2 ? 0xffdfa2 : 0xffcc8e)
        revealLight.distance = 6
        revealLight.intensity = 2.6 + muzzlePulse * 10
        if (tc >= 13.5 && tc < 16.0) {
          tmpWorld.set(0, 1.72, -1.42).applyMatrix4(heli.root.matrixWorld)
          bubble = { speaker: '駕駛員', role: 'pilot', text: '你還好嗎？其他人呢？', x: tmpWorld.x, y: tmpWorld.y, z: tmpWorld.z }
        }
      }
      const fadeIn = 1 - clamp(tc / 0.45, 0, 1)
      const fadeOut = ease(clamp((tc - 18.0) / 1.7, 0, 1))
      Object.assign(cinematic, {
        active: true, stage: 'truth', black: Math.max(fadeIn, fadeOut),
        card: '', cardTone: '', cardAlpha: 0,
        hideActors: true, canShoot: false, showHand: false, calm: true, bubble,
      })
    } else if (stage === 'clear') {
      // Pacifist true ending: all normal teammates sit alive inside the helicopter -> MISSION CLEAR.
      const tc = cineClock
      if (flashProtag) { flashProtag.root.visible = false; attachTo(flashProtag, scene) }
      ensureFlashCrew(CLEAR_SEATS.length)
      heli.setPilot({ turn: -0.25 * Math.sin(tc * 0.4), tilt: 0, grin: 0, light: 4.6, color: 0xffcf8a, horror: false, slump: 0 })
      heli.root.updateMatrixWorld(true)
      for (let i = 0; i < flashCrew.length; i++) {
        const s = flashCrew[i]
        if (i >= CLEAR_SEATS.length) { s.root.visible = false; attachTo(s, scene); continue }
        const seat = CLEAR_SEATS[i]
        attachTo(s, heli.root)
        s.root.visible = true
        s.root.position.set(seat.x, 0.66, seat.z)
        s.root.rotation.set(0, seat.yaw, 0)
        s.update(dt, {
          seated: true, relaxed: true, pitch: -0.04,
          headYaw: Math.sin(clock * 0.75 + i * 1.4) * 0.24, grounded: true,
        })
      }
      tmpWorld.set(0, 1.98, 0.75).applyMatrix4(heli.root.matrixWorld)
      revealLight.position.copy(tmpWorld)
      revealLight.color.setHex(0xffd699)
      revealLight.distance = 6.5
      revealLight.intensity = 3.4
      Object.assign(cinematic, {
        active: true, stage: 'clear', black: 0,
        card: tc >= 4.2 ? 'MISSION CLEAR' : '', cardTone: 'clear',
        cardAlpha: ease(clamp((tc - 4.2) / 0.85, 0, 1)),
        hideActors: true, canShoot: false, showHand: false, calm: true, bubble: null,
      })
    } else if (cinematic.active) {
      hideFlashActors()
      heli.setPilot({ turn: 0, tilt: 0, grin: 0, light: 0, horror: true, slump: 0 })
      Object.assign(cinematic, {
        active: false, stage: '', black: 0, card: '', cardTone: '', cardAlpha: 0,
        hideActors: false, canShoot: false, showHand: false, calm: false, bubble: null,
      })
    }

    // Searchlight, then the rite, whose motorbike borrows the searchlight.
    const searching = aimSearch(clock)
    const rited = ritual.update(dt, state, me, view, cast)
    if (!searching && rited.headlight) aimHeadlight(rited.headlight)
    quake = Math.max(quake, rited.quake)

    // The king's glow: fiery flash during detonation, red while hunting, green during poison.
    const k = !CALM.has(stage) && !z.kingExploded && state.players.find(p => p.kind === 'king')
    const kAt = k && view.where(k.id)
    if (boomAge < 1.1) {
      kingLight.color.setHex(0xff5228)
      kingLight.intensity = 55 * (1 - boomAge / 1.1)
      kingLight.distance = 24
      kingLight.position.set(boomPos.x, boomPos.y + 1.4, boomPos.z)
    } else {
      kingLight.distance = 9
      kingLight.color.copy(KING_RED).lerp(POISON, rited.poison)
      kingLight.intensity = kAt ? (k.down > 0 ? 0.8 : 2.6 + rited.poison * 5) * (0.85 + 0.15 * Math.sin(clock * 5.3)) : 0
      if (kAt) kingLight.position.set(kAt.x - Math.sin(kAt.yaw) * 0.6, kAt.y + 1.5, kAt.z - Math.cos(kAt.yaw) * 0.6)
    }

    // Flashlights for the living. Undead, escaped and cinematic views turn it off.
    const living = (me.role === 'human' || me.role === 'bitten') && !cinematic.active
    // Like a real lamp's hotspot, the torch eases off on whatever is right
    // in front of it, so a face at arm's length doesn't burn out to white.
    if (living && !view.spectating) {
      const goal = hotspot(state, view)
      reach += (goal - reach) * (1 - Math.exp(-dt * (goal < reach ? 10 : 4)))
    } else reach = TORCH_REACH
    torch.intensity = living && !view.spectating ? 34 * director.flicker * clamp((reach / TORCH_REACH) ** 1.15, 0.32, 1) : 0
    if (torch.intensity) {
      torch.position.set(0.16, -0.1, 0.05).applyQuaternion(camera.quaternion).add(camera.position)
      torch.target.position.set(0, 0, -10).applyQuaternion(camera.quaternion).add(camera.position)
      torch.target.updateMatrixWorld()
    }
    const crew = []
    for (const p of state.players) {
      const show = (p.role === 'human' || p.role === 'bitten') && p.id !== view.id && view.where(p.id)
      let beam = beams.get(p.id)
      if (!show) {
        if (beam) beam.cone.visible = beam.lens.visible = false
        continue
      }
      beam = beamFor(p.id)
      const at = view.where(p.id)
      const eye = at.y + (p.crouch ? 1.0 : 1.48)
      const dir = vec(-Math.sin(at.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(at.yaw) * Math.cos(p.pitch))
      const origin = vec(at.x + Math.cos(at.yaw) * 0.18, eye, at.z - Math.sin(at.yaw) * 0.18).addScaledVector(dir, 0.3)
      // Bitten raiders' torches die as they turn.
      const power = p.role === 'bitten' ? (Math.random() < 0.3 ? 0.1 : 0.7) : 1
      beam.cone.visible = beam.lens.visible = true
      beam.cone.position.copy(origin)
      beam.cone.lookAt(origin.clone().add(dir))
      beam.cone.scale.set(2.4, 2.4, 9)
      const toCam = camera.position.clone().sub(origin)
      const d = toCam.length()
      const facing = Math.max(0, toCam.normalize().dot(dir))
      beam.lens.position.copy(origin)
      beam.lens.scale.setScalar((0.14 + facing * facing * 0.5) * power * Math.min(1, 4 / Math.max(1, d * 0.3)))
      crew.push({ origin, dir, d: origin.distanceTo(camera.position), power })
    }
    for (const [id, beam] of beams) {
      if (!state.players.some(p => p.id === id)) {
        scene.remove(beam.cone, beam.lens)
        beams.delete(id)
      }
    }
    crew.sort((a, b) => a.d - b.d)
    crewLights.forEach((light, i) => {
      const c = crew[i]
      if (!c || c.d > 30) {
        light.intensity = 0
        return
      }
      light.intensity = 40 * c.power * smoothstep(30 - c.d, 0, 6)
      light.position.copy(c.origin)
      light.target.position.copy(c.origin).addScaledVector(c.dir, 8)
      light.target.updateMatrixWorld()
    })

    // Sound: wind outside, the tomb's drone underground, a drum while hunted.
    let nearest = Infinity
    const alive = me.role === 'human' || me.role === 'bitten'
    if (alive) {
      for (const p of state.players) {
        if ((p.role === 'zombie' || p.role === 'king') && p.hp > 0 && look(p, stage)) {
          nearest = Math.min(nearest, Math.hypot(p.x - me.x, (p.y - me.y) * 1.5, p.z - me.z))
        }
      }
    }
    const under = clamp((-camera.position.y - 0.5) / 2, 0, 1)
    const awake = !CALM.has(stage)
    const inCine = CINE.has(stage)
    const hunted = inCine || stage === 'b2open' ? 0 : awake && alive ? Math.max(0.3, 1 - nearest / 20) : awake ? 0.25 : 0
    const heliDistance = heli.root.visible ? heli.root.position.distanceTo(camera.position) : Infinity
    let cineRotor = null, cineOut = null, cineIn = null
    if (stage === 'twist') { cineRotor = 0.55; cineOut = 1; cineIn = 0 }
    else if (stage === 'crash') { cineRotor = cineClock < 2.2 ? 0.7 : 0; cineOut = cineClock < 2.2 ? 1 : 0; cineIn = 0 }
    else if (stage === 'truth') {
      const fade = 1 - clamp((cineClock - 18.0) / 1.8, 0, 1)
      cineRotor = cineClock < 9.2 ? 0 : (cineClock < 12.8 ? 0.35 : 0.5) * fade
      cineOut = cineClock < 9.2 ? 0 : 0.7 * fade
      cineIn = cineClock < 9.2 ? 0.65 : 0
    } else if (stage === 'clear') { cineRotor = 0.42; cineOut = 0.7; cineIn = 0 }
    ambience({
      outside: cineOut !== null ? cineOut : 1 - under,
      inside: cineIn !== null ? cineIn : under,
      chase: state.phase === 'end' || inCine ? 0 : hunted,
      rotor: cineRotor !== null ? cineRotor : heli.root.visible ? clamp(1.6 / (1 + heliDistance * 0.045), 0, 1) * 0.55 * (under ? 0.4 : 1) : 0,
      rotorPan: heli.root.visible ? pan(heli.root.position) : 0,
      heart: alive && !cinematic.active ? clamp(1 - nearest / 11, 0, 1) : 0,
      seal: rited.hum,
    })
  }

  // Voices for undead & cursed NPCs near the camera.
  function voice(a, p, dt) {
    if (!a.growl || p.down > 0 || !p.hp || p.role === 'dead' || (p.kind === 'king' && CALM.has(stage))) return
    if ((a.growl -= dt) > 0) return
    if (a.kind === 'cursed') {
      a.growl = 1.4 + Math.random() * 2.6
      const l = level(p, 0.12)
      if (l > 0.08) sounds.creepyLaugh(l * 0.68, pan(p), a.pitch)
      return
    }
    a.growl = (p.kind === 'king' ? 2.5 : 3) + Math.random() * 5
    const l = level(p, 0.16)
    if (l > 0.08) sounds.growl(l * (p.kind === 'king' ? 1 : 0.7), pan(p), a.pitch)
  }

  // Cinematic camera controller for `twist`, `crash`, `truth` (4 visual shots), and `clear`.
  function applyCinematicCamera(cam) {
    if (!cinematic.active) return false
    const tc = cineClock
    if (stage === 'twist') {
      heli.root.updateMatrixWorld(true)
      const zoomU = ease(clamp((tc - 2.8) / 1.6, 0, 1))
      const jitter = tc > 4.2 ? 0.012 : 0.004
      camLocalPos.set(
        lerp(0.12, 0.02, zoomU) + Math.sin(tc * 37) * jitter,
        lerp(1.62, 1.50, zoomU) + Math.cos(tc * 31) * jitter,
        lerp(0.22, -0.58, zoomU),
      )
      camLocalLook.set(0, lerp(1.50, 1.45, zoomU), -1.43)
      camWorldPos.copy(camLocalPos).applyMatrix4(heli.root.matrixWorld)
      camWorldLook.copy(camLocalLook).applyMatrix4(heli.root.matrixWorld)
      cam.position.copy(camWorldPos)
      cam.lookAt(camWorldLook)
      cam.fov = lerp(64, 44, zoomU)
      cam.updateProjectionMatrix()
    } else if (stage === 'crash') {
      heli.root.updateMatrixWorld(true)
      const u = clamp(tc / 2.2, 0, 1)
      const j = 0.035 + 0.055 * u
      camLocalPos.set(0.06 + Math.sin(tc * 53) * j, 1.72 + Math.cos(tc * 47) * j, -0.58)
      camLocalLook.set(Math.sin(tc * 29) * 0.14, 1.36 - 0.14 * u, -2.2)
      camWorldPos.copy(camLocalPos).applyMatrix4(heli.root.matrixWorld)
      camWorldLook.copy(camLocalLook).applyMatrix4(heli.root.matrixWorld)
      cam.position.copy(camWorldPos)
      cam.lookAt(camWorldLook)
      cam.fov = lerp(54, 74, u)
      cam.updateProjectionMatrix()
    } else if (stage === 'truth') {
      if (tc < 4.4) {
        // Shot 1: Medium 3/4 shot in B2 separating worried `阿龍` on the left from the possessed protagonist center-right.
        const u = ease(clamp(tc / 4.2, 0, 1))
        cam.position.set(lerp(1.85, 1.32, u), B2 + lerp(1.88, 1.82, u), lerp(-83.6, -85.1, u))
        cam.lookAt(lerp(-0.48, -0.32, u), B2 + 1.62, -87.4)
        cam.fov = lerp(54, 48, u)
        cam.updateProjectionMatrix()
      } else if (tc < 9.2) {
        // Shot 2: Wide dramatic angle capturing the protagonist gunning down the entire squad.
        const u = ease(clamp((tc - 4.4) / 4.6, 0, 1))
        cam.position.set(lerp(3.8, 2.35, u), B2 + lerp(2.55, 2.25, u), lerp(-82.1, -83.4, u))
        cam.lookAt(-0.15, B2 + 1.25, -86.6)
        cam.fov = 56
        cam.updateProjectionMatrix()
      } else if (tc < 12.8) {
        // Shot 3: Wide moonlit graveyard shot showing BOTH the sprinting grinning protagonist AND the lit waiting helicopter.
        const u = clamp((tc - 9.2) / 3.4, 0, 1)
        const px = lerp(15.6, 22.8, u), pz = lerp(38.2, 46.6, u)
        cam.position.set(14.8, 2.35, 48.0)
        cam.lookAt(lerp(px, pad.x - 0.5, 0.52), 1.6, lerp(pz, pad.z - 0.5, 0.52))
        cam.fov = 58
        cam.updateProjectionMatrix()
      } else {
        // Shot 4: Open-doorway 2-shot framing BOTH the possessed protagonist's grinning face (left) & worried normal pilot (right).
        heli.root.updateMatrixWorld(true)
        const u = ease(clamp((tc - 12.8) / 3.0, 0, 1))
        const j = tc >= 16.0 ? 0.025 * clamp((tc - 16.0) / 1.5, 0.2, 1) : 0.003
        camLocalPos.set(
          lerp(1.22, 1.12, u) + Math.sin(tc * 41) * j,
          1.58 + Math.cos(tc * 37) * j,
          lerp(-0.26, -0.34, u),
        )
        camLocalLook.set(-0.26, 1.54, -0.78)
        camWorldPos.copy(camLocalPos).applyMatrix4(heli.root.matrixWorld)
        camWorldLook.copy(camLocalLook).applyMatrix4(heli.root.matrixWorld)
        cam.position.copy(camWorldPos)
        cam.lookAt(camWorldLook)
        cam.fov = lerp(64, 58, u)
        cam.updateProjectionMatrix()
      }
    } else if (stage === 'clear') {
      // Calm panning cabin view showing all normal teammates seated relaxed & alive inside the helicopter.
      heli.root.updateMatrixWorld(true)
      const u = ease(clamp(tc / 6.0, 0, 1))
      camLocalPos.set(lerp(0.88, 1.06, u), lerp(1.62, 1.64, u), lerp(-0.28, 0.24, u))
      camLocalLook.set(lerp(-0.24, -0.20, u), 1.44, lerp(0.62, 0.44, u))
      camWorldPos.copy(camLocalPos).applyMatrix4(heli.root.matrixWorld)
      camWorldLook.copy(camLocalLook).applyMatrix4(heli.root.matrixWorld)
      cam.position.copy(camWorldPos)
      cam.lookAt(camWorldLook)
      cam.fov = lerp(64, 60, u)
      cam.updateProjectionMatrix()
    }
    return true
  }

  // Where an escaped raider sits: in the cabin behind the pilot before twist.
  function seat() {
    heli.root.updateMatrixWorld()
    return vec(0.15, 1.66, 0.25).applyMatrix4(heli.root.matrixWorld)
  }

  return {
    look: p => look(p, stage), actor, update, voice, seat, applyCinematicCamera,
    get stage() { return stage },
    get awake() { return !CALM.has(stage) },
    get shake() { return cinematic.active ? 0 : Math.max(quake * 0.05, director.shake * 0.04) },
    get heliYaw() { return heli.root.rotation.y },
    get cinematic() { return cinematic },
    jolt: director.jolt,
    // Bullets that stop at the bell swing it.
    shot: (event, shooter) => ritual.shot(event, shooter),
    dispose() {
      silence()
      ritual.dispose()
      bikeBeam.dispose()
      director.dispose()
      puffs.dispose()
      if (flashProtag) flashProtag.dispose()
      for (const s of flashCrew) s.dispose()
      for (const beam of beams.values()) scene.remove(beam.cone, beam.lens)
      coneGeo.dispose()
      coneMat.dispose()
      lensMat.dispose()
      searchCone.material.dispose()
      gibGeo.dispose()
      gibMat.dispose()
      boomRingGeo.dispose()
      boomRingMat.dispose()
      heli.dispose()
      scene.remove(pearl, torch, torch.target, search, search.target, searchCone, kingLight, revealLight, gibs, boomRing, ...crewLights, ...crewLights.map(l => l.target))
      orb.geometry.dispose()
      orb.material.dispose()
      aura.material.dispose()
      torch.shadow.map?.dispose()
      glow.dispose()
    },
  }
}
