import * as T from 'three'
import { createUndead } from './models/undead.js'
import { createSoldier } from './models.js'
import { createHeli } from './models/heli.js'
import { glowTexture } from './world/crypt-art.js'
import { sounds, ambience, silence } from './dread.js'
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
const MASTER = new Set(['monk', 'taoist', 'hunter'])
const KING_RED = new T.Color(0xff2a14), POISON = new T.Color(0x7dff2e)

// What each player looks like. Escaped raiders sit inside the helicopter,
// and the masters are nowhere until the bell calls them.
export function look(p, stage) {
  if (p.role === 'escaped') return null
  if (p.kind === 'king') return CALM.has(stage) ? null : 'king'
  if (p.kind === 'ghoul') return 'ghoul'
  if (MASTER.has(p.kind)) return stage === 'bell' ? null : p.kind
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
  const B = map.bottom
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
  const orb = new T.Mesh(new T.SphereGeometry(0.1, 20, 14), new T.MeshBasicMaterial({ color: 0xe6fff6 }))
  const aura = new T.Sprite(new T.SpriteMaterial({ map: glow, color: 0x6dffd0, transparent: true, depthWrite: false, blending: T.AdditiveBlending }))
  aura.scale.setScalar(1.3)
  const pearlLight = new T.PointLight(0x8dffd9, 0, 9, 1.4)
  // A red glow hangs about the king once he wakes, so he is seen coming.
  const kingLight = new T.PointLight(0xff2a14, 0, 7, 1.5)
  scene.add(kingLight)
  pearl.add(orb, aura, pearlLight)
  scene.add(pearl)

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
    if (kind === 'raider') {
      const soldier = createSoldier('raider')
      let clock = 0
      return {
        kind, root: soldier.root, fire: w => soldier.fire(w), hurt() {}, dispose: () => soldier.dispose(), growl: 0,
        update(dt, p, moving) {
          clock += dt
          soldier.update(dt, { moving, crouch: p.crouch, pitch: p.pitch, dead: false, weapon: p.weapon, grounded: !p.vy })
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
    }
    stage = z.stage
    if (z.stage !== wasStage) {
      if (z.stage === 'rising' && !awakened) awaken(false)
      if (CALM.has(z.stage) && awakened) restoreTomb()
      wasStage = z.stage
    }
    for (const p of state.players) {
      if (p.kind !== 'ghoul' || seen.has(p.id)) continue
      seen.add(p.id)
      burstCoffin(p, false)
    }
    flyLid(dt)
    flyLids(dt)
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

    // Pearl: on the altar, in a carrier's hands or where it fell.
    const t = z.treasure
    const carrier = t.carrier && state.players.find(p => p.id === t.carrier)
    const mine = carrier && carrier.id === me.id && me.role === 'human'
    pearl.visible = !(carrier && carrier.role === 'escaped')
    if (mine) {
      pearl.position.set(-0.2, -0.26, -0.48).applyQuaternion(camera.quaternion).add(camera.position)
    } else if (carrier) {
      const at = view.where(carrier.id)
      if (at) pearl.position.set(at.x - Math.sin(at.yaw) * 0.35, at.y + 1.12, at.z - Math.cos(at.yaw) * 0.35)
      else pearl.position.set(t.x, t.y, t.z)
    } else pearl.position.set(t.x, t.y + (t.home ? 0.12 : 0) + Math.sin(clock * 1.6) * 0.03, t.z)
    const pulse = 0.82 + 0.18 * Math.sin(clock * 3.2)
    orb.material.color.setRGB(0.85 * pulse + 0.1, 1, 0.95)
    aura.scale.setScalar((mine ? 0.5 : 1.25) * pulse)
    pearlLight.intensity = (mine ? 3 : 6) * pulse
    // The cursed pearl calls the curious, and whispers to whoever holds it.
    if (mine && (pearlSeen -= dt) <= 0) {
      pearlSeen = 7 + Math.random() * 6
      sounds.whisper(0.35, (Math.random() - 0.5) * 0.6)
    }

    // Helicopter, then the rite, whose motorbike borrows the searchlight.
    placeHeli(dt, z, stageTime, clock)
    const searching = aimSearch(clock)
    const rited = ritual.update(dt, state, me, view, cast)
    if (!searching && rited.headlight) aimHeadlight(rited.headlight)
    quake = Math.max(quake, rited.quake)

    // The king's red glow turns poison green while he breathes on the masters.
    const k = !CALM.has(stage) && state.players.find(p => p.kind === 'king')
    const kAt = k && view.where(k.id)
    kingLight.color.copy(KING_RED).lerp(POISON, rited.poison)
    kingLight.intensity = kAt ? (k.down > 0 ? 0.8 : 2.6 + rited.poison * 5) * (0.85 + 0.15 * Math.sin(clock * 5.3)) : 0
    if (kAt) kingLight.position.set(kAt.x - Math.sin(kAt.yaw) * 0.6, kAt.y + 1.5, kAt.z - Math.cos(kAt.yaw) * 0.6)

    // Flashlights for the living. Undead and escaped players see without one.
    const living = me.role === 'human' || me.role === 'bitten'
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
    const hunted = awake && alive ? Math.max(0.3, 1 - nearest / 20) : awake ? 0.25 : 0
    const heliDistance = heli.root.visible ? heli.root.position.distanceTo(camera.position) : Infinity
    ambience({
      outside: 1 - under, inside: under, chase: state.phase === 'end' ? 0 : hunted,
      rotor: heli.root.visible ? clamp(1.6 / (1 + heliDistance * 0.045), 0, 1) * 0.55 * (under ? 0.4 : 1) : 0,
      rotorPan: heli.root.visible ? pan(heli.root.position) : 0,
      heart: alive ? clamp(1 - nearest / 11, 0, 1) : 0,
      seal: rited.hum,
    })
  }

  // Undead voices, played by the actor loop for bodies near the camera.
  function voice(a, p, dt) {
    if (!a.growl || p.down > 0 || (p.kind === 'king' && CALM.has(stage))) return
    if ((a.growl -= dt) > 0) return
    a.growl = (p.kind === 'king' ? 2.5 : 3) + Math.random() * 5
    const l = level(p, 0.16)
    if (l > 0.08) sounds.growl(l * (p.kind === 'king' ? 1 : 0.7), pan(p), a.pitch)
  }

  // Where an escaped raider sits: in the open door, looking out.
  function seat() {
    heli.root.updateMatrixWorld()
    return vec(1.3, 1.75, 0.3).applyMatrix4(heli.root.matrixWorld)
  }

  return {
    look: p => look(p, stage), actor, update, voice, seat,
    get stage() { return stage },
    get awake() { return !CALM.has(stage) },
    get shake() { return Math.max(quake * 0.05, director.shake * 0.04) },
    get heliYaw() { return heli.root.rotation.y },
    jolt: director.jolt,
    // Bullets that stop at the bell swing it.
    shot: (event, shooter) => ritual.shot(event, shooter),
    dispose() {
      silence()
      ritual.dispose()
      bikeBeam.dispose()
      director.dispose()
      puffs.dispose()
      for (const beam of beams.values()) scene.remove(beam.cone, beam.lens)
      coneGeo.dispose()
      coneMat.dispose()
      lensMat.dispose()
      searchCone.material.dispose()
      heli.dispose()
      scene.remove(pearl, torch, torch.target, search, search.target, searchCone, kingLight, ...crewLights, ...crewLights.map(l => l.target))
      orb.geometry.dispose()
      orb.material.dispose()
      aura.material.dispose()
      torch.shadow.map?.dispose()
      glow.dispose()
    },
  }
}
