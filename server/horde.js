import { eyeHeight, slotFor, WEAPONS } from '../shared.js'
import { clearPath, distance } from './geometry.js'
import { navGrid, fieldTo, steer } from './grid.js'

// Bots wait this long before one of them disturbs the tomb, so human players
// get to explore and be frightened first.
export const TAKE_AFTER = 150
const feral = q => (q.role === 'zombie' || q.role === 'king') && q.hp > 0

function sees(match, p, q, range) {
  const d = distance(p, q)
  if (d > range || Math.abs(q.y - p.y) > 3.5) return false
  return clearPath(match.map, p, q, 0, p.y + eyeHeight(p), q.y + eyeHeight(q) - 0.35)
}

function timers(brain, dt) {
  for (const key of ['plan', 'react', 'scan', 'wait', 'dodge', 'lunge', 'check']) brain[key] = (brain[key] ?? 0) - dt
}

// Next waypoint along a distance field, with stuck recovery.
function travel(match, p, dist, goal) {
  const brain = p.brain
  if (brain.check <= 0) {
    const moved = brain.anchor ? distance(p, brain.anchor) : 1
    brain.anchor = { x: p.x, z: p.z }
    brain.check = 1.1
    if (moved < 0.35 && brain.moving) {
      brain.dodge = 0.55
      brain.side = Math.random() < 0.5 ? -1 : 1
      brain.plan = 0
    }
  }
  if (goal && distance(p, goal) < 5 && clearPath(match.map, p, goal, 0.3, p.y + 0.6, p.y + 0.6)) return goal
  if (brain.plan <= 0 || !brain.next || distance(p, brain.next) < 0.3) {
    brain.next = steer(navGrid(match.map), dist, p) ?? goal
    brain.plan = 0.22
  }
  return brain.next
}

function drive(p, target, yaw, pace) {
  if (!target || distance(p, target) < 0.12) return { forward: 0, right: 0 }
  let direction = Math.atan2(p.x - target.x, p.z - target.z)
  if (p.brain.dodge > 0) direction += p.brain.side * 1.35
  return { forward: Math.cos(direction - yaw) * pace, right: -Math.sin(direction - yaw) * pace }
}

function heading(p, target) {
  return target ? Math.atan2(p.x - target.x, p.z - target.z) : p.yaw
}

export function survivor(match, p, dt) {
  const brain = p.brain
  timers(brain, dt)
  const spec = match.map.zombie, grid = navGrid(match.map)
  if (brain.scan <= 0 || (brain.enemy && !feral(brain.enemy))) {
    let enemy = null, nearest = 15
    for (const q of match.players) {
      if (!feral(q) || q.down > 0) continue
      const d = distance(p, q)
      if (d < nearest && sees(match, p, q, d + 0.1)) {
        nearest = d
        enemy = q
      }
    }
    if (enemy !== brain.enemy) brain.react = 0.4 + Math.random() * 0.4
    brain.enemy = enemy
    brain.scan = 0.15
  }
  const enemy = p.role === 'human' && brain.enemy && feral(brain.enemy) ? brain.enemy : null
  let goal = null, dist = null, use = false, pace = 0.85, sprint = false
  const t = match.treasure
  if (match.stage === 'explore') {
    const routes = spec.routes, lane = p.spawn % routes.length, route = routes[lane]
    brain.leg ??= 0
    const crew = match.players.filter(q => q.bot && q.role === 'human').sort((a, b) => a.spawn - b.spawn)
    if (!t.carrier && match.elapsed > TAKE_AFTER && crew[0] === p) {
      goal = { x: spec.treasure.x, z: spec.treasure.z + 1.25 }
      dist = fieldTo(grid, 'altar', goal)
      use = distance(p, spec.treasure) <= spec.treasure.r - 0.25
    } else if (brain.leg < route.length) {
      goal = route[brain.leg]
      dist = fieldTo(grid, 'route' + lane + ':' + brain.leg, goal)
      if (distance(p, goal) < 1.7) {
        brain.leg++
        brain.wait = 0.8 + Math.random() * 2.6
        brain.look = p.yaw + (Math.random() - 0.5) * 3
      }
    } else {
      const post = spec.posts[p.spawn % spec.posts.length]
      goal = post
      dist = fieldTo(grid, 'post' + (p.spawn % spec.posts.length), post)
    }
    pace = 0.62
  } else if (p.role === 'human' || p.role === 'bitten') {
    const pad = spec.heli, angle = p.spawn / 12 * Math.PI * 2
    goal = match.stage === 'board' || p.role === 'bitten' ? pad :
      { x: pad.x + Math.cos(angle) * 3.7, z: pad.z + Math.sin(angle) * 3.7 }
    dist = fieldTo(grid, 'heli', pad)
    sprint = !enemy || distance(p, enemy) > 11
    pace = p.role === 'bitten' ? 0.5 : 1
    // Back away from close zombies and from crewmates who are turning.
    const threat = match.players.filter(q => (feral(q) && q.down <= 0) || (q.role === 'bitten' && q !== p))
      .reduce((best, q) => {
        const d = distance(p, q)
        return d < (q.role === 'bitten' ? 4.5 : 5.5) && d < best.d ? { q, d } : best
      }, { q: null, d: Infinity }).q
    if (p.role === 'human' && threat && match.stage !== 'board') {
      const d = Math.max(0.1, distance(p, threat))
      const away = { x: p.x + (p.x - threat.x) / d * 4 + (pad.x - p.x) * 0.15, z: p.z + (p.z - threat.z) / d * 4 + (pad.z - p.z) * 0.15 }
      if (clearPath(match.map, p, away, 0.36, p.y + 0.5, p.y + 0.5)) {
        goal = away
        dist = null
      }
    }
  }
  const resting = match.stage === 'explore' && brain.wait > 0 && !use
  const target = !resting && !use && goal && distance(p, goal) > 0.6 ? (dist ? travel(match, p, dist, goal) : goal) : null
  brain.moving = !!target
  let yaw = resting ? brain.look ?? p.yaw : heading(p, target), pitch = 0, fire = false
  if (enemy) {
    const d = Math.max(1, distance(p, enemy))
    const aim = enemy.y + eyeHeight(enemy) - (enemy.king ? 0.05 : 0.12)
    yaw = Math.atan2(p.x - enemy.x, p.z - enemy.z)
    pitch = Math.atan2(aim - p.y - eyeHeight(p), d)
    if (brain.react <= 0 && p.ammo > 0 && !p.reload) {
      fire = true
      brain.react = 0.16 + Math.random() * 0.2
      const scatter = (0.48 + 0.024 * d) / d
      yaw += (Math.random() * 2 - 1) * scatter
      pitch += (Math.random() * 2 - 1) * scatter * 0.6
    }
  }
  const move = drive(p, target, yaw, pace)
  const gun = WEAPONS[p.weapon]
  return {
    ...move, yaw, pitch, use, fire, sprint: sprint && !fire,
    slot: !p.ammo && !p.reserve && p.weapon !== 'pistol' ? 2 : p.slot || slotFor(p.primary),
    reload: !enemy && gun.mag > 0 && p.ammo < gun.mag * 0.4,
  }
}

export function undead(match, p, dt) {
  const brain = p.brain
  timers(brain, dt)
  if (p.flash > 0.3) {
    // Flashbangs leave the dead stumbling about.
    brain.reel = (brain.reel ?? p.yaw) + (Math.random() - 0.5) * dt * 9
    return { forward: 0.35, right: 0, yaw: brain.reel, pitch: 0 }
  }
  if (brain.scan <= 0 || (brain.prey && brain.prey.role !== 'human')) {
    let prey = null, nearest = 15
    const carrier = p.king && match.players.find(q => q.id === match.treasure.carrier && q.role === 'human')
    if (carrier && sees(match, p, carrier, 22)) prey = carrier
    else for (const q of match.players) {
      if (q.role !== 'human') continue
      const d = distance(p, q)
      if (d < nearest && sees(match, p, q, d + 0.1)) {
        nearest = d
        prey = q
      }
    }
    brain.prey = prey
    brain.scan = 0.2
  }
  const prey = brain.prey?.role === 'human' ? brain.prey : null
  const range = p.king ? 2.25 : WEAPONS.claw.range
  let target, fire = false
  if (prey) {
    target = { x: prey.x, z: prey.z }
    const d = distance(p, prey)
    if (p.king && d < 8 && brain.lunge <= 0) {
      p.lunge = 0.7
      brain.lunge = 4 + Math.random() * 2
    }
    brain.moving = d > range * 0.6
    if (d < range - 0.12 && Math.abs(prey.y - p.y) < 1.5) fire = true
  } else {
    const dist = p.king && match.chase ? match.chase : match.hunt
    target = dist ? travel(match, p, dist, null) : null
    brain.moving = !!target
  }
  const yaw = heading(p, target)
  const eye = prey ? prey.y + 1.3 - p.y - eyeHeight(p) : 0
  return {
    ...drive(p, brain.moving ? target : null, yaw, 1), yaw,
    pitch: prey ? Math.atan2(eye, Math.max(0.5, distance(p, prey))) : 0,
    fire, sprint: true, jump: brain.dodge > 0.4 && Math.random() < 0.03,
  }
}
