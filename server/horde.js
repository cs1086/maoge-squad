import { eyeHeight, slotFor, WEAPONS } from '../shared.js'
import { clearPath, distance } from './geometry.js'
import { navGrid, fieldTo, steer } from './grid.js'
import { TIMES, RITE, inChamber, inB2 } from '../crypt.js'

// A bot shoots the bell this long into the wait, so human players get the
// first chance to ring it.
export const RING_AFTER = 12
// Seconds into the sealed fight before bots focus the undead masters.
export const FOCUS = 3.5
const feral = q => (q.role === 'zombie' || q.role === 'king' || q.role === 'cursed') && q.hp > 0
// While the seal or B2 gate stands, the living and the dead on either side of
// it can see each other but never meet.
const parted = (match, p, q) =>
  (match.seal === 'up' && inChamber(match.map, p) !== inChamber(match.map, q)) ||
  (match.b2Door === 'shut' && inB2(match.map, p) !== inB2(match.map, q))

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

// Step away from close zombies and from crewmates who are turning.
function evade(match, p, goal, toward) {
  const threat = match.players.filter(q => ((feral(q) && q.down <= 0) || (q.role === 'bitten' && q !== p)) && !parted(match, p, q))
    .reduce((best, q) => {
      const d = distance(p, q)
      return d < (q.role === 'bitten' ? 4.5 : 5.5) && d < best.d ? { q, d } : best
    }, { q: null, d: Infinity }).q
  if (p.role !== 'human' || !threat) return null
  const d = Math.max(0.1, distance(p, threat))
  const away = { x: p.x + (p.x - threat.x) / d * 4 + (toward.x - p.x) * 0.15, z: p.z + (p.z - threat.z) / d * 4 + (toward.z - p.z) * 0.15 }
  return clearPath(match.map, p, away, 0.36, p.y + 0.5, p.y + 0.5) ? away : null
}

export function survivor(match, p, dt) {
  const brain = p.brain
  timers(brain, dt)
  const spec = match.map.zombie, grid = navGrid(match.map), stage = match.stage
  if (brain.scan <= 0 || (brain.enemy && !feral(brain.enemy))) {
    let enemy = null, nearest = 15
    // In the sealed chamber, killing all three undead masters detonates the king
    // and opens Basement Floor 2. Once the first panic passes, bots focus them.
    const calm = match.elapsed - match.riteAt > FOCUS
    const targetMaster = stage === 'fight' && calm && match.masters
      .filter(q => feral(q) && q.down <= 0 && sees(match, p, q, 26))
      .sort((a, b) => distance(p, a) - distance(p, b))[0]
    if (targetMaster) enemy = targetMaster
    else for (const q of match.players) {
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
  // Nobody fires while the king rises: he cannot be hurt yet.
  const enemy = p.role === 'human' && stage !== 'rising' && brain.enemy && feral(brain.enemy) ? brain.enemy : null
  let goal = null, dist = null, use = false, pace = 0.85, sprint = false, look = null, mark = null
  const t = match.treasure
  const crew = match.crew.filter(q => q.bot && q.role === 'human').sort((a, b) => a.spawn - b.spawn)
  if (stage === 'bell' || stage === 'arrival') {
    // Wait in front of the arch, then watch the masters arrive.
    const k = p.spawn % spec.crowd.length
    goal = spec.crowd[k]
    dist = fieldTo(grid, 'crowd' + k, goal)
    pace = 0.6
    look = stage === 'bell' ? spec.bell : { x: 0, z: 30 }
    const bell = spec.bell
    if (stage === 'bell' && crew[0] === p && TIMES.bell - match.time > RING_AFTER) {
      const eye = p.y + eyeHeight(p)
      if (distance(p, bell) < 18 && clearPath(match.map, p, bell, 0, eye, bell.y)) mark = bell
      else {
        goal = spec.crowd[2]
        dist = fieldTo(grid, 'crowd2', goal)
      }
    }
  } else if (stage === 'explore' || stage === 'rising') {
    // Follow the masters into the burial chamber and spread out there.
    // Anyone shut out by the seal waits at the north door.
    const k = p.spawn % spec.posts.length
    goal = spec.posts[k]
    dist = fieldTo(grid, 'post' + k, goal)
    if (match.seal === 'up' && !inChamber(match.map, p)) {
      goal = { x: (p.spawn % 3 - 1) * 1.6, z: -45 }
      dist = fieldTo(grid, 'door' + (p.spawn % 3), goal)
    }
    pace = 0.9
    look = stage === 'rising' ? spec.king.leap : spec.treasure
    const inside = crew.filter(q => inChamber(match.map, q))
    if (stage === 'explore' && match.seal === 'up' && !t.carrier && inside[0] === p && match.elapsed - match.sealedAt > RITE.take) {
      goal = { x: spec.treasure.x, z: spec.treasure.z + 1.25 }
      dist = fieldTo(grid, 'altar', goal)
      use = distance(p, spec.treasure) <= spec.treasure.r - 0.25
    }
  } else if (stage === 'b2open' && p.role === 'human') {
    // Follow down the secret passage behind the coffin into Basement Floor 2.
    const k = p.spawn % spec.b2.spots.length
    goal = spec.b2.spots[k]
    dist = fieldTo(grid, 'b2spot' + k, goal)
    pace = 0.9
    look = spec.b2.treasure
  } else if (stage === 'fight' && (p.role === 'human' || p.role === 'bitten')) {
    // Sealed in with the dead: hold the chamber. Those shut out wait at the
    // north door and shoot through the seal.
    if (inChamber(match.map, p)) {
      const k = p.spawn % spec.posts.length
      goal = spec.posts[k]
      dist = fieldTo(grid, 'post' + k, goal)
    } else {
      goal = { x: (p.spawn % 3 - 1) * 1.6, z: -45 }
      dist = fieldTo(grid, 'door' + (p.spawn % 3), goal)
    }
    pace = 0.8
    const away = evade(match, p, goal, goal)
    if (away) {
      goal = away
      dist = null
    }
  } else if (p.role === 'human' || p.role === 'bitten') {
    const pad = spec.heli, angle = p.spawn / 12 * Math.PI * 2
    goal = match.stage === 'board' || p.role === 'bitten' ? pad :
      { x: pad.x + Math.cos(angle) * 3.7, z: pad.z + Math.sin(angle) * 3.7 }
    dist = fieldTo(grid, 'heli', pad)
    sprint = !enemy || distance(p, enemy) > 11
    pace = p.role === 'bitten' ? 0.5 : 1
    const away = match.stage !== 'board' && evade(match, p, goal, pad)
    if (away) {
      goal = away
      dist = null
    }
  }
  const target = !use && goal && distance(p, goal) > 0.6 ? (dist ? travel(match, p, dist, goal) : goal) : null
  brain.moving = !!target
  let yaw = target ? heading(p, target) : look ? heading(p, look) : p.yaw, pitch = 0, fire = false
  if (mark) {
    // Ring the bell: aim at it and fire a few rounds.
    const d = Math.max(1, distance(p, mark))
    yaw = heading(p, mark) + (Math.random() - 0.5) * 0.03
    pitch = Math.atan2(mark.y - p.y - eyeHeight(p), d) + (Math.random() - 0.5) * 0.03
    if (brain.react <= 0 && p.ammo > 0 && !p.reload) {
      fire = true
      brain.react = 0.35
    }
  }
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

// The masters run for the burial chamber, each to a post around the coffin.
export function master(match, p, dt) {
  const brain = p.brain
  timers(brain, dt)
  const post = match.post(p)
  const target = distance(p, post) > 0.25 ? travel(match, p, fieldTo(navGrid(match.map), 'master:' + p.master, post), post) : null
  brain.moving = !!target
  const yaw = target ? heading(p, target) : p.yaw
  return { ...drive(p, target, yaw, 1), yaw, pitch: 0, sprint: true }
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
    if (carrier && sees(match, p, carrier, 22) && !parted(match, p, carrier)) prey = carrier
    else for (const q of match.players) {
      if (q.role !== 'human' || parted(match, p, q)) continue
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
  const cursed = p.role === 'cursed'
  const range = p.king ? 2.25 : cursed ? 2.3 : WEAPONS.claw.range
  let target, fire = false
  if (prey) {
    target = { x: prey.x, z: prey.z }
    const d = distance(p, prey)
    if (p.king && d < 8 && brain.lunge <= 0) {
      p.lunge = 0.7
      brain.lunge = 4 + Math.random() * 2
    }
    // Cursed NPCs creep close and stare/grin eerily without actually attacking.
    brain.moving = cursed ? d > 2.35 : d > range * 0.6
    if (!cursed && d < range - 0.12 && Math.abs(prey.y - p.y) < 1.5) fire = true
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
    fire, sprint: !cursed, jump: !cursed && brain.dodge > 0.4 && Math.random() < 0.03,
  }
}
