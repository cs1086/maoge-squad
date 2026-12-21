import * as T from 'three'
import { equipment, isEquipment, makeEquipment } from './equipment.js'
import { parts, group, release, muzzle, sides, PI, ink, rubber, steel, gunmetal, amber, sand } from './parts.js'

const suit = 0x353c40, olive = 0x686345, webbing = 0x4e4c36, leather = 0x4b4131
const colors = {
  red: [0xef3423, 0xa42920, 0xff9d54],
  blue: [0x2681fb, 0x1946a7, 0x62d7ff],
  // Zombie mode tomb raiders: khaki webbing and a warm headlamp.
  raider: [0xb8955a, 0x5c4a2e, 0xfff0c0],
}
const {damp, lerp, clamp} = T.MathUtils

function helmet(head, material, [team, , light]) {
  const b = parts()
  b.oval(ink, 0, 2, 5, 226, 270, 235)
  b.oval(rubber, 0, -48, -56, 181, 152, 184)
  b.oval(olive, 0, 85, 10, 273, 219, 307)
  b.rod(webbing, [0,58,0], [0,89,0], 145, 138, 14)
  b.rod(team, [0,67,0], [0,94,0], 142, 140, 14)
  b.box(webbing, 0, 71, -111, 215, 23, 116, 10)
  b.box(ink, 0, 119, -128, 77, 79, 37, 9, -0.31)
  b.box(sand, 0, 122, -145, 42, 33, 32, 5, -0.31)
  b.box(rubber, 0, 24, -100, 245, 89, 96, 22)
  b.box(steel, 0, -60, -135, 118, 70, 44, 16, -0.3)
  for (let i = 0; i < 3; i++) b.box(ink, 0, -38 - 17*i, -159 + 5*i, 65, 9, 12)
  for (const s of sides) {
    b.box(0xd8781c, s * 53, 25, -144, 112, 62, 37, 15, 0, -s * 0.27, s * 0.08)
    b.box(0xffc348, s * 53, 38, -161, 101, 22, 9, 3, 0, -s * 0.27, s * 0.08)
    b.box(0xffecab, s * 80, 37, -160, 16, 23, 9, 0, 0, -s * 0.27, -0.3)
    b.box(ink, s * 124, 24, 0, 41, 135, 85, 18)
    b.rod(olive, [s * 116,0,0], [s * 154,0,0], 55, 42, 10)
    b.rod(rubber, [s * 151,0,0], [s * 158,0,0], 29, 25)
    b.box(team, s * 133, 56, 3, 29, 41, 102, 5)
    b.box(light, s * 148, 56, 3, 3, 20, 18)
  }
  b.rod(ink, [-154,-14,-26], [-88,-75,-153], 6)
  b.oval(ink, -85,-72,-156, 45, 27, 29)
  b.mesh(head, material)
}

function armor(body, material, [team, dark, light]) {
  const b = parts()
  b.rod(rubber, [0,385,-53], [0,632,-93], 95, 87)
  b.oval(suit, 0, 306, -32, 452, 496, 309, -0.15)
  b.box(olive, 0, 298, -37, 385, 423, 331, 79, -0.12)
  // Padded collar fills the gap between the plate carrier and headset.
  b.rod(webbing, [0,467,-34], [0,556,-64], 188, 143, 12)
  b.rod(olive, [0,545,-64], [0,594,-79], 145, 139, 12)
  b.rod(leather, [0,547,-64], [0,561,-68], 147, 147, 12)
  b.oval(suit, 0, 475, -61, 488, 157, 298)
  b.box(dark, 0, 402, -182, 320, 174, 92, 27, -0.12)
  b.box(team, 0, 405, -221, 257, 98, 21, 7, -0.12)
  b.box(ink, 0, 411, -234, 129, 58, 9)
  b.box(light, 0, 412, -241, 74, 17, 8)
  b.box(webbing, 0, 341, 128, 375, 367, 176, 42, -0.11)
  b.box(olive, 0, 412, 211, 304, 162, 98, 22, -0.11)
  b.box(dark, 0, 237, 223, 334, 184, 77, 25, -0.11)
  b.box(team, 0, 407, 260, 250, 83, 15, 6, -0.11)
  for (let y = 184; y < 329; y += 44) b.box(team, 0, y, 267 - (y - 184) * 0.1, 223, 24, 11)
  b.box(rubber, 0, 407, 269, 124, 46, 8)
  b.box(light, 0, 407, 274, 75, 14, 4)
  b.box(ink, -167, 449, 183, 83, 241, 106, 12)
  b.rod(ink, [-182,504,175], [-189,741,187], 7, 5, 6)
  b.box(suit, 0, 29, 0, 333, 221, 262, 69)
  b.box(leather, 0, 87, 0, 393, 74, 312, 15)
  b.box(steel, 0, 87,-157, 86, 56, 20, 5)
  for (const s of sides) {
    b.box(webbing, 145*s, 438,-132, 63, 269, 217, 21, -0.15)
    b.box(sand, 145*s, 428,-237, 59, 39, 23, 4)
    b.box(rubber, 145*s, 428,-249, 28, 24, 10)
    b.box(webbing, 123*s, 316, 251, 47, 306, 36, 5, -0.11)
    b.box(olive, 190*s, 72,-71, 99, 139, 118, 19)
    b.box(sand, 190*s, 99,-71, 105, 29, 121)
  }
  for (const x of [-124,-41,41,124]) {
    b.box(ink, x, 256,-222, 68, 148, 72, 8, -0.08)
    b.box(olive, x, 223,-232, 78, 123, 79, 9)
    b.box(sand, x, 249,-274, 66, 37, 11)
    b.box(webbing, x, 229,-278, 27, 67, 13)
  }
  b.mesh(body, material)
}

function arms(mount, material, [team, dark, light]) {
  const b = parts()
  for (const s of sides) {
    const elbow = s > 0 ? [309,-214,-104] : [-229,-214,-322]
    const grip = s > 0 ? [121,-43,-333] : [45,-15,-582]
    const shoulder = [195*s,0,21]
    const between = (a, b, t) => a.map((v, i) => lerp(v,b[i],t))
    b.rod(suit, shoulder, elbow, 98, 73)
    b.oval(dark, 213*s,-29,0, 198, 211, 225)
    b.box(team, 236*s,-42,-24, 162, 183, 189, 52, 0.27, 0, s * 0.19)
    b.box(rubber, 308*s, -42, -22, 41, 106, 114, 15, 0, 0, s*0.19)
    for (const y of [-24,-61]) b.box(light, 329*s, y, -22, 7, 16, 67, 0, -0.27, 0, s*0.19)
    b.rod(team, between(shoulder,elbow,0.43), between(shoulder,elbow,0.6), 95, 92)
    b.oval(rubber, ...elbow, 163, 159, 165)
    b.rod(suit, elbow, grip, 76, 53)
    for (const [a,bound,r,color] of [[0.16,0.23,78,gunmetal],[0.33,0.39,73,rubber],[0.61,0.79,69,ink],[0.66,0.74,72,leather]]) {
      b.rod(color, between(elbow,grip,a), between(elbow,grip,bound), r, r-2)
    }
    b.oval(ink, ...grip, 132, 121, 136)
  }
  b.mesh(mount, material)
}

const lengths = {sniper: 715, rifle: 526, smg: 373, pistol: 180}
function thirdPersonGun(mount, material, type) {
  const b = parts()
  const pistol = type === 'pistol', sniper = type === 'sniper'
  const length = lengths[type]
  if (!pistol) {
    b.box(rubber, 0, -9, 159, 65, 101, 244, 16)
    b.box(steel, 0, 0, -44, 71, 94, 239, 10)
    b.box(ink, 0, -79, -101, 61, 191, 85, 13, 0.14)
    b.box(sniper ? olive : gunmetal, 0, 0, -212, 74, 72, 216, 7)
    b.box(amber, 0, 0, -293, 77, 74, 17)
    b.box(ink, 0, 53, -14, 61, 39, 111)
    b.rod(rubber, [0,76,62], [0,76,sniper ? -206 : -59], sniper ? 41 : 31)
    b.rod(0x325360, [0,76,-59], [0,76,sniper ? -208 : -61], sniper ? 35 : 23)
  } else {
    b.box(gunmetal, 0, 19, -59, 58, 71, 235, 8)
    b.box(ink, 0, -39, 0, 50, 112, 83, 9)
  }
  b.rod(ink, [0,0,-96], [0,0,-length], 18)
  b.rod(rubber, [0,0,-length + 61], [0,0,-length], 24)
  const gun = b.mesh(mount, material)
  gun.position.set(0.119,0.023,pistol ? -0.51 : -0.339)
  gun.rotation.y = 0.135
  gun.visible = false
}

function leg(thigh, shin, material, s) {
  const b = parts()
  b.rod(suit, [0,19,0], [0,-392,0], 102, 79)
  b.rod(leather,[0,-117,0], [0,-153,0], 99)
  b.box(webbing, s * 81,-187,6, 98, 177, 147, 26)
  b.box(olive, s * 90,-146,6, 109, 59, 149, 11)
  b.box(ink, s * 140,-166,6, 16, 55, 38)
  b.oval(rubber, 0,-401,0, 177, 162, 167)
  b.box(olive, 0,-404,-67, 133, 142, 58, 22)
  b.box(steel, 0,-404,-90, 98, 94, 29, 12)
  b.mesh(thigh, material)
  b.rod(suit, [0,11,0], [0,-305,0], 83, 63)
  b.rod(webbing, [0,-65,0], [0,-92,0], 84)
  b.rod(rubber, [0,-265,0], [0,-409,0], 73, 65)
  b.box(ink, 0,-406,-47, 143, 124, 253, 43)
  b.box(rubber, 0,-464,-48, 146, 33, 261, 11)
  for (let y = -300; y > -380; y -= 26) b.box(leather, 0,y,-65, 109, 16, 29)
  b.mesh(shin, material)
}

function contactShadow(root) {
  const data = new Uint8Array(32 * 32 * 4)
  for (let i = 0; i < 32 * 32; i++) {
    const x = i % 32 - 15.5, y = Math.floor(i / 32) - 15.5
    data[i * 4 + 3] = 131 * Math.max(0, 1 - (x*x + y*y) / 228) ** 2
  }
  const map = new T.DataTexture(data, 32, 32)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const shadow = new T.Mesh(new T.PlaneGeometry(1.47,1.06),
    new T.MeshBasicMaterial({map, transparent: true, depthWrite: false}))
  shadow.rotation.x = -PI/2
  shadow.position.y = 0.023
  shadow.name = 'contact'
  root.add(shadow)
}

// Each team shares immutable meshes. Only the joints are cloned per player.
function template(team) {
  const root = new T.Group()
  const material = new T.MeshLambertMaterial({vertexColors: true})
  const palette = colors[team]
  const body = group(root)
  body.name = 'body'
  armor(body, material, palette)
  const head = group(body, 0, 0.704, -0.148)
  head.name = 'head'
  helmet(head, material, palette)
  const mount = group(body, 0, 0.522, -0.082)
  mount.name = 'mount'
  arms(mount, material, palette)
  const guns = group(mount)
  guns.name = 'guns'
  for (const type of Object.keys(lengths)) thirdPersonGun(guns, material, type)
  for (const type of equipment) {
    const item = makeEquipment(guns,type,material,false)
    item.position.set(0.121,-0.021,-0.333)
    item.rotation.set(type==='knife'?0.52:0,0.16,-0.22)
    item.visible = false
  }
  muzzle(mount).name = 'flash'
  for (const side of sides) {
    const thigh = group(body, side * 0.115, 0, side * 0.085)
    const shin = group(thigh, 0, -0.408, 0)
    thigh.name = 'thigh' + side
    shin.name = 'shin' + side
    leg(thigh, shin, material, side)
  }
  root.traverse(o => {
    if (o.isMesh && !o.material.transparent) {
      // The world shadow map is static. Moving soldiers use a contact shadow.
      o.receiveShadow = true
    }
  })
  contactShadow(root)
  return root
}

const shared = new Map()
export function createSoldier(team) {
  let assets = shared.get(team)
  if (!assets) {
    assets = {root: template(team), refs: 0}
    shared.set(team, assets)
  }
  assets.refs++
  const root = assets.root.clone()
  const get = name => root.getObjectByName(name)
  const body = get('body'), head = get('head'), mount = get('mount'), guns = get('guns')
  const legs = sides.map(s => ({thigh: get('thigh' + s), shin: get('shin' + s), s}))
  const flash = get('flash'), shadow = get('contact')
  const names = [...Object.keys(lengths), ...equipment]
  let action = null, age = 0
  let cycle = Math.random() * 6, gait = 0, duck = 0, kick = 0, death = 0
  let lastType, disposed = false
  function update(dt, {moving = 0, pitch = 0, crouch, weapon = 'rifle', dead, grounded}) {
    if (action && (dead || age >= (action === 'knife' ? 0.41 : 0.23))) action = null
    if (action) weapon = action
    if (weapon !== lastType) {
      for (let i = 0; i < names.length; i++) guns.children[i].visible = names[i] === weapon
      const length = (lengths[weapon] || 0) / 1000 + 0.032
      flash.position.set(0.119 - 0.135 * length, 0.023, (weapon === 'pistol' ? -0.51 : -0.339) - length)
      lastType = weapon
    }
    duck = damp(duck, crouch ? 1 : 0, 21, dt)
    gait = damp(gait, dead ? 0 : moving, 15, dt)
    cycle += (11 - duck * 3) * gait * dt
    death = dead ? Math.min(1, death + dt * 2.3) : 0
    const fall = death * (2 - death)
    // Multi-level maps say whether the soldier stands on something.
    shadow.visible = grounded ?? root.position.y < 0.05
    const bob = Math.sin(cycle * 2) * gait * 0.035
    body.position.set(0, lerp(0.88 - duck * 0.52 + bob, 0.18, fall), duck * 0.109 + fall * 0.39)
    body.rotation.x = PI / 2 * fall - 0.12 * duck
    body.rotation.y = gait * Math.sin(cycle) * 0.075
    body.rotation.z = gait * Math.cos(cycle) * 0.049 + fall * 0.38
    head.rotation.x = clamp(pitch, -0.5, 0.65) + duck * 0.12
    mount.rotation.x = lerp(clamp(pitch, -1.19, 1.19) + kick * 0.093 + duck * 0.12, -0.52, fall)
    mount.position.z = -0.082 + kick * 0.046
    mount.rotation.y = -body.rotation.y + fall * 0.76
    mount.rotation.z = -0.49 * fall
    if (isEquipment(weapon)) {
      const knife = weapon === 'knife'
      const swing = action ? Math.sin(age * PI / (knife ? 0.41 : 0.23)) : 0
      guns.children[names.indexOf(weapon)].visible = knife || !action || age<0.085
      mount.rotation.x += knife ? 0.19*swing : 0.86*swing
      mount.rotation.y += knife ? 0.94*swing : 0.23*swing
      mount.rotation.z += knife ? 0.72*swing : -0.27*swing
      mount.position.z -= 0.096*swing
      if (action) age += dt
    }
    for (const {s, thigh, shin} of legs) {
      const stride = Math.sin(cycle) * s * gait
      const lift = Math.max(0, Math.cos(cycle) * s) * gait
      thigh.rotation.x = 0.13 + duck * 1.04 + stride * (0.68 - 0.32 * duck) + 0.34 * lift - 0.27 * s * fall
      thigh.rotation.z = s * (0.089 + 0.17 * duck)
      shin.rotation.x = -0.24 - 1.9 * duck - 0.79 * lift
    }
    flash.visible = !isEquipment(weapon) && kick > 0.33
    kick *= Math.exp(-21 * dt)
  }
  update(0, {})
  function fire(type = lastType) {
    if (isEquipment(type)) {
      kick = age = 0
      action = type
      return
    }
    action = null
    kick = 1
    flash.scale.setScalar(0.46 + Math.random() * 0.16)
    flash.rotation.z = Math.random() * PI
  }
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    if (!--assets.refs) {
      release(assets.root)
      shared.delete(team)
    }
  }
  return {root, update, fire, dispose}
}
