// Shared by the authoritative simulation and local movement prediction.
// Distances in metres. Durations and dt in seconds. Y is the player's feet.
export const WEAPONS = {
  rifle:  { name: 'AR-4',  mag: 30, reserve: 120, damage: 34,  interval: 0.100, reload: 2.15 },
  smg:    { name: 'V-9',   mag: 36, reserve: 144, damage: 26,  interval: 0.073, reload: 1.70 },
  sniper: { name: 'SR-25', mag: 10, reserve: 40,  damage: 102, interval: 0.950, reload: 2.85 },
  pistol: { name: 'P-12',  mag: 12, reserve: 48,  damage: 38,  interval: 0.215, reload: 1.30 },
  knife:  { name: '戰術刀', mag: 0, reserve: 0, damage: 65, interval: 0.46, reload: 0, range: 1.9 },
  frag:   { name: '破片手榴彈', mag: 1, reserve: 0, damage: 130, interval: 0.50, reload: 0, radius: 8, fuse: 2 },
  flash:  { name: '閃光彈', mag: 1, reserve: 0, damage: 0, interval: 0.50, reload: 0, radius: 17, fuse: 1.45 },
  // Zombie mode only. Infected players and the zombie king bite instead of shooting.
  claw:   { name: '屍爪', mag: 0, reserve: 0, damage: 0, interval: 0.65, reload: 0, range: 1.75 },
}

export const SLOTS = Object.freeze({
  1: 'rifle', 2: 'pistol', 3: 'knife', 4: 'sniper', 5: 'frag', 6: 'flash', 7: 'smg',
})
const slotNumbers = Object.fromEntries(Object.entries(SLOTS).map(([n, weapon]) => [weapon, Number(n)]))
export const slotFor = weapon => slotNumbers[weapon] ?? 1
export const throwable = weapon => weapon === 'frag' || weapon === 'flash'

export const RADIUS = 0.36
// Highest ledge a grounded player walks onto, such as a stair or a low dais.
export const STEP_UP = 0.45

export function eyeHeight(p) {
  return p.crouch ? 1.08 : 1.60
}

// The floor is the highest box top under the player's footprint that is not
// above their feet. Boxes have an optional base height, so multi-level maps
// can stack floors, stairs and ceilings. The original maps keep y = 0.
export function groundAt(map, x, z, y) {
  let floor = map.bottom ?? 0
  for (const b of map.boxes) {
    const top = (b.y ?? 0) + b.h
    if (top <= floor || top > y + 1e-4) continue
    if (Math.abs(x - b.x) < b.w / 2 + RADIUS && Math.abs(z - b.z) < b.d / 2 + RADIUS) floor = top
  }
  return floor
}

function moveAxis(p, map, alongX, delta, climb) {
  if (!delta) return
  const primary = alongX ? 'x' : 'z'
  const cross = alongX ? 'z' : 'x'
  const limit = (alongX ? map.width : map.depth) / 2 - RADIUS
  const head = p.y + (p.crouch ? 1.3 : 1.85)
  let next = Math.max(-limit, Math.min(limit, p[primary] + delta))
  for (const b of map.boxes) {
    const base = b.y ?? 0
    if (base + b.h <= p.y + climb || base >= head) continue
    const half = (alongX ? b.w : b.d) / 2 + RADIUS
    if (Math.abs(next - b[primary]) >= half) continue
    if (Math.abs(p[cross] - b[cross]) >= (alongX ? b.d : b.w) / 2 + RADIUS - 1e-7) continue
    next = b[primary] - Math.sign(delta) * half
  }
  p[primary] = next
}

export function movePlayer(p, input, map, dt) {
  p.yaw = input.yaw
  p.pitch = input.pitch
  p.crouch = !!input.crouch
  p.vy = p.vy || 0
  let floor = groundAt(map, p.x, p.z, p.y)
  if (input.jump && p.y <= floor + 1e-6 && !p.crouch) p.vy = 6.2
  const f = input.forward || 0, r = input.right || 0
  const weight = (p.speed ?? 1) * ({ sniper: 0.88, smg: 1.08, pistol: 1.08, knife: 1.18 }[p.weapon] ?? 1)
  // The undead always run flat out, even while clawing.
  const feral = p.role === 'zombie' || p.role === 'king'
  const speed = p.crouch ? 2.4 : feral ? 7.4 : input.aim ? 3.1 : input.sprint && !input.fire ? 7.4 : 5.35
  const distance = dt * speed * weight / Math.max(1, Math.hypot(f, r))
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw)
  // Substeps keep prediction stable across slow frames and thin walls.
  const steps = Math.max(1, Math.ceil(dt * 60))
  const seconds = dt / steps
  for (let i = 0; i < steps; i++) {
    const grounded = p.y <= floor + 1e-6 && p.vy <= 0
    p.y = Math.max(floor, p.y + p.vy * seconds - 10 * seconds * seconds)
    p.vy = p.y > floor ? p.vy - 20 * seconds : 0
    const climb = grounded ? STEP_UP : 0
    moveAxis(p, map, true, (r * cos - f * sin) * distance / steps, climb)
    moveAxis(p, map, false, (-f * cos - r * sin) * distance / steps, climb)
    floor = groundAt(map, p.x, p.z, p.y + climb)
    // Walk up onto steps, and stay on the stairs when walking down them.
    if (floor > p.y || (grounded && p.y - floor <= STEP_UP + 0.05)) {
      p.y = floor
      p.vy = 0
    }
  }
}
