import { eyeHeight, WEAPONS } from '../shared.js'
import { clearPath } from './geometry.js'

const RADIUS = 0.085
const GRAVITY = 15

export function launch(p, id) {
  const horizontal = 16 * Math.cos(p.pitch)
  return {
    id, owner: p.id, team: p.team, weapon: p.weapon, time: WEAPONS[p.weapon].fuse,
    x: p.x, y: p.y + eyeHeight(p) - 0.08, z: p.z,
    vx: -Math.sin(p.yaw) * horizontal, vz: -Math.cos(p.yaw) * horizontal,
    vy: Math.sin(p.pitch) * 16 + 3.2,
  }
}

function slide(g, map, dt, axis, velocity, other, size, depth, extent) {
  const delta = g[velocity] * dt
  if (!delta) return
  const bound = extent / 2 - RADIUS
  const target = g[axis] + delta
  let next = Math.min(bound, Math.max(-bound, target))
  for (const box of map.boxes) {
    const base = box.y ?? 0
    if (g.y >= base + box.h + RADIUS || g.y <= base - RADIUS) continue
    const half = box[size] / 2 + RADIUS
    if (Math.abs(next - box[axis]) >= half ||
        Math.abs(g[other] - box[other]) >= box[depth] / 2 + RADIUS - 1e-7) continue
    next = box[axis] - Math.sign(delta) * half
  }
  if (next !== target) g[velocity] *= -0.55
  g[axis] = next
}

// Substeps smaller than the projectile diameter prevent tunnelling. Keeping
// the resting height explicit lets a grenade roll off low crates and roofs.
export function advance(g, map, dt) {
  g.time -= dt
  const steps = Math.max(1, Math.ceil(Math.hypot(g.vx, g.vy, g.vz) * dt / RADIUS))
  const step = dt / steps
  for (let i = 0; i < steps; i++) {
    slide(g, map, step, 'x', 'vx', 'z', 'w', 'd', map.width)
    slide(g, map, step, 'z', 'vz', 'x', 'd', 'w', map.depth)
    // Boxes below the grenade are floors. In multi-level maps a box whose
    // base is above it, such as a crypt ceiling, deflects it downwards.
    let floor = (map.bottom ?? 0) + RADIUS, ceiling = Infinity
    for (const b of map.boxes) {
      if (Math.abs(g.x - b.x) < b.w / 2 + RADIUS - 1e-7 &&
          Math.abs(g.z - b.z) < b.d / 2 + RADIUS - 1e-7) {
        const base = b.y ?? 0
        if (g.y >= base) floor = Math.max(floor, base + b.h + RADIUS)
        else ceiling = Math.min(ceiling, base - RADIUS)
      }
    }
    g.vy -= GRAVITY * step
    g.y += g.vy * step
    if (g.y > ceiling) {
      g.y = ceiling
      if (g.vy > 0) g.vy *= -0.3
    }
    if (g.y <= floor) {
      g.y = floor
      const bounce = g.vy < -1.4
      g.vy = bounce ? -g.vy * 0.36 : 0
      const friction = bounce ? 0.71 : Math.exp(-5 * step)
      g.vx *= friction
      g.vz *= friction
    }
  }
  return g.time <= 1e-7
}

export function fragDamage(map, grenade, p) {
  if (p.team === grenade.team && p.id !== grenade.owner) return 0
  const h = eyeHeight(p)
  const range = Math.hypot(grenade.x - p.x, grenade.z - p.z, grenade.y - p.y - h * 0.62)
  const { radius, damage } = WEAPONS.frag
  if (range >= radius) return 0
  let exposed = 0
  for (const level of [0.25, 0.62, 1]) {
    if (clearPath(map, grenade, p, 0, grenade.y, p.y + h * level)) exposed++
  }
  const falloff = Math.min(1, (radius - range) / (radius - 1.5))
  return Math.round(damage * falloff * exposed / 3)
}

export function flashStrength(map, grenade, p) {
  const eye = p.y + eyeHeight(p)
  const dx = grenade.x - p.x, dy = grenade.y - eye, dz = grenade.z - p.z
  const range = Math.hypot(dx, dy, dz)
  const radius = WEAPONS.flash.radius
  if (range >= radius || !clearPath(map, grenade, p, 0, grenade.y, eye)) return 0
  const horizontal = -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw)
  const facing = (horizontal * Math.cos(p.pitch) + dy * Math.sin(p.pitch)) / (range || 1)
  const falloff = Math.min(1, (radius - range) / (radius - 4))
  return Math.min(1, falloff * (0.14 + 0.86 * Math.max(0, facing)))
}
