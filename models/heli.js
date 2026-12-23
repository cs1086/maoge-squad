import * as T from 'three'
import { parts, group, release, sides, PI } from './parts.js'

// Rescue helicopter. Nose towards -z, the cabin door open on the +x side.
// Includes a hollow cabin interior with illuminated instrument console and a
// 3D pilot whose head can twist 180 degrees to reveal a hideous rotten-toothed
// grinning face during the ending twist.
function buildPilot(root, material, glow) {
  const seat = group(root, 0, 0.72, -1.42)
  const suit = 0x2a332a, collar = 0x1e251e, harness = 0x161816, glove = 0x1e201e, helm = 0x263026
  const skin = 0x999b8c, pale = 0xadb0a0, hollow = 0x5a5c50, bruise = 0x4b4244
  const lip = 0x4e2928, gum = 0x380c0f, mouth = 0x0d0203, blood = 0x3b0807, drool = 0x707a44
  const tooth = [0xd8cca0, 0xb89d58, 0x785628, 0x2a1d12, 0xcab678]
  const humanSkin = 0xc69676, humanWarm = 0xd2a484, humanHair = 0x271e18

  // Lower pelvis & thighs stay anchored on the pilot seat.
  let b = parts()
  b.box(suit, 0, 70, -140, 400, 180, 420, 60)
  b.mesh(seat, material)

  // Upper torso pivots at the waist so the pilot can slump forward when shot.
  const torso = group(seat, 0, 0.08, 0)
  b = parts()
  b.box(suit, 0, 270, 20, 450, 540, 270, 74)
  b.rod(collar, [0, 500, 10], [0, 570, 4], 112, 98, 12)
  for (const s of sides) {
    b.box(harness, s * 112, 290, -112, 52, 470, 28, 8)
    b.box(harness, s * 112, 290, 148, 52, 470, 28, 8)
    b.rod(suit, [s * 212, 430, -20], [s * 180, 210, -250], 68, 56, 10)
    b.rod(suit, [s * 180, 210, -250], [s * 60, 260, -420], 52, 44, 10)
    b.oval(glove, s * 44, 265, -445, 76, 68, 84)
  }
  b.mesh(torso, material)

  // Articulated pilot head: rotates 0 -> PI (180 degrees) to stare backward.
  const head = group(torso, 0, 0.59, -0.01)

  // Shared flight helmet, flipped-up visor, headset cups and boom mic.
  b = parts()
  b.add(new T.SphereGeometry(1, 20, 10, 0, PI * 2, 0, PI * 0.50).scale(128, 122, 134), helm, 0, 132, 14, 0.22)
  b.box(helm, 0, 96, 114, 186, 152, 62, 26)
  b.box(0x141a1d, 0, 194, -92, 144, 48, 30, 12, -0.45)
  for (const s of sides) {
    b.oval(0x1b1e1c, s * 116, 98, 18, 50, 92, 86)
    b.rod(0x3a403a, [s * 128, 98, 18], [s * 140, 98, 18], 34, 30)
  }
  b.rod(0x161616, [-116, 76, -8], [-74, 48, -96], 5)
  b.mesh(head, material)

  // --- Horror face (rotten-toothed hallucination in `twist`) ---
  const horrorFace = group(head, 0, 0, 0)
  b = parts()
  b.rod(skin, [0, -45, 10], [0, 40, 4], 54, 50, 10)
  // Pale corpse-ash asymmetric face facing -z (turns to +z at 180 deg).
  b.oval(skin, 0, 96, -4, 170, 214, 194)
  b.box(pale, 0, 126, -86, 134, 22, 32, 10)
  b.oval(pale, -46, 76, -74, 52, 44, 42)
  b.oval(pale, 48, 82, -74, 44, 36, 40)
  b.oval(hollow, -48, 90, -82, 34, 24, 16)
  b.oval(hollow, 48, 66, -78, 36, 28, 16)
  b.oval(bruise, -30, 134, -90, 22, 14, 10)
  b.oval(0x5c463e, 50, 88, -86, 12, 12, 9)
  // Crooked nose with dark nostrils.
  b.oval(pale, 3, 92, -101, 32, 34, 28)
  b.oval(0x160a09, -8, 81, -107, 11, 8, 8)
  b.oval(0x160a09, 12, 82, -106, 13, 9, 8)
  // Wide unblinking bloodshot staring eyes, completely clear of the helmet brow!
  for (const s of sides) {
    b.oval(0x1e1418, s * 35, 108, -90, 48, 36, 18)
    b.oval(0xede7cf, s * 35, 108 + (s > 0 ? 2 : 0), -96, 32, s > 0 ? 23 : 21, 14)
    b.oval(0x881c16, s * 46, 108 + (s > 0 ? 2 : 0), -99, 8, 6, 4)
    b.oval(0x080606, s * 35, 108 + (s > 0 ? 2 : 0), -103, s > 0 ? 6.5 : 8.5, s > 0 ? 6.5 : 8.5, 5)
    b.box(0x261d17, s * 35, 126, -96, 40, 7, 12, 3, 0, 0, -s * 0.22)
  }
  // Recessed dark mouth, thin corpse-bruised stretched upper lip, dark gums & 11 rotten teeth.
  b.oval(mouth, 0, 56, -74, 108, 56, 48)
  b.box(lip, 0, 70, -95, 92, 9, 16, 4)
  b.box(gum, 0, 65, -94, 94, 10, 16, 4)
  for (const s of sides) {
    b.box(lip, s * 48, 73, -86, 28, 7, 12, 3, 0, s * 0.42, s * 0.34)
    b.box(blood, s * 54, 71, -84, 18, 5, 10, 2, 0, s * 0.45, s * 0.38)
  }
  for (let i = 0; i < 11; i++) {
    if (i === 3) continue
    const u = (i - 5) / 5
    const x = u * 46, y = 62 + u * u * 10, z = -101 + u * u * 18
    const h = 15 + ((i * 11) % 4) * 3.4
    const tilt = ((i % 3) - 1) * 0.16 + u * 0.2
    b.box(tooth[(i * 7 + 1) % tooth.length], x, y - h / 2, z, 8.4, h, 8, 1.6, (i % 2 ? 0.12 : -0.06), u * 0.35, tilt)
  }
  b.mesh(horrorFace, material)

  // Eye glints aligned cleanly on the exposed staring pupils.
  const glints = parts()
  for (const s of sides) glints.oval(0xffffff, s * 35 - 2, 110 + (s > 0 ? 2 : 0), -106, 3.2, 3.2, 2)
  glints.mesh(horrorFace, glow)

  // Articulated lower jaw: stretched wide with jagged rotten lower teeth & drool.
  const jaw = group(horrorFace, 0, 0.048, -0.024)
  b = parts()
  b.oval(skin, 0, -28, -46, 134, 62, 112)
  b.oval(pale, 0, -44, -76, 78, 36, 46)
  b.oval(mouth, 0, -2, -52, 96, 32, 48)
  b.oval(0x4c1a1d, 0, -8, -64, 50, 16, 40)
  b.box(lip, 0, -16, -78, 84, 8, 14, 4)
  b.box(gum, 0, -10, -76, 84, 10, 16, 4)
  for (let i = 0; i < 10; i++) {
    if (i === 6) continue
    const u = (i - 4.5) / 4.5
    const x = u * 40, y = -8 + u * u * 9, z = -82 + u * u * 16
    const h = 14 + ((i * 13) % 4) * 3.0
    const tilt = ((i % 3) - 1) * 0.18 - u * 0.16
    b.box(tooth[(i * 5 + 2) % tooth.length], x, y + h / 2, z, 8, h, 7.5, 1.5, -0.08, u * 0.3, tilt)
  }
  b.rod(blood, [18, -18, -86], [21, -54, -80], 5.5, 2.5, 5)
  b.rod(drool, [-12, -16, -86], [-14, -64, -81], 4.5, 2, 5)
  b.mesh(jaw, material)

  // --- Normal human pilot face (used in `truth` flashback & `clear` ending) ---
  const normalFace = group(head, 0, 0, 0)
  normalFace.visible = false
  b = parts()
  b.rod(humanSkin, [0, -45, 10], [0, 40, 4], 54, 50, 10)
  b.oval(humanSkin, 0, 88, -4, 168, 210, 192)
  b.oval(humanHair, 0, 114, 20, 174, 138, 170)
  b.oval(humanWarm, 0, 118, -82, 122, 26, 26)
  for (const s of sides) {
    b.oval(0xebe3d6, s * 34, 104, -92, 24, 13, 10)
    b.oval(0x231812, s * 34, 104, -97, 11, 11, 5)
    b.box(humanSkin, s * 34, 111, -92, 32, 7, 12, 3)
    b.box(humanHair, s * 34, 121, -95, 36, 6.5, 10, 3, 0, 0, s * 0.14)
  }
  // Straight nose & concerned natural mouth.
  b.oval(humanWarm, 0, 86, -98, 22, 36, 24)
  b.oval(0x9a6452, 0, 50, -93, 42, 10, 12)
  b.oval(0x3a1816, 0, 50, -96, 28, 5, 7)
  b.oval(humanSkin, 0, 24, -70, 82, 42, 50)
  b.mesh(normalFace, material)

  return { seat, torso, head, jaw, horrorFace, normalFace }
}

export function createHeli() {
  const root = new T.Group()
  const material = new T.MeshLambertMaterial({ vertexColors: true })
  const glass = new T.MeshPhongMaterial({ color: 0x0d1a24, shininess: 90, specular: 0x6688aa, transparent: true, opacity: 0.42, side: T.DoubleSide })
  const glow = new T.MeshBasicMaterial({ vertexColors: true, fog: false })
  const body = 0x2f3a2c, dark = 0x1b1f1a, inner = 0x1f241f, trim = 0x2d332c, stripe = 0xd8d2c0, metal = 0x55585a
  let b = parts()
  // Hollow fuselage shell: floor, roof, left wall, rear bulkhead, front-right
  // and rear-right jambs around the open +x doorway, plus lower nose cowling.
  b.box(body, 0, 590, -100, 2100, 140, 4400, 60)
  b.box(body, 0, 2390, 0, 2100, 160, 4200, 60)
  b.box(body, -1000, 1500, 0, 120, 1800, 4200, 40)
  b.box(body, 0, 1500, 2030, 2100, 1800, 140, 40)
  b.box(body, 1000, 1500, -1350, 120, 1800, 1500, 40)
  b.box(body, 1000, 1500, 1650, 120, 1800, 900, 40)
  b.box(body, 1000, 2290, 300, 120, 220, 1800, 20)
  // Lower nose housing (leaves the upper cockpit windshield open to the night sky).
  b.box(body, 0, 960, -2750, 1840, 740, 1500, 260)
  // Windshield A-pillars and center mullion.
  for (const s of sides) b.rod(dark, [s * 880, 1300, -2600], [s * 920, 2320, -2060], 56, 56, 8)
  b.rod(dark, [0, 1300, -2800], [0, 2320, -2080], 34, 34, 6)
  // Engine housing and exterior stripes.
  b.box(body, 0, 2650, 400, 1400, 600, 2600, 200)
  b.box(dark, 0, 2950, 400, 600, 300, 900, 80)
  b.box(stripe, -1062, 1250, 0, 12, 160, 4220)
  b.box(0x8a1c14, -1064, 1060, 0, 12, 60, 4224)
  b.box(stripe, 1062, 1250, -1350, 12, 160, 1500)
  b.box(stripe, 1062, 1250, 1650, 12, 160, 900)
  b.box(dark, 1060, 2350, 300, 40, 60, 2000)
  // Interior cabin framing, cockpit dashboard, cyclic stick and pilot seat.
  for (const z of [-1350, -400, 600, 1550]) b.box(trim, 0, 2280, z, 1860, 70, 90)
  b.box(inner, 0, 1080, -2180, 1760, 560, 520, 40)
  b.box(dark, 0, 1340, -2120, 1660, 140, 420, 24, 0.25)
  b.rod(metal, [0, 660, -1840], [0, 1140, -1840], 18, 16, 6)
  b.box(dark, 0, 960, -1240, 540, 640, 110, 30)
  b.box(dark, 0, 680, -1480, 540, 120, 520, 30)
  b.box(inner, -740, 960, 400, 340, 90, 2200, 20)
  // Rear bulkhead bench and right-side jump seats for surviving squadmates.
  b.box(inner, 0, 960, 1740, 1760, 90, 360, 20)
  b.box(inner, 740, 960, -880, 340, 90, 560, 20)
  b.box(inner, 740, 960, 1480, 340, 90, 480, 20)
  for (const [bx, bz] of [[-740, -560], [-740, 400], [-740, 1360], [-560, 1740], [560, 1740], [740, -880], [740, 1480]]) {
    b.rod(dark, [bx, 660, bz], [bx, 930, bz], 22, 22, 6)
  }
  // Tail boom and fins.
  b.rod(body, [0, 2100, 2000], [0, 2350, 8200], 560, 260, 12)
  b.box(body, 0, 3100, 8100, 120, 1600, 900, 40, -0.35)
  b.box(body, 0, 2300, 7600, 1900, 100, 500, 30)
  b.box(stripe, 0, 3500, 8250, 126, 300, 500, 10, -0.35)
  // Skids.
  for (const s of sides) {
    b.rod(metal, [s * 900, 200, -1600], [s * 900, 200, 2200], 50, 50, 8)
    b.rod(metal, [s * 900, 200, -1600], [s * 900, 420, -2100], 50, 50, 8)
    for (const z of [-900, 1300]) b.rod(metal, [s * 900, 200, z], [s * 750, 620, z], 45, 45, 8)
  }
  b.rod(metal, [0, 2950, 400], [0, 3350, 400], 120, 120, 12)
  // Searchlight under the nose.
  b.box(dark, 0, 520, -3000, 300, 220, 300, 40)
  b.mesh(root, material)
  const cockpit = new T.Mesh(new T.SphereGeometry(1, 16, 10, 0, PI * 2, 0, PI / 2), glass)
  cockpit.scale.set(0.92, 0.95, 1.1)
  cockpit.rotation.x = -PI / 2
  cockpit.position.set(0, 1.55, -2.55)
  root.add(cockpit)
  // Exterior nav lights + glowing cockpit avionics gauges & radar screen.
  const lights = parts()
  lights.oval(0xff2a1a, -1060, 1500, -1500, 80, 80, 80)
  lights.oval(0x2aff5a, 1060, 1500, -1500, 80, 80, 80)
  lights.oval(0xfff4d8, 0, 500, -3160, 200, 160, 40)
  lights.box(0xffc987, 900, 2200, 300, 30, 40, 1400)
  lights.oval(0xff2a1a, 0, 3950, 8300, 90, 90, 90)
  // Glowing cockpit instrument panel dials visible from the passenger seat.
  lights.box(0x3aff88, -420, 1300, -1930, 240, 150, 10)
  lights.box(0x2cd47a, 0, 1300, -1930, 320, 140, 10)
  lights.box(0xffa438, 420, 1300, -1930, 220, 120, 10)
  for (let i = -3; i <= 3; i++) lights.oval(i % 2 ? 0xff4028 : 0x56ffaa, i * 180, 1180, -1925, 24, 24, 10)
  const beacon = lights.mesh(root, glow)
  // Pilot seated in front + dedicated cabin light (activated during the twist).
  const pilot = buildPilot(root, material, glow)
  const cabinLight = new T.PointLight(0xffb470, 0, 5.5, 1.3)
  cabinLight.position.set(0.1, 1.88, -0.78)
  root.add(cabinLight)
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
    root, pilot, cabinLight,
    setPilot({ turn = 0, tilt = 0, grin = 0, light = 0, color = 0xffb470, horror = true, slump = 0 } = {}) {
      pilot.horrorFace.visible = horror
      pilot.jaw.visible = horror
      pilot.normalFace.visible = !horror
      pilot.torso.rotation.set(-0.52 * slump, 0, 0.34 * slump)
      pilot.head.rotation.set(tilt * 0.15 + 0.36 * slump, turn, tilt)
      pilot.jaw.rotation.x = -grin
      cabinLight.intensity = light
      cabinLight.color.setHex(color)
    },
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
