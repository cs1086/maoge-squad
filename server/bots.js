import { eyeHeight, slotFor } from '../shared.js'
import { clearPath, distance } from './geometry.js'
import { waypoint } from './navigation.js'

// Split the boarding team between the beacon and both dock approaches.
// The first guard stays by the ramp while the others can sweep for stragglers.
const approaches = [{ x: -6, z: -5 }, { x: 6, z: 1 }, { x: 22, z: 1 }]
const guards = [{ x: 27, z: -28 }, { x: 15, z: -21 }, { x: 25, z: -10 }]

function target(match, p) {
  let nearest = 45, enemy = null
  for (const other of match.players) {
    if (!other.hp || p.team === other.team) continue
    const d = distance(p, other)
    if (d >= nearest) continue
    if (!clearPath(match.map, p, other, 0, p.y + eyeHeight(p), other.y + eyeHeight(other))) continue
    nearest = d
    enemy = other
  }
  return enemy
}

function objective(match, p, brain) {
  const red = p.team === 'red'
  const { map, bomb, sample, time, round } = match
  if (sample?.carrier) return red ? map.exit : sample
  if (bomb) return bomb
  const lane = (p.spawn + round) % 3
  if (map.escape) {
    if (red) {
      const route = approaches[lane]
      if (distance(p, route) < 1.2 || p.z < route.z || time < 100) brain.crossed = true
      return brain.crossed ? map.escape : route
    }
    if (lane === 0 || time >= 96 - lane * 3) return guards[lane]
    const runners = match.players.filter(other => other.team === 'red' && other.hp)
    return runners[p.spawn % runners.length] ?? guards[lane]
  }
  const site = sample ?? map.sites[(p.spawn + round) % 2]
  if (red && sample && !brain.crossed && lane !== 0) {
    const route = lane === 1 ? { x: -20, z: 1 } : { x: 20, z: 0 }
    if (distance(p, route) < 1.2 || p.z < 0 || time < 100) brain.crossed = true
    else return route
  }
  // Defend the objectives first, then sweep the approaches if attackers linger.
  if (!red && time < 96 - lane * 3) {
    const alive = match.players.filter(other => other.team === 'red' && other.hp)
    return alive[p.spawn % alive.length] ?? site
  }
  if (!red && sample && sample.z === map.sample.z) {
    // Keep one guard in the lab and cover the entrances from both flanks.
    if (lane === 1) return { x: -21, z: -9 }
    if (lane === 2) return { x: 18, z: -7 }
  }
  if (!red && !sample && p.spawn >= 2) {
    return { x: site.x + 2.5, z: site.z + 3 }
  }
  return site
}

export function think(match, p, dt) {
  const brain = p.brain
  brain.plan -= dt
  brain.react -= dt
  brain.scan -= dt
  if (p.flash > 0.22) {
    brain.enemy = null
    brain.scan = 0.05
  } else if (brain.scan <= 0 || (brain.enemy && !brain.enemy.hp)) {
    const enemy = target(match, p)
    if (brain.enemy !== enemy) brain.react = 0.50 + Math.random() * 0.45
    brain.enemy = enemy
    brain.scan = 0.12
  }
  const enemy = brain.enemy
  const close = enemy && distance(p, enemy) < 1.65
  const goal = objective(match, p, brain)
  const action = match.action(p)
  const use = !!action && (!enemy || p.progress > 0 || match.time < 7)
  const board = match.map.escape && p.team === 'red' && distance(p, match.map.escape) < 12
  const rush = !!(match.bomb || match.sample?.carrier || board) || match.time < 15
  const move = !use && distance(p, goal) > 1.2 && (!enemy || rush || distance(p, enemy) > 23)
  if (move && (brain.plan <= 0 || !brain.next || distance(p, brain.next) < 0.09)) {
    brain.next = waypoint(match.map, p, goal)
    brain.plan = 0.60
  }
  const direction = move ? Math.atan2(p.x - brain.next.x, p.z - brain.next.z) : p.yaw
  let yaw = direction, pitch = 0, fire = false
  if (enemy && !use) {
    const d = Math.max(1, distance(p, enemy))
    const eye = enemy.y + eyeHeight(enemy)
    const h = p.y + eyeHeight(p)
    const chest = clearPath(match.map, p, enemy, 0, h, eye - 0.43)
    yaw = Math.atan2(p.x - enemy.x, p.z - enemy.z)
    pitch = Math.atan2(eye - h - (chest ? 0.43 : 0.04), d)
    if (brain.react <= 0) {
      fire = true
      brain.react = 0.14 + Math.random() * 0.18
      const scatter = close ? 0.1 : (0.53 + 0.021 * d + p.flash * 3) / d
      yaw += (Math.random() * 2 - 1) * scatter
      pitch += (Math.random() * 2 - 1) * scatter * 0.65
    }
  } else if (!move) {
    yaw = p.team === 'red' ? 0 : Math.PI
  }
  return {
    forward: move ? Math.cos(direction - yaw) * 0.85 : 0,
    right: move ? -Math.sin(direction - yaw) * 0.85 : 0,
    yaw, pitch, use, fire,
    slot: close ? 3 : p.weapon === 'knife' ? slotFor(p.primary) : !p.ammo && !p.reserve ? 2 : p.slot,
    reload: !enemy && p.ammo < 12, sprint: rush && !enemy,
  }
}
