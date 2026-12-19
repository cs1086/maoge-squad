import * as T from 'three'
import { group, release, muzzle, PI } from './models/parts.js'
import { finishes, weapon, glove } from './models/weapons.js'
import { isEquipment, makeEquipment } from './models/equipment.js'
export { createSoldier } from './models/soldier.js'

const {clamp, lerp, smoothstep, damp} = T.MathUtils

export function createViewModel() {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(55, 16 / 9, 0.01, 6)
  const sun = new T.DirectionalLight(0xffe1b9, 2.15)
  sun.position.set(-4, 6, -3)
  const edge = new T.DirectionalLight(0xc1e1ff, 1.45)
  edge.position.set(4, 2, -1)
  const fill = new T.DirectionalLight(0xf1f5ff, 0.91)
  fill.position.set(-1, 3, 4)
  scene.add(sun, edge, fill, new T.HemisphereLight(0xe4f3ff, 0xcba579, 1.6))

  const rig = group(scene)
  const finish = finishes()
  const byType = new Map()
  const left = glove(rig, finish, true)
  const right = glove(rig, finish, false)
  right.position.set(0, -0.083, 0.026)
  right.rotation.x = PI / 2 + 0.19
  const flash = muzzle(rig)
  const flare = new T.PointLight(0xff8430, 0, 0.95)
  rig.add(flare)
  const cases = Array.from({length: 5}, () => {
    const shell = new T.Mesh(new T.CylinderGeometry(0.005, 0.006, 0.032, 12),
      new T.MeshPhongMaterial({color: 0xe9ad49, specular: 0xffdd82, shininess: 29}))
    scene.add(shell)
    shell.visible = false
    return {shell, age: 1, start: new T.Vector3()}
  })
  let current, lastType, phase = 0, clock = 0, run = 0, walk = 0
  let kick = 0, flashTime = 0, xLag = 0, yLag = 0, swap = 0, ejected = 0
  let action = null, age = 0

  function fire(type = lastType) {
    if (isEquipment(type)) {
      action = type
      age = 0
      return
    }
    action = null
    if (!current) return
    kick = lastType === 'sniper' ? 1.55 : lastType === 'smg' ? 0.66 : 1
    flashTime = 0.055
    flash.rotation.z = Math.random() * PI
    flash.scale.setScalar(0.22 * kick * (0.8 + Math.random() * 0.5))
    const casing = cases[ejected++ % cases.length]
    casing.age = 0
    casing.start.set(0.045, 0.005, -0.044).applyQuaternion(rig.quaternion).add(rig.position)
  }

  function update(dt, state) {
    const {weapon: selected = 'rifle', aim = 0, moving = 0, reload = 0, sprint, crouch, swayX = 0, swayY = 0} = state
    if (action && age >= (action === 'knife' ? 0.41 : 0.23)) action = null
    const type = action || selected
    if (type !== lastType) {
      if (current) {
        current.root.visible = false
        swap = 1
      }
      if (!byType.has(type)) byType.set(type, isEquipment(type)
        ? { root: makeEquipment(rig,type,finish.metal,true) }
        : weapon(rig, type, finish))
      current = byType.get(type)
      current.root.visible = true
      left.visible = !isEquipment(type)
      right.position.set(0, -0.083, 0.026)
      right.rotation.x = PI / 2 + 0.19
      lastType = type
      flashTime = kick = 0
    }
    const pistol = type === 'pistol'
    clock += dt
    run = damp(run, sprint && moving && !aim && !reload ? 1 : 0, 11, dt)
    walk = damp(walk, moving, 13, dt)
    xLag = damp(xLag, clamp(swayX, -35, 35), 12, dt)
    yLag = damp(yLag, clamp(swayY, -35, 35), 12, dt)
    phase += dt * (9.8 + run * 3 - (crouch ? 3.1 : 0)) * walk
    const tilt = smoothstep(reload, 0, 0.23) * (1 - smoothstep(reload, 0.71, 1))
    const reach = smoothstep(reload, 0, 0.21) * (1 - smoothstep(reload, 0.65, 0.97))
    const pull = smoothstep(reload, 0.20, 0.39) * (1 - smoothstep(reload, 0.48, 0.66))
    const ads = aim * (1 - tilt)
    const hip = 1 - ads
    const sway = hip * (xLag * 0.00037 + Math.sin(phase) * walk * (0.008 + run * 0.007))
    const bob = hip * (yLag * 0.00032 + Math.sin(clock * 2.8) * 0.0016 + Math.cos(phase * 2) * walk * (0.005 + run * 0.006))
    const narrow = clamp(camera.aspect / 1.36, 0.45, 1)
    if (isEquipment(type)) {
      rig.visible = true
      for (const c of cases) c.shell.visible = false
      flash.visible = false
      flare.intensity = 0
      if (action) swap = 0
      const knife = type === 'knife'
      const arc = action ? smoothstep(age,0,0.145) * (1-smoothstep(age,0.17,0.41)) : 0
      const toss = action ? smoothstep(age,0,0.14) : 0
      const recover = action ? smoothstep(age,0.12,0.23) : 0
      const swing = knife ? arc : toss
      current.root.visible = knife || !action || age < 0.085
      rig.position.set(
        (0.167 - swing * (knife ? 0.32 : 0.115)) * narrow + sway,
        -0.16 + bob - run*0.021 - swap*0.22 + (knife ? 0.105*Math.sin(arc*PI) : 0.13*toss - 0.34*recover),
        -0.407 - swing * (knife ? 0.12 : 0.195),
      )
      rig.rotation.set(
        (knife ? 0.31-arc*0.55 : -0.06-0.7*toss) - run*0.13,
        (knife ? 0.72+arc*0.57 : 0.11) + sway*2,
        (knife ? -0.33+arc*0.95 : 0.16+toss*0.48) - walk*Math.sin(phase)*0.075,
        'YXZ',
      )
      right.position.set(knife ? -0.006 : 0.01,knife ? 0 : -0.009,0)
      right.rotation.x = knife ? 0 : 1.36
      if (action) age += dt
      swap = Math.max(0, swap-dt*5.8)
      return
    }
    const side = (pistol ? 0.119 : 0.167) * narrow
    const height = pistol ? 0.119 : type === 'sniper' ? 0.174 : 0.156
    const depth = pistol ? 0.394 : type === 'sniper' ? 0.422 : 0.353
    rig.visible = !(type === 'sniper' && ads > 0.8)
    rig.position.set(
      side * hip + sway - 0.052 * tilt - 0.053 * run,
      -lerp(height, current.sight / 1000, ads) + bob + tilt * 0.055 - swap * 0.25 - run * 0.059 + kick * 0.006,
      -depth - 0.045 * ads + kick * 0.04 + run * 0.04 - tilt * 0.032,
    )
    rig.rotation.set(
      hip * 0.033 + kick * (pistol ? 0.16 : 0.062) + tilt * 0.21 - run * 0.17 - swap * 0.46,
      hip * (pistol ? 0.142 : 0.184) * narrow + run * 0.52 + tilt * 0.48 + sway * 1.8,
      hip * (-0.041 - walk * Math.sin(phase) * 0.019) + tilt * -0.58 - run * 0.31 + kick * 0.021,
      'YXZ',
    )
    const mag = current.mag
    mag.position.set(-0.034 * pull, (pistol ? 0 : -0.042) - 0.205 * pull, (pistol ? 0 : -0.099) + 0.041 * pull)
    mag.rotation.x = (pistol ? -0.22 : 0.1) + 0.25 * pull
    left.position.set(
      -0.003 - reach * 0.006 - pull * 0.034 - 0.042 * Math.sin(PI * reach),
      lerp(pistol ? -0.081 : -0.006, -0.133, reach) - 0.205 * pull - 0.074 * Math.sin(PI * reach),
      lerp(current.hand / 1000, mag.position.z - 0.026, reach),
    )
    left.rotation.x = lerp(pistol ? 1.4 : 0, 1.27 + pull * 0.25, reach)
    if (current.slide) current.slide.position.z = 0.033 * kick
    if (current.reticle) current.reticle.visible = ads > 0.63
    flash.visible = flashTime > 0
    flash.position.set(0, 0, current.muzzle / 1000 - 0.031)
    flare.position.copy(flash.position)
    flare.intensity = Math.max(0, flashTime) * 3.5
    flashTime -= dt
    kick *= Math.exp(-25 * dt)
    swap = Math.max(0, swap - dt * 5.8)
    for (const c of cases) {
      if (c.age >= 0.57) continue
      const t = c.age += dt
      c.shell.visible = t < 0.57
      c.shell.position.copy(c.start)
      c.shell.position.x += 1.68 * t
      c.shell.position.y += (1.55 - 4.91 * t) * t
      c.shell.position.z -= 0.51 * t
      c.shell.rotation.set(42 * t, 17 * t, 37 * t)
    }
  }
  return {scene, camera, update, fire, dispose: () => release(scene)}
}
