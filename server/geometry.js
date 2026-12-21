import { eyeHeight } from '../shared.js'

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

// Returns the first non-negative distance along the ray inside a box.
// A near-zero component is treated as parallel to that pair of planes.
function boxDistance(x, y, z, dx, dy, dz, b, pad) {
  const w = b.w / 2 + pad, d = b.d / 2 + pad
  const base = b.y ?? 0, top = base + b.h
  const rx = b.x - x, rz = b.z - z
  let near = 0, far = Infinity
  if (Math.abs(dx) < 1e-9) {
    if (Math.abs(rx) > w) return Infinity
  } else {
    const a = (rx - w) / dx, c = (rx + w) / dx
    near = Math.max(near, Math.min(a, c))
    far = Math.max(a, c)
    if (near > far) return Infinity
  }
  if (Math.abs(dz) < 1e-9) {
    if (Math.abs(rz) > d) return Infinity
  } else {
    const a = (rz - d) / dz, c = (rz + d) / dz
    near = Math.max(near, Math.min(a, c))
    far = Math.min(far, Math.max(a, c))
    if (near > far) return Infinity
  }
  if (Math.abs(dy) < 1e-9) {
    if (y > top || y < base) return Infinity
  } else {
    const a = (base - y) / dy, c = (top - y) / dy
    near = Math.max(near, Math.min(a, c))
    far = Math.min(far, Math.max(a, c))
  }
  return near <= far ? near : Infinity
}

export function clearPath(map, from, to, padding = 0, fromHeight = 0, toHeight = 0) {
  for (const b of map.boxes) {
    if (boxDistance(from.x, fromHeight, from.z,
      to.x - from.x, toHeight - fromHeight, to.z - from.z, b, padding) < 1) return false
  }
  return true
}

// Intersect an upright finite cylinder. Separate head, torso and leg volumes
// allow precise cover tests even when one player is jumping or crouching.
function hitCylinder(x, y, z, dx, dy, dz, radius, min, max) {
  const a = dx * dx + dz * dz
  const b = x * dx + z * dz
  const c = x * x + z * z - radius * radius
  const det = b * b - a * c
  if (det < 0) return Infinity
  let near = Math.max(0, (-b - Math.sqrt(det)) / a)
  let far = (-b + Math.sqrt(det)) / a
  if (Math.abs(dy) < 1e-9) {
    if (y < min || y > max) return Infinity
  } else {
    const t0 = (min - y) / dy, t1 = (max - y) / dy
    near = Math.max(near, Math.min(t0, t1))
    far = Math.min(far, Math.max(t0, t1))
  }
  return near <= far ? near : Infinity
}

export function trace(map, players, shooter, yaw, pitch) {
  const { x, z } = shooter
  const y = shooter.y + eyeHeight(shooter)
  const dx = -Math.sin(yaw) * Math.cos(pitch)
  const dy = Math.sin(pitch)
  const dz = -Math.cos(yaw) * Math.cos(pitch)
  let range = dy < 0 ? Math.min(140, ((map.bottom ?? 0) - y) / dy) : 140
  // Limit impact effects to arena edges.
  if (dx) range = Math.min(range, (Math.sign(dx) * map.width / 2 - x) / dx)
  if (dz) range = Math.min(range, (Math.sign(dz) * map.depth / 2 - z) / dz)
  for (const b of map.boxes) {
    range = Math.min(range, boxDistance(x, y, z, dx, dy, dz, b, 0))
  }
  let victim = null, part = null
  for (const p of players) {
    if (p.team === shooter.team || !p.hp) continue
    const eye = eyeHeight(p)
    const legs = p.crouch ? 0.38 : 0.70
    const hit = (radius, base, top) => hitCylinder(x - p.x, y - p.y, z - p.z, dx, dy, dz, radius, base, top)
    const head = hit(0.205, eye - 0.18, eye + 0.20)
    const body = hit(0.34, legs, eye - 0.18)
    const leg = hit(0.265, 0, legs)
    const t = Math.min(head, body, leg)
    if (t >= range) continue
    victim = p
    part = t === head ? 'head' : t === body ? 'body' : 'leg'
    range = t
  }
  return { x: x + dx * range, y: y + dy * range, z: z + dz * range, victim, part }
}

// A short forward arc is more forgiving than the firearms' narrow ray.
export function meleeTrace(map, players, p, range) {
  const y = p.y + eyeHeight(p)
  const dx = -Math.sin(p.yaw) * Math.cos(p.pitch)
  const dz = -Math.cos(p.yaw) * Math.cos(p.pitch)
  const dy = Math.sin(p.pitch)
  let nearest = range
  let contact = { x: p.x + dx * range, y: y + dy * range, z: p.z + dz * range, victim: null }
  for (const q of players) {
    if (!q.hp || q.team === p.team) continue
    const x = q.x - p.x, z = q.z - p.z
    const target = Math.min(q.y + eyeHeight(q), Math.max(q.y + 0.3, y + dy * Math.hypot(x, z)))
    const d = Math.hypot(x, z, target - y)
    if (d > nearest || x * dx + z * dz + (target - y) * dy < d * 0.82) continue
    if (!clearPath(map, p, q, 0, y, target)) continue
    nearest = d
    contact = { x: q.x, y: target, z: q.z, victim: q }
  }
  return contact
}
