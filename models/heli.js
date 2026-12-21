import * as T from 'three'
import { parts, group, release, sides, PI } from './parts.js'

// Rescue helicopter. Nose towards -z, the cabin door open on the +x side.
export function createHeli() {
  const root = new T.Group()
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  const glass = new T.MeshPhongMaterial({ color: 0x0d1a24, shininess: 90, specular: 0x6688aa, transparent: true, opacity: 0.85 })
  const glow = new T.MeshBasicMaterial({ vertexColors: true, fog: false })
  const body = 0x2f3a2c, dark = 0x1b1f1a, stripe = 0xd8d2c0, metal = 0x55585a
  let b = parts()
  // Cabin, nose and engine housing.
  b.box(body, 0, 1500, 0, 2100, 1900, 4200, 300)
  b.box(body, 0, 1250, -2700, 1800, 1300, 1500, 400)
  b.box(body, 0, 2650, 400, 1400, 600, 2600, 200)
  b.box(dark, 0, 2950, 400, 600, 300, 900, 80)
  b.box(stripe, 0, 1250, 0, 2120, 160, 4220, 20)
  b.box(0x8a1c14, 0, 1060, 0, 2124, 60, 4224, 10)
  // The open door shows a lit cabin.
  b.box(0x0a0c0b, 1052, 1550, 300, 20, 1500, 1800)
  b.box(dark, 1060, 2350, 300, 40, 60, 2000)
  // Tail boom and fins.
  b.rod(body, [0, 2100, 2000], [0, 2350, 8200], 560, 260, 12)
  b.box(body, 0, 3100, 8100, 120, 1600, 900, 40, -0.35)
  b.box(body, 0, 2300, 7600, 1900, 100, 500, 30)
  b.box(stripe, 0, 3500, 8250, 126, 300, 500, 10, -0.35)
  // Skids.
  for (const s of sides) {
    b.rod(metal, [s * 900, 200, -1600], [s * 900, 200, 2200], 50, 50, 8)
    b.rod(metal, [s * 900, 200, -1600], [s * 900, 420, -2100], 50, 50, 8)
    for (const z of [-900, 1300]) b.rod(metal, [s * 900, 200, z], [s * 750, 700, z], 45, 45, 8)
  }
  b.rod(metal, [0, 2950, 400], [0, 3350, 400], 120, 120, 12)
  // Searchlight under the nose.
  b.box(dark, 0, 520, -3000, 300, 220, 300, 40)
  b.mesh(root, material)
  const cockpit = new T.Mesh(new T.SphereGeometry(1, 16, 10, 0, PI * 2, 0, PI / 2), glass)
  cockpit.scale.set(0.92, 0.95, 1.1)
  cockpit.rotation.x = -PI / 2
  cockpit.position.set(0, 1.55, -3.3)
  root.add(cockpit)
  const lights = parts()
  lights.oval(0xff2a1a, -1060, 1500, -1500, 80, 80, 80)
  lights.oval(0x2aff5a, 1060, 1500, -1500, 80, 80, 80)
  lights.oval(0xfff4d8, 0, 500, -3160, 200, 160, 40)
  lights.box(0xffc987, 900, 2200, 300, 30, 40, 1400)
  lights.oval(0xff2a1a, 0, 3950, 8300, 90, 90, 90)
  const beacon = lights.mesh(root, glow)
  // Rotors spin about their hubs.
  const rotor = group(root, 0, 3.4, 0.4)
  b = parts()
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2
    b.box(dark, Math.sin(a) * 3100, 0, Math.cos(a) * 3100, 360, 50, 6000, 10, 0, a, 0)
  }
  b.rod(metal, [0, -60, 0], [0, 80, 0], 220, 220, 12)
  b.mesh(rotor, material)
  const blur = new T.Mesh(new T.CircleGeometry(6.2, 40), new T.MeshBasicMaterial({ color: 0x1a1c1a, transparent: true, opacity: 0.18, depthWrite: false, side: T.DoubleSide }))
  blur.rotation.x = -PI / 2
  blur.position.y = 0.02
  rotor.add(blur)
  const tail = group(root, 0.2, 3.1, 8.25)
  b = parts()
  for (let i = 0; i < 2; i++) b.box(dark, 0, 0, 0, 30, 1500, 160, 6, 0, 0, i * PI / 2)
  b.mesh(tail, material)
  let angle = 0, blink = 0
  return {
    root,
    update(dt, spin = 1) {
      angle += dt * spin * 24
      rotor.rotation.y = angle
      tail.rotation.x = angle * 2.4
      blur.material.opacity = 0.18 * spin
      blink += dt
      beacon.visible = true
      beacon.material.color.setScalar(blink % 1.2 < 0.15 ? 1.6 : 1)
    },
    dispose() {
      release(root)
      root.removeFromParent()
    },
  }
}
