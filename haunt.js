import * as T from 'three'
import { sounds } from './dread.js'

// The horror director. Each scripted scare in map.scares fires once per round
// for this client when a living raider walks into it before the king wakes.
// Between scares it plays distant sounds and makes the torch stutter.
const {clamp, smoothstep, lerp} = T.MathUtils
const PI = Math.PI

function faceTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')
  const g = x.createRadialGradient(128, 120, 20, 128, 128, 128)
  g.addColorStop(0, '#d9dcd2')
  g.addColorStop(0.6, '#9fa59a')
  g.addColorStop(1, '#00000000')
  x.fillStyle = g
  x.beginPath()
  x.ellipse(128, 128, 78, 104, 0, 0, PI * 2)
  x.fill()
  x.fillStyle = '#050505'
  for (const s of [-1, 1]) {
    x.beginPath()
    x.ellipse(128 + s * 32, 104, 22, 30, s * 0.2, 0, PI * 2)
    x.fill()
  }
  x.fillStyle = '#ffffff'
  for (const s of [-1, 1]) x.fillRect(128 + s * 32 - 2, 102, 4, 4)
  x.fillStyle = '#0a0202'
  x.beginPath()
  x.ellipse(128, 186, 26, 44, 0, 0, PI * 2)
  x.fill()
  x.strokeStyle = '#0b0b0b'
  x.lineWidth = 7
  for (let i = 0; i < 40; i++) {
    const s = i % 2 ? 1 : -1, off = 50 + (i >> 1) * 2.4
    x.beginPath()
    x.moveTo(128 + s * 10, 20)
    x.quadraticCurveTo(128 + s * off, 90, 128 + s * (off - 10 + Math.random() * 20), 256)
    x.stroke()
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}

function wingedFlock(count, color, scale) {
  const group = new T.Group()
  const material = new T.MeshLambertMaterial({ color, side: T.DoubleSide })
  const body = new T.SphereGeometry(0.06 * scale, 6, 4).scale(1, 0.8, 2.2)
  const wing = new T.BufferGeometry()
  wing.setAttribute('position', new T.Float32BufferAttribute([0, 0, -0.06, 0.32, 0, 0.02, 0, 0, 0.08].map(v => v * scale), 3))
  wing.computeVertexNormals()
  const birds = []
  for (let i = 0; i < count; i++) {
    const bird = new T.Group()
    bird.add(new T.Mesh(body, material))
    const left = new T.Mesh(wing, material), right = new T.Mesh(wing, material)
    right.scale.x = -1
    bird.add(left, right)
    group.add(bird)
    birds.push({ bird, left, right, velocity: new T.Vector3(), phase: Math.random() * 6 })
  }
  return { group, birds, material, dispose() { body.dispose(); wing.dispose(); material.dispose() } }
}

function ghostFigure() {
  const g = new T.Group()
  const red = new T.MeshBasicMaterial({ color: 0x7a0b0b, transparent: true, opacity: 0.85, fog: true })
  const pale = new T.MeshBasicMaterial({ color: 0xb9beb4, transparent: true, opacity: 0.9 })
  const hair = new T.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.95 })
  const dress = new T.Mesh(new T.ConeGeometry(0.5, 1.5, 12, 1, true), red)
  dress.position.y = 0.75
  const torso = new T.Mesh(new T.CylinderGeometry(0.17, 0.22, 0.5, 10), red)
  torso.position.y = 1.45
  const head = new T.Mesh(new T.SphereGeometry(0.13, 10, 8), pale)
  head.position.y = 1.82
  const mane = new T.Mesh(new T.ConeGeometry(0.2, 1.1, 10, 1, true), hair)
  mane.position.set(0, 1.45, -0.02)
  mane.rotation.x = PI
  g.add(dress, torso, head, mane)
  for (const s of [-1, 1]) {
    const arm = new T.Mesh(new T.CylinderGeometry(0.035, 0.03, 0.7, 6), pale)
    arm.position.set(s * 0.18, 1.5, -0.32)
    arm.rotation.x = PI / 2 - 0.15
    g.add(arm)
  }
  return { group: g, materials: [red, pale, hair] }
}

function corpseFigure() {
  const g = new T.Group()
  const shroud = new T.MeshLambertMaterial({ color: 0x8f8670 })
  const skin = new T.MeshLambertMaterial({ color: 0x4f4a3a })
  const rope = new T.MeshLambertMaterial({ color: 0x5a4a30 })
  const body = new T.Mesh(new T.CapsuleGeometry(0.2, 1.1, 4, 8), shroud)
  body.position.y = -1.0
  const head = new T.Mesh(new T.SphereGeometry(0.13, 10, 8), skin)
  head.position.set(0, -0.28, 0.04)
  head.rotation.z = 0.5
  const line = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 1, 5), rope)
  line.position.y = 0.3
  line.scale.y = 1.2
  for (const s of [-1, 1]) {
    const foot = new T.Mesh(new T.CylinderGeometry(0.05, 0.04, 0.4, 6), skin)
    foot.position.set(s * 0.08, -1.85, 0)
    g.add(foot)
  }
  g.add(body, head, line)
  return { group: g, line, materials: [shroud, skin, rope] }
}

function runnerFigure() {
  const g = new T.Group()
  const ink = new T.MeshBasicMaterial({ color: 0x000000 })
  const body = new T.Mesh(new T.CapsuleGeometry(0.17, 0.8, 4, 8), ink)
  body.position.y = 1.2
  body.rotation.x = -0.4
  const head = new T.Mesh(new T.SphereGeometry(0.13, 8, 6), ink)
  head.position.set(0, 1.85, -0.25)
  const legs = [-1, 1].map(s => {
    const leg = new T.Mesh(new T.CapsuleGeometry(0.07, 0.75, 3, 6), ink)
    leg.position.set(s * 0.12, 0.5, 0)
    g.add(leg)
    return leg
  })
  g.add(body, head)
  return { group: g, legs, materials: [ink] }
}

export function haunt({ scene, camera, world, map, hud }) {
  const B = map.b1 ?? map.bottom
  const { w: W, x0: X0, z0: Z0, floor } = map.cells
  const levelAt = (x, z) => {
    const k = Math.floor(z - Z0) * W + Math.floor(x - X0)
    return Number.isNaN(floor[k]) ? B : floor[k]
  }
  const fired = new Set(), running = []
  let round = null, flicker = 1, glitch = 0, nextGlitch = 20, nextAmbient = 9, shake = 0, clock = 0
  const subtitle = document.createElement('div')
  subtitle.className = 'whisper'
  subtitle.hidden = true
  const flash = document.createElement('div')
  flash.className = 'scareflash'
  hud.append(subtitle, flash)
  let subtitleUntil = 0, flashLevel = 0
  function say(text, seconds = 2.8) {
    subtitle.textContent = text
    subtitle.hidden = false
    subtitleUntil = clock + seconds
  }
  function jolt(amount, color = '#7a0000') {
    flash.style.background = 'radial-gradient(circle,transparent 20%,' + color + ' 90%)'
    flashLevel = Math.max(flashLevel, amount)
    shake = Math.max(shake, amount * 0.6)
  }
  function place(x, z) {
    const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz)
    const yaw = camera.rotation.y
    return { d, pan: clamp((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / (d + 0.01), -1, 1), level: 1 / (1 + d * 0.1) }
  }
  // Persistent props that the scares reveal.
  const corpse = corpseFigure()
  corpse.group.visible = false
  scene.add(corpse.group)
  const faceMat = new T.MeshBasicMaterial({ map: faceTexture(), transparent: true, depthTest: false, fog: false })
  const face = new T.Mesh(new T.PlaneGeometry(0.5, 0.5), faceMat)
  face.renderOrder = 999
  face.visible = false
  scene.add(face)
  const disposables = [corpse, { materials: [faceMat] }]
  function track(item) {
    running.push(item)
    return item
  }
  const scares = {
    crows(s) {
      const tree = map.trees.reduce((best, t) => Math.hypot(t[0] - s.x, t[1] - s.z) < Math.hypot(best[0] - s.x, best[1] - s.z) ? t : best)
      const flock = wingedFlock(11, 0x0a0a0c, 1.6)
      scene.add(flock.group)
      const away = new T.Vector3(tree[0] - camera.position.x, 0, tree[1] - camera.position.z).normalize()
      for (const b of flock.birds) {
        b.bird.position.set(tree[0] + (Math.random() - 0.5) * 3, 3 + Math.random() * 2.5, tree[1] + (Math.random() - 0.5) * 3)
        b.velocity.set(away.x * 6 + (Math.random() - 0.5) * 5, 3 + Math.random() * 3, away.z * 6 + (Math.random() - 0.5) * 5)
      }
      const p = place(tree[0], tree[1])
      sounds.crows(0.9 * p.level + 0.2, p.pan)
      let age = 0
      track({
        update(dt) {
          age += dt
          for (const b of flock.birds) {
            b.phase += dt * 22
            b.bird.position.addScaledVector(b.velocity, dt)
            b.velocity.y += dt * 1.5
            b.bird.lookAt(b.bird.position.clone().add(b.velocity))
            b.left.rotation.z = Math.sin(b.phase) * 0.9
            b.right.rotation.z = -Math.sin(b.phase) * 0.9
          }
          return age < 6
        },
        dispose() { scene.remove(flock.group); flock.dispose() },
      })
    },
    whisper(s) {
      say(s.text, 3)
      sounds.whisper(0.8, (Math.random() - 0.5) * 0.4)
      glitch = Math.max(glitch, 1.2)
    },
    lamps() {
      const corridor = world.lamps.filter(l => l.group === 'corridor').sort((a, c) => a.z - c.z)
      sounds.gust(0.8, 0)
      let age = 0
      const out = corridor.map((l, k) => ({ l, at: 0.2 + Math.floor(k / 2) * 0.32 }))
      track({
        update(dt) {
          age += dt
          for (const { l, at } of out) {
            if (age >= at && age < at + dt * 1.5) world.setLamp(l.i, false)
            if (age >= 5.5 + (corridor.length - at * 3) * 0.05 && age < 6.5) world.setLamp(l.i, true)
          }
          if (age > 2 && age < 2 + dt) sounds.laugh(0.25, (Math.random() - 0.5))
          return age < 7
        },
        dispose() { for (const { l } of out) world.setLamp(l.i, true) },
      })
    },
    effigies() {
      const heads = world.effigies
      let age = 0
      sounds.creak(0.6, place(-24, 1).pan)
      track({
        update(dt) {
          age += dt
          heads.forEach((e, k) => {
            const dx = camera.position.x - e.x, dz = camera.position.z - e.z
            const target = Math.atan2(dx, dz)
            const t = smoothstep(age - k * 0.18, 0, 0.5) * (1 - smoothstep(age, 12, 13.5))
            let diff = target - e.rest
            diff = Math.atan2(Math.sin(diff), Math.cos(diff))
            e.head.rotation.y = e.rest + diff * t
            e.head.rotation.z = Math.sin(age * 3 + k) * 0.05 * t
          })
          return age < 14
        },
        dispose() { for (const e of heads) e.head.rotation.set(0, e.rest, 0) },
      })
    },
    knock(s) {
      const lid = world.lids.get(s.x + ',' + s.z)
      let age = 0
      const p = place(s.x, s.z)
      sounds.knock(0.7 * p.level + 0.25, p.pan, 3)
      track({
        update(dt) {
          age += dt
          if (age > 2.2 && age - dt <= 2.2) {
            const q = place(s.x, s.z)
            sounds.knock(0.9 * q.level + 0.3, q.pan, 5)
          }
          const beat = (age < 1.1 || (age > 2.2 && age < 3.9)) ? Math.max(0, Math.sin(age * 20)) : 0
          if (lid) {
            lid.lid.position.y = lid.rest.y + beat * 0.035
            lid.lid.rotation.z = beat * 0.03
          }
          return age < 4.5
        },
        dispose() { if (lid) { lid.lid.position.copy(lid.rest); lid.lid.rotation.z = 0 } },
      })
    },
    face() {
      let age = 0
      sounds.stinger(1)
      jolt(1, '#8a0000')
      track({
        update(dt) {
          age += dt
          face.visible = age < 0.24
          const ahead = new T.Vector3(0, -0.02, -0.42).applyQuaternion(camera.quaternion)
          face.position.copy(camera.position).add(ahead)
          face.quaternion.copy(camera.quaternion)
          face.scale.setScalar(1 + age * 1.5)
          return age < 0.3
        },
        dispose() { face.visible = false },
      })
    },
    ghost(s) {
      const g = ghostFigure()
      const from = new T.Vector3(s.from.x, B + 0.15, s.from.z)
      const to = new T.Vector3(camera.position.x, B + 0.15, camera.position.z)
      g.group.position.copy(from)
      g.group.lookAt(to.x, from.y, to.z)
      g.group.rotateY(PI)
      scene.add(g.group)
      const p = place(s.from.x, s.from.z)
      sounds.scream(0.9, p.pan)
      let age = 0, hit = false
      track({
        update(dt) {
          age += dt
          const speed = age < 0.4 ? 4 : 24
          const dir = to.clone().sub(g.group.position)
          const left = dir.length()
          if (left > 0.3) g.group.position.addScaledVector(dir.normalize(), Math.min(left, speed * dt))
          else if (!hit) {
            hit = true
            jolt(1, '#5a0000')
            sounds.stinger(0.8)
          }
          for (const m of g.materials) m.opacity = (hit ? 0 : 0.7 + Math.random() * 0.3)
          g.group.position.y = B + 0.15 + Math.sin(age * 9) * 0.04
          return !hit || age < 2
        },
        dispose() { scene.remove(g.group); g.group.traverse(o => o.geometry?.dispose()); for (const m of g.materials) m.dispose() },
      })
    },
    bats(s) {
      const flock = wingedFlock(26, 0x1a1210, 1)
      scene.add(flock.group)
      const origin = new T.Vector3(24.5, B + 2.2, 3)
      for (const b of flock.birds) {
        b.bird.position.copy(origin).add(new T.Vector3((Math.random() - 0.5) * 3, Math.random() - 0.5, (Math.random() - 0.5) * 1.5))
        const target = camera.position.clone().add(new T.Vector3((Math.random() - 0.5) * 3, 0.3 + Math.random(), (Math.random() - 0.5) * 3))
        b.velocity.subVectors(target, b.bird.position).normalize().multiplyScalar(9 + Math.random() * 4)
      }
      const p = place(origin.x, origin.z)
      sounds.bats(1, p.pan)
      let age = 0
      track({
        update(dt) {
          age += dt
          for (const b of flock.birds) {
            b.phase += dt * 40
            b.bird.position.addScaledVector(b.velocity, dt)
            b.velocity.x += Math.sin(age * 7 + b.phase) * dt * 6
            b.bird.lookAt(b.bird.position.clone().add(b.velocity))
            b.left.rotation.z = Math.sin(b.phase) * 1.1
            b.right.rotation.z = -Math.sin(b.phase) * 1.1
          }
          return age < 3
        },
        dispose() { scene.remove(flock.group); flock.dispose() },
      })
    },
    corpse(s) {
      const top = B + 3.15
      corpse.group.visible = true
      corpse.group.position.set(s.drop.x, top, s.drop.z)
      let age = 0, landed = false
      track({
        update(dt) {
          age += dt
          const t = Math.min(1, age / 0.3)
          corpse.group.position.y = top - t * t * 0.9
          corpse.line.scale.y = 0.4 + t * 0.9
          corpse.line.position.y = 0.2 + t * 0.45
          if (t >= 1 && !landed) {
            landed = true
            const p = place(s.drop.x, s.drop.z)
            sounds.thud(0.9 * p.level + 0.2, p.pan)
            sounds.creak(0.6, p.pan)
            jolt(0.5, '#300000')
          }
          const swing = landed ? Math.sin((age - 0.3) * 2.6) * 0.35 * Math.exp(-(age - 0.3) * 0.15) : 0
          corpse.group.rotation.set(swing, age * 0.4, swing * 0.4)
          return true
        },
        dispose() {},
      })
    },
    shadow(s) {
      const r = runnerFigure()
      scene.add(r.group)
      const from = new T.Vector3(s.from.x, B, s.from.z), to = new T.Vector3(s.to.x, B, s.to.z)
      r.group.position.copy(from)
      r.group.lookAt(to)
      r.group.rotateY(PI)
      const p = place((s.from.x + s.to.x) / 2, (s.from.z + s.to.z) / 2)
      sounds.steps(0.6 * p.level + 0.15, -0.6, 6, 0.17)
      let age = 0
      track({
        update(dt) {
          age += dt
          const t = Math.min(1, age / 1.3)
          r.group.position.lerpVectors(from, to, t)
          r.legs.forEach((leg, k) => { leg.rotation.x = Math.sin(age * 16 + k * PI) * 0.8 })
          return age < 1.35
        },
        dispose() { scene.remove(r.group); r.group.traverse(o => o.geometry?.dispose()); for (const m of r.materials) m.dispose() },
      })
    },
    breath(s) {
      sounds.breath(0.9, (Math.random() - 0.5) * 0.3)
      say(s.text, 4)
      glitch = Math.max(glitch, 3.5)
    },
    writing() {
      let age = 0
      sounds.stinger(0.45)
      track({
        update(dt) {
          age += dt
          world.writing.material.opacity = Math.min(0.94, age / 1.4)
          return age < 1.5
        },
        dispose() {},
      })
    },
  }
  function reset() {
    for (const item of running.splice(0)) item.dispose()
    fired.clear()
    corpse.group.visible = false
    world.writing.material.opacity = 0
    for (const e of world.effigies) e.head.rotation.set(0, e.rest, 0)
    for (const l of world.lamps) world.setLamp(l.i, true)
  }
  function ambient(me, under) {
    const options = under
      ? ['knock', 'whisper', 'stone', 'steps', 'laugh', 'bell', 'suona', 'scream']
      : ['crows', 'suona', 'whisper', 'bell', 'laugh']
    const pick = options[Math.floor(Math.random() * options.length)]
    const pan = Math.random() * 2 - 1
    if (pick === 'scream' && Math.random() < 0.6) return
    if (pick === 'steps') sounds.steps(0.3, pan * 0.2, 3, 0.45)
    else if (pick === 'knock') sounds.knock(0.25, pan, 2 + Math.floor(Math.random() * 3))
    else if (pick === 'suona') sounds.suona(under ? 0.08 : 0.12, pan)
    else if (pick === 'scream') sounds.scream(0.15, pan)
    else if (pick === 'crows') sounds.crows(0.2, pan)
    else sounds[pick](0.22, pan)
  }
  function update(dt, state, me) {
    clock += dt
    const live = state.phase === 'live'
    if (round !== state.round || (state.phase === 'warmup' && fired.size)) {
      round = state.round
      reset()
    }
    for (let i = running.length - 1; i >= 0; i--) {
      if (!running[i].update(dt)) running.splice(i, 1)[0].dispose()
    }
    const human = me.role === 'human' || me.role === 'bitten'
    // Scares wait for the dead to wake: in the graveyard and the quiet tomb.
    const explore = state.zombie?.stage === 'explore' || state.zombie?.stage === 'bell'
    if (live && explore && me.role === 'human') {
      for (const s of map.scares) {
        if (fired.has(s.id)) continue
        if (Math.hypot(me.x - s.x, me.z - s.z) > s.r) continue
        if (Math.abs(me.y - levelAt(s.x, s.z)) > 2.2) continue
        fired.add(s.id)
        scares[s.id]?.(s)
      }
      if ((nextAmbient -= dt) <= 0) {
        nextAmbient = 10 + Math.random() * 14
        ambient(me, me.y < -2)
      }
    }
    // The torch stutters now and then, and badly during a scare.
    if (human && live) {
      if ((nextGlitch -= dt) <= 0) {
        nextGlitch = 22 + Math.random() * 30
        glitch = Math.max(glitch, 0.5 + Math.random() * 0.5)
      }
    }
    glitch = Math.max(0, glitch - dt)
    flicker = glitch > 0 ? (Math.random() < 0.55 ? 0.05 + Math.random() * 0.3 : 1) : lerp(flicker, 1, 0.3)
    if (clock > subtitleUntil) subtitle.hidden = true
    else subtitle.style.opacity = String(0.65 + Math.random() * 0.35)
    flashLevel = Math.max(0, flashLevel - dt * 2.4)
    flash.style.opacity = String(flashLevel)
    shake = Math.max(0, shake - dt * 1.5)
  }
  return {
    update,
    get flicker() { return flicker },
    get shake() { return shake },
    jolt,
    say,
    stutter(seconds) { glitch = Math.max(glitch, seconds) },
    dispose() {
      reset()
      scene.remove(corpse.group, face)
      corpse.group.traverse(o => o.geometry?.dispose())
      face.geometry.dispose()
      for (const d of disposables) for (const m of d.materials) { m.map?.dispose(); m.dispose() }
      subtitle.remove()
      flash.remove()
    },
  }
}
