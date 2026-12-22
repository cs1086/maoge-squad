import { Match, STEP, loadout, safeName, snapshot, grenadeState, rounded } from './match.js'
import { movePlayer, WEAPONS, slotFor, eyeHeight, groundAt } from '../shared.js'
import { clearPath, distance, trace } from './geometry.js'
import { navGrid, field } from './grid.js'
import { survivor, undead, master } from './horde.js'
import { TIMES, RITE, SCRIPT, arrival, walls, inChamber } from '../crypt.js'

// 喪屍模式. Up to twelve raiders wait at a locked tomb. Shooting the bell on the
// old tree calls three exorcists, who charge into the burial chamber and seal
// it with everyone inside. Taking the luminous pearl wakes the zombie king,
// whose breath turns the masters into zombies, and a bite turns a raider two
// seconds later. Knocking down the undead monk breaks his seal. Only raiders
// who board the helicopter win. Bots fill every empty place.
export const ZOMBIE_PLAYERS = 12
export const TURN = 2
export const ZOMBIE_HP = 300
export const KING_HP = 2400
export const GHOUL_HP = 200
export const MASTER_HP = { monk: 1000, taoist: 400, hunter: 450 }
// How long the seal's last flash keeps the chamber's undead on the floor.
export const SHATTER_DOWN = 3.5
// The king watches his new servants from the dais before joining in.
export const KING_WAIT = 8
// Newly turned masters stagger about for a moment before they bite.
export const DAZE = 2
// The client animates the same stages, so the timings live with the map.
export { TIMES, RITE }
const NAMES = ['阿龍', '大熊', '老K', '眼鏡仔', '阿財', '鐵頭', '小六', '阿彪', '老許', '阿萍', '黑狗', '小馬']
const ROLES = ['human', 'bitten', 'zombie', 'king', 'escaped', 'master']
export const STAGES = ['bell', 'arrival', 'explore', 'rising', 'fight', 'escape', 'board']
export const RITES = ['away', 'arrive', 'charge', 'watch', 'chant', 'guard', 'mist', 'turned']
// Nobody bites before the masters fall.
const CALM = new Set(['bell', 'arrival', 'explore', 'rising'])
const kindOf = p => p.king ? 'king' : p.ghoul ? 'ghoul' : p.master ?? 'raider'

function brain() {
  return { plan: 0, scan: 0, react: 0 }
}

export class ZombieMatch extends Match {
  constructor(map, bots = true) {
    super(map, bots)
    this.capacity = ZOMBIE_PLAYERS
    this.hunt = null
    this.chase = null
    this.hunted = 0
  }

  get crew() {
    return this.players.filter(p => !p.king && !p.ghoul && !p.master)
  }

  get masters() {
    return this.players.filter(p => p.master)
  }

  // After the king wakes the horde hunts and the helicopter can come.
  get awake() {
    return !CALM.has(this.stage) || this.stage === 'rising'
  }

  // Colliders for this moment: locked gates, the seal, or neither.
  get walls() {
    return walls(this.map, this)
  }

  reset(phase = 'warmup') {
    if (!this.players.some(p => p.king)) {
      this.players.push({
        id: String(this.nextId++), team: 'blue', king: true, bot: true, name: '殭屍王', spawn: -1,
        kills: 0, deaths: 0, seq: 0, bites: 0, downs: 0, escapes: 0, primary: 'claw',
      })
    }
    if (!this.players.some(p => p.master)) {
      for (const m of this.map.zombie.masters) this.players.push({
        id: String(this.nextId++), team: 'red', master: m.kind, bot: true, name: m.name, spawn: -1,
        kills: 0, deaths: 0, seq: 0, bites: 0, downs: 0, escapes: 0, primary: 'claw',
      })
    }
    this.players = this.players.filter(p => !p.ghoul)
    this.rising = []
    this.phase = phase
    this.time = phase === 'waiting' ? 0 : TIMES.warmup
    this.stage = 'bell'
    this.elapsed = 0
    this.winner = null
    this.reason = ''
    this.bomb = null
    this.sample = null
    this.grenades = []
    this.escaped = 0
    this.infected = 0
    this.heli = 'away'
    this.hunt = this.chase = null
    this.awakener = null
    this.ringer = null
    this.rite = 'away'
    this.riteAt = 0
    this.seal = 'none'
    this.sealedAt = 0
    this.shattered = 0
    this.line = null
    this.said = new Set()
    this.nagged = 0
    const t = this.map.zombie.treasure
    this.treasure = { x: t.x, y: t.y, z: t.z, carrier: null, home: true }
    if (phase === 'warmup') this.round++
    for (const p of this.players) this.spawn(p)
  }

  spawn(p) {
    const common = {
      vy: 0, pitch: 0, crouch: false, progress: 0, action: null, cooldown: 0, reload: 0, flash: 0,
      queued: false, released: true, drawing: false, pending: null, stale: 0, brain: brain(),
      turn: 0, down: 0, slow: 0, lunge: 0, feed: 0, stun: 0, speed: 1, stowed: {}, frags: 0, flashes: 0,
    }
    if (p.ghoul) return Object.assign(p, common)
    if (p.king) {
      const k = this.map.zombie.king
      // The king sleeps in his sarcophagus and cannot be hit until he wakes.
      Object.assign(p, common, {
        x: k.x, y: k.y, z: k.z, yaw: Math.PI, hp: 0, role: 'king', team: 'blue', weapon: 'claw',
        ammo: 0, reserve: 0, slot: 3, lastSlot: 3, input: { yaw: Math.PI, pitch: 0 },
      })
      return
    }
    if (p.master) {
      // The masters wait off stage until the bell calls them. They fight on
      // the raiders' side, so raiders' bullets pass through them.
      const pose = arrival(p.master, 0)
      Object.assign(p, common, {
        x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, hp: 100, role: 'master', team: 'red', weapon: 'claw',
        ammo: 0, reserve: 0, slot: 3, lastSlot: 3, input: { yaw: pose.yaw, pitch: 0 },
      })
      return
    }
    const pos = this.map.spawns.red[p.spawn]
    Object.assign(p, common, pos, loadout(p.primary), {
      y: 0, hp: 100, role: 'human', team: 'red', slot: slotFor(p.primary), lastSlot: slotFor(p.primary),
      frags: 1, flashes: 1, input: { yaw: pos.yaw, pitch: 0 },
    })
  }

  addPlayer(bot, name, primary) {
    const taken = new Set(this.crew.map(p => p.spawn))
    const spawn = [...Array(ZOMBIE_PLAYERS).keys()].find(i => !taken.has(i))
    const p = {
      spawn, bot, id: String(this.nextId++), kills: 0, deaths: 0, seq: 0, bites: 0, downs: 0, escapes: 0,
      name: bot ? NAMES[spawn] : safeName(name), primary: bot ? ['rifle', 'smg', 'rifle', 'sniper'][spawn % 4] : primary,
    }
    this.spawn(p)
    // Nobody arrives fresh at the helicopter. Late arrivals rise with the dead.
    if (this.phase === 'live' && this.awake) {
      const k = this.map.zombie.king.leap
      Object.assign(p, { x: k.x, z: k.z, y: groundAt(this.map, k.x, k.z, -5) })
      this.zombify(p)
    }
    this.players.push(p)
    return p
  }

  balance() {
    if (this.bots) {
      const crew = this.crew
      while (crew.length > ZOMBIE_PLAYERS) {
        const extra = crew.findLast(p => p.bot)
        if (!extra) break
        crew.splice(crew.indexOf(extra), 1)
        this.remove(extra)
      }
      for (let i = crew.length; i < ZOMBIE_PLAYERS; i++) this.addPlayer(true, null, 'rifle')
    }
    const humans = this.crew.some(p => !p.bot)
    if (humans && this.phase === 'waiting') this.reset()
    if (!humans && this.phase !== 'waiting') this.reset('waiting')
  }

  addHuman(name, weapon) {
    const crew = this.crew
    if (crew.filter(p => !p.bot).length >= ZOMBIE_PLAYERS) return null
    const primary = ['rifle', 'smg', 'sniper'].includes(weapon) ? weapon : 'rifle'
    // Take over a bot's body so the round keeps exactly twelve raiders.
    const body = crew.find(p => p.bot && p.role === 'human') ?? crew.find(p => p.bot)
    let p
    if (body) {
      p = Object.assign(body, {
        bot: false, name: safeName(name), primary, seq: 0, pending: null, stale: 0,
        kills: 0, deaths: 0, bites: 0, downs: 0, escapes: 0, input: { yaw: body.yaw, pitch: body.pitch },
      })
      if (this.phase !== 'live' && p.role === 'human') this.spawn(p)
    } else p = this.addPlayer(false, name, primary)
    this.balance()
    return p
  }

  // Coffins burst open in a staggered order after the king wakes.
  raise(spot) {
    const g = {
      id: String(this.nextId++), team: 'blue', ghoul: true, bot: true, name: '陪葬屍', spawn: -1,
      kills: 0, deaths: 0, seq: 0, bites: 0, downs: 0, escapes: 0, primary: 'claw',
    }
    this.spawn(g)
    Object.assign(g, {
      x: spot.x, y: spot.y, z: spot.z, yaw: Math.random() * Math.PI * 2, role: 'zombie', hp: GHOUL_HP,
      weapon: 'claw', ammo: 0, reserve: 0, slot: 3, lastSlot: 3, frags: 0, flashes: 0, cooldown: 1.2,
    })
    g.input = { yaw: g.yaw, pitch: 0 }
    this.players.push(g)
  }

  remove(p) {
    if (this.treasure?.carrier === p.id) this.drop(p)
    this.players.splice(this.players.indexOf(p), 1)
  }

  removeHuman(p) {
    if (!this.bots) {
      this.remove(p)
      this.balance()
      return
    }
    // A bot carries on in the leaver's place, alive, bitten or undead.
    Object.assign(p, { bot: true, name: NAMES[p.spawn], brain: brain(), pending: null })
    this.balance()
  }

  drop(p) {
    Object.assign(this.treasure, { carrier: null, x: p.x, y: p.y + 0.25, z: p.z, home: false })
  }

  // A master speaks. Lines are shown over their heads on every client.
  say(id) {
    this.line = { id, at: this.elapsed }
  }

  once(id) {
    if (this.said.has(id)) return
    this.said.add(id)
    this.say(id)
  }

  enter(rite) {
    this.rite = rite
    this.riteAt = this.elapsed
  }

  // The bell on the old tree. A raider's shot, a bot's, or time itself rings it.
  ring(by) {
    if (this.stage !== 'bell') return
    this.ringer = by?.id ?? null
    this.stage = 'arrival'
    this.time = TIMES.arrival
    this.enter('arrive')
  }

  bellHit(p, yaw, pitch, range) {
    const bell = this.map.zombie.bell
    const y = p.y + eyeHeight(p)
    const dx = -Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = -Math.cos(yaw) * Math.cos(pitch)
    const ox = bell.x - p.x, oy = bell.y - y, oz = bell.z - p.z
    const along = ox * dx + oy * dy + oz * dz
    if (along <= 0 || along > range) return null
    const miss = Math.hypot(ox - dx * along, oy - dy * along, oz - dz * along)
    if (miss > bell.r) return null
    const into = along - Math.sqrt(bell.r * bell.r - miss * miss)
    return { x: p.x + dx * into, y: y + dy * into, z: p.z + dz * into }
  }

  // Firearms, with the bell in the line of fire.
  fire(p, input) {
    const gun = WEAPONS[p.weapon]
    p.ammo--
    p.cooldown = gun.interval
    const moving = input.forward || input.right
    const spread = (input.aim ? 0.0009 : p.weapon === 'sniper' ? 0.024 : 0.003) *
      (p.y > 0 ? 6 : p.crouch ? 0.6 : moving ? 2 : 1)
    const yaw = p.yaw + (Math.random() * 2 - 1) * spread
    const pitch = p.pitch + (Math.random() * 2 - 1) * spread
    const hit = trace(this.map, this.players, p, yaw, pitch)
    const eye = p.y + eyeHeight(p)
    const bell = this.bellHit(p, yaw, pitch, Math.hypot(hit.x - p.x, hit.y - eye, hit.z - p.z))
    if (bell) {
      this.ring(p)
      this.shots.push({ type: 'shot', id: p.id, weapon: p.weapon, x: rounded(bell.x), y: rounded(bell.y), z: rounded(bell.z), hit: null, kill: false, head: false })
      return
    }
    const head = hit.part === 'head'
    const multiplier = head ? 3 : hit.part === 'leg' ? 0.74 : 1
    this.impact(p.id, p.weapon, hit, Math.round(gun.damage * multiplier), head)
  }

  // The masters' entrance is over: the gates open and they charge inside.
  descend() {
    this.stage = 'explore'
    this.time = TIMES.seal
    this.enter('charge')
    for (const p of this.masters) {
      const pose = arrival(p.master, TIMES.arrival)
      Object.assign(p, { x: pose.x, y: 0, z: pose.z, yaw: pose.yaw, vy: 0, brain: brain() })
      p.input = { yaw: pose.yaw, pitch: 0 }
    }
  }

  post(p) {
    return this.map.zombie.masters.find(m => m.kind === p.master).post
  }

  // Put masters who are not at their posts there at once.
  station() {
    for (const p of this.masters) {
      if (p.role !== 'master' || distance(p, this.post(p)) < 1.5) continue
      const post = this.post(p)
      Object.assign(p, { x: post.x, z: post.z, y: groundAt(this.map, post.x, post.z, -5), vy: 0 })
    }
  }

  chant() {
    if (this.rite === 'chant' || this.seal !== 'none') return
    this.station()
    this.enter('chant')
    this.seal = 'chant'
    this.say('seal')
  }

  // The seal closes. Anyone in a doorway is pushed into the chamber.
  close() {
    this.seal = 'up'
    this.sealedAt = this.elapsed
    if (this.rite !== 'mist') this.enter('guard')
    for (const door of this.map.zombie.seal.doors) {
      for (const p of this.players) {
        if (p.y > door.y + door.h || Math.abs(p.x - door.x) >= door.w / 2 + 0.36 || Math.abs(p.z - door.z) >= door.d / 2 + 0.36) continue
        if (door.inward.z) p.z = door.z + door.inward.z * (door.d / 2 + 0.38)
        else p.x = door.x + door.inward.x * (door.w / 2 + 0.38)
      }
    }
    if (this.stage === 'explore') this.time = TIMES.wake
  }

  // The rite: the masters' run to the chamber, their watch, the seal, and
  // their lines. Called every tick while the round is live.
  script() {
    const t = this.elapsed - this.riteAt
    for (const [at, id] of SCRIPT[this.rite] ?? []) if (t >= at) this.once(id)
    if (this.rite === 'charge') {
      const ready = this.masters.every(p => distance(p, this.post(p)) < 0.9)
      if (ready || t > RITE.charge) {
        this.station()
        this.enter('watch')
      }
    } else if (this.rite === 'watch' && t >= RITE.watch) {
      // Seal once every living raider is inside, or nag those still out.
      const out = this.crew.filter(p => p.role === 'human' && !inChamber(this.map, p))
      if (!out.length) this.chant()
      else if (this.elapsed - this.nagged > 12) {
        this.nagged = this.elapsed
        this.say('wait')
      }
    } else if (this.rite === 'chant' && t >= RITE.chant) this.close()
    // The explore timer is the deadline for the seal.
    if (this.stage === 'explore' && this.seal === 'none' && this.time <= RITE.chant) this.chant()
    // Someone reaches for the pearl in front of the masters.
    if (this.seal === 'up' && this.stage === 'explore' && this.crew.some(p => p.action === 'take' && p.progress > 0)) this.once('stop')
  }

  // Held interaction. The pearl lies on the altar, or wherever a carrier turned.
  // While the masters are still at work nobody can reach it.
  action(p) {
    const t = this.treasure, spec = this.map.zombie
    if (p.role !== 'human' || t.carrier || p.y > t.y + 0.5 || this.seal !== 'up' && this.stage === 'explore') return null
    if (CALM.has(this.stage) && this.stage !== 'explore') return null
    const reach = t.home ? spec.treasure.r : 1.4
    if (distance(p, t) > reach || Math.abs(p.y - (t.home ? t.y - 1.1 : t.y - 0.25)) > 1) return null
    if (!clearPath(this.map, p, t, 0, p.y + 1.4, t.y + 0.1)) return null
    return { key: 'take', duration: t.home ? 1.6 : 0.8 }
  }

  interact(p, input) {
    const t = this.treasure
    if (t.carrier === p.id) Object.assign(t, { x: p.x, y: p.y + 1.15, z: p.z })
    const pad = this.map.zombie.heli
    if (this.stage === 'board' && distance(p, pad) <= pad.r && Math.abs(p.y) < 0.6) return this.board(p)
    const action = input.use && this.action(p)
    if (!action || action.key !== p.action) p.progress = 0
    if (!action) {
      p.action = null
      return
    }
    p.action = action.key
    p.progress += STEP / action.duration
    p.reload = 0
    if (p.progress < 1 - 1e-7) return
    p.progress = 0
    p.action = null
    Object.assign(t, { carrier: p.id, home: false })
    if (this.stage === 'explore') this.awaken(p)
  }

  awaken(by) {
    // The monk seals the chamber the moment the king stirs, if not before.
    if (this.seal !== 'up') {
      this.chant()
      this.close()
    }
    this.station()
    this.woke = this.elapsed
    this.stage = 'rising'
    this.time = TIMES.rising
    this.enter('mist')
    this.awakener = by?.id ?? null
    const king = this.players.find(p => p.king)
    if (king) Object.assign(king, { hp: KING_HP, brain: brain(), cooldown: 1 })
    const spots = [...this.map.zombie.ghouls]
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]]
    }
    this.rising = spots.map((spot, i) => ({ spot, at: TIMES.rising + 1 + i * 2.2 + Math.random() }))
  }

  // The king's breath has done its work: the masters are undead now.
  unleash() {
    this.stage = 'fight'
    this.time = TIMES.fight
    this.enter('turned')
    for (const p of this.masters) {
      Object.assign(p, {
        role: 'zombie', team: 'blue', hp: MASTER_HP[p.master], cooldown: DAZE, brain: brain(), down: 0, slow: DAZE, feed: 0,
      })
    }
  }

  // The seal shatters when the undead monk falls, or fades in time. The
  // burst of its light throws every undead body in the chamber to the floor,
  // which gives the living a head start.
  shatter() {
    if (this.seal !== 'up') return
    this.seal = 'broken'
    this.shattered = this.elapsed
    for (const q of this.players) {
      if ((q.role !== 'zombie' && q.role !== 'king') || !inChamber(this.map, q)) continue
      q.down = Math.max(q.down, SHATTER_DOWN)
      q.hp = 0
      q.feed = q.lunge = 0
    }
    if (this.stage === 'fight') {
      this.stage = 'escape'
      this.time = TIMES.escape
      this.heli = 'inbound'
    }
  }

  board(p) {
    Object.assign(p, { role: 'escaped', progress: 0, reload: 0, action: null, crouch: false })
    const pad = this.map.zombie.heli
    Object.assign(p, { x: pad.x, z: pad.z, y: 0 })
    p.escapes++
    this.escaped++
  }

  infect(victim, by) {
    Object.assign(victim, { role: 'bitten', turn: TURN, progress: 0, reload: 0, action: null, biter: by.id })
    victim.deaths++
    by.kills++
    by.bites++
    if (this.treasure.carrier === victim.id) this.drop(victim)
  }

  zombify(p) {
    Object.assign(p, {
      role: 'zombie', team: 'blue', hp: ZOMBIE_HP, weapon: 'claw', ammo: 0, reserve: 0, slot: 3, lastSlot: 3,
      stowed: {}, frags: 0, flashes: 0, cooldown: 0.9, reload: 0, progress: 0, turn: 0, down: 0, flash: 0,
      queued: false, drawing: false, brain: brain(),
    })
    this.infected++
  }

  impact(id, weapon, { x, y, z, victim }, damage, head = false) {
    let kill = false
    const attacker = this.players.find(p => p.id === id)
    if (victim?.king) {
      // Bullets only slow the king. A headshot staggers him and a frag
      // knocks him down for a moment. He cannot be killed.
      if (this.stage !== 'rising' && !victim.down && victim.hp > 0) {
        if (weapon === 'frag' && damage >= 35) {
          kill = true
          victim.hp = 0
          victim.down = 3.2
        } else if (head && victim.stun <= 0) {
          victim.feed = Math.max(victim.feed, 0.4)
          victim.stun = 2.4
        } else victim.slow = Math.max(victim.slow, 0.25)
      }
    } else if (victim?.role === 'zombie' && victim.hp > 0 && !victim.down) {
      // Only the dead take damage here. Raiders can only be bitten.
      victim.hp = Math.max(0, victim.hp - damage)
      victim.slow = Math.max(victim.slow, 0.4)
      if (!victim.hp) {
        kill = true
        victim.down = victim.ghoul ? 5.5 : 4.5
        if (victim.master === 'monk') this.shatter()
      }
    }
    if (kill) {
      victim.deaths++
      if (attacker && attacker !== victim) {
        attacker.kills++
        attacker.downs++
      }
    }
    this.shots.push({
      type: 'shot', id, weapon, x: rounded(x), y: rounded(y), z: rounded(z),
      hit: victim?.id ?? null, kill, head,
    })
  }

  // While the seal stands, nobody bites across it.
  biteTarget(p, range) {
    const y = p.y + eyeHeight(p)
    const dx = -Math.sin(p.yaw), dz = -Math.cos(p.yaw)
    const sealed = this.seal === 'up', side = sealed && inChamber(this.map, p)
    let best = null, nearest = range
    for (const q of this.players) {
      if (q.role !== 'human') continue
      const x = q.x - p.x, z = q.z - p.z, d = Math.hypot(x, z)
      if (d > nearest || Math.abs(q.y - p.y) > 1.6) continue
      if (d > 0.45 && (x * dx + z * dz) / d < 0.55) continue
      if (sealed && inChamber(this.map, q) !== side) continue
      if (!clearPath(this.map, p, q, 0, y - 0.3, q.y + 1.2)) continue
      nearest = d
      best = q
    }
    return best
  }

  bite(p, input) {
    p.cooldown = Math.max(0, p.cooldown - STEP)
    if (!input.fire || p.cooldown > 1e-7 || CALM.has(this.stage)) return
    const range = p.king ? 2.25 : WEAPONS.claw.range
    p.cooldown = p.king ? 0.85 : WEAPONS.claw.interval
    const victim = this.biteTarget(p, range)
    const y = p.y + eyeHeight(p)
    const point = victim ? { x: victim.x, y: victim.y + 1.25, z: victim.z } :
      { x: p.x - Math.sin(p.yaw) * range, y: y + Math.sin(p.pitch) * range, z: p.z - Math.cos(p.yaw) * range }
    this.shots.push({
      type: 'shot', id: p.id, weapon: 'claw', x: rounded(point.x), y: rounded(point.y), z: rounded(point.z),
      hit: victim?.id ?? null, kill: !!victim, head: false,
    })
    if (victim) {
      this.infect(victim, p)
      // Feeding holds the biter in place briefly, so a bite rarely chains.
      p.feed = p.king ? 0.75 : 0.6
    }
  }

  // The king stands up in his coffin, then leaps down in front of the dais
  // and turns his breath on the masters.
  wake(p) {
    const k = this.map.zombie.king
    const since = TIMES.rising - this.time
    p.yaw = p.input.yaw = Math.PI
    if (since < 2.5) return
    const t = Math.min(1, (since - 2.5) / 0.75)
    const ground = groundAt(this.map, k.leap.x, k.leap.z, k.y)
    p.x = k.x + (k.leap.x - k.x) * t
    p.z = k.z + (k.leap.z - k.z) * t
    p.y = k.y + (ground - k.y) * t + Math.sin(Math.PI * t) * 1.3
  }

  // The king turns to follow the struggle without leaving the dais.
  watch(p) {
    const prey = this.players.filter(q => q.role === 'human' && inChamber(this.map, q))
      .reduce((best, q) => !best || distance(p, q) < distance(p, best) ? q : best, null)
    if (prey) p.yaw = p.input.yaw = Math.atan2(p.x - prey.x, p.z - prey.z)
    p.speed = 0
  }

  // Masters before they turn: scripted entrance, the run, then their posts.
  minister(p) {
    const since = this.elapsed - this.riteAt
    if (this.rite === 'away') return
    if (this.rite === 'arrive') {
      const pose = arrival(p.master, TIMES.arrival - this.time)
      Object.assign(p, { x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw })
      p.input = { yaw: pose.yaw, pitch: 0 }
      return
    }
    if (this.rite === 'charge') {
      p.speed = 1.25
      movePlayer(p, master(this, p, STEP), this.walls, STEP)
      return
    }
    // At their posts they face the coffin, look about, and turn to whoever
    // touches the pearl. The monk faces the door while he seals it.
    const coffin = this.map.zombie.king
    let target = coffin
    const thief = this.crew.find(q => q.action === 'take' && q.progress > 0)
    if (thief) target = thief
    if (this.rite === 'mist') {
      const king = this.players.find(q => q.king)
      if (king && TIMES.rising - this.time > 2.6) target = king
    }
    let yaw = Math.atan2(p.x - target.x, p.z - target.z)
    if (this.rite === 'watch' && !thief) yaw += Math.sin(since * 0.9 + p.x) * 0.75
    if (this.rite === 'chant' && p.master === 'monk') yaw = Math.PI
    p.yaw = p.input.yaw = yaw
    p.pitch = 0
  }

  speedOf(p) {
    if (p.role === 'bitten') return 0.55
    // The cursed pearl weighs its carrier down.
    if (p.role === 'human') return this.treasure.carrier === p.id ? 0.88 : 1
    if (p.feed > 0) return 0
    if (p.ghoul) return p.slow > 0 ? 0.5 : 0.8
    if (p.master === 'taoist') return p.slow > 0 ? 0.62 : 1.02
    if (p.role === 'zombie') return p.slow > 0 ? 0.58 : 0.95
    if (p.role === 'king') return p.lunge > 0 ? 1.55 : p.slow > 0 ? 0.78 : 0.9
    return 1
  }

  step(p) {
    if (p.role === 'escaped') return
    if (p.king && !this.awake) return
    if (p.king && this.stage === 'rising') return this.wake(p)
    if (p.king && this.stage === 'fight' && this.elapsed - this.riteAt < KING_WAIT) return this.watch(p)
    if (p.role === 'master') return this.minister(p)
    if (p.down > 0) {
      p.down -= STEP
      if (p.down <= 1e-7) {
        p.down = 0
        p.hp = p.king ? KING_HP : p.ghoul ? GHOUL_HP : p.master ? MASTER_HP[p.master] : ZOMBIE_HP
        p.cooldown = 0.6
      }
      return
    }
    if (!p.hp) return
    p.flash = Math.max(0, p.flash - STEP / 3)
    p.slow = Math.max(0, p.slow - STEP)
    p.lunge = Math.max(0, p.lunge - STEP)
    p.feed = Math.max(0, p.feed - STEP)
    p.stun = Math.max(0, p.stun - STEP)
    const pending = p.pending
    p.pending = null
    p.stale += STEP
    if (!p.bot && p.stale > 0.5) p.input = { yaw: p.yaw, pitch: p.pitch }
    const input = p.bot ? (p.role === 'zombie' || p.role === 'king' ? undead(this, p, STEP) : survivor(this, p, STEP)) : pending ?? p.input
    p.speed = this.speedOf(p)
    movePlayer(p, input, this.walls, STEP)
    if (p.role === 'bitten') {
      p.turn -= STEP
      if (p.turn <= 1e-7) this.zombify(p)
    } else if (p.role === 'human') {
      this.interact(p, input)
      if (p.role === 'human') this.weapon(p, input)
    } else this.bite(p, input)
  }

  // One shared field per kind of hunter, refreshed a few times a second.
  track() {
    if ((this.hunted -= STEP) > 0) return
    this.hunted = 0.3
    const prey = this.players.filter(p => p.role === 'human')
    const grid = navGrid(this.map)
    this.hunt = prey.length ? field(grid, prey) : null
    const carrier = prey.find(p => p.id === this.treasure.carrier)
    this.chase = carrier ? field(grid, [carrier]) : null
  }

  finish(team, reason) {
    this.winner = team
    this.reason = reason
    this.phase = 'end'
    this.time = TIMES.end
    if (this.heli === 'landed' || this.heli === 'inbound') this.heli = 'leaving'
    this.grenades = []
    this.score = { red: this.escaped, blue: this.infected }
    for (const p of this.players) p.reload = p.progress = p.flash = 0
  }

  conclude(timeout) {
    const n = this.escaped
    if (n) this.finish('red', n + ' 人搭上直升機逃出生天')
    else this.finish('blue', timeout ? '直升機已起飛，無人生還' : '全員屍變，無人生還')
  }

  // A stage's time has run out.
  advance() {
    if (this.stage === 'bell') return this.ring(null)
    if (this.stage === 'arrival') return this.descend()
    if (this.stage === 'explore') return this.seal === 'up' && this.awaken(null)
    if (this.stage === 'rising') return this.unleash()
    if (this.stage === 'fight') return this.shatter()
    if (this.stage === 'escape') {
      this.stage = 'board'
      this.time = TIMES.board
      this.heli = 'landed'
      return
    }
    this.conclude(true)
  }

  tick() {
    this.shots.length = 0
    if (this.phase === 'waiting') return
    this.time = Math.max(0, this.time - STEP)
    if (this.phase === 'end') {
      if (this.time < 1e-7) this.reset()
      return
    }
    if (this.phase === 'warmup') {
      for (const p of this.players) {
        if (p.king || p.master || p.bot) continue
        p.pending = null
        p.yaw = p.input.yaw
        p.pitch = p.input.pitch
      }
      if (this.time < 1e-7) {
        this.phase = 'live'
        this.stage = 'bell'
        this.time = TIMES.bell
      }
      return
    }
    this.elapsed += STEP
    if (this.time < 1e-7) this.advance()
    if (this.phase !== 'live') return
    this.script()
    if (this.awake) {
      const since = this.elapsed - this.woke
      while (this.rising.length && since >= this.rising[0].at) this.raise(this.rising.shift().spot)
      this.track()
    }
    for (const p of this.players) this.step(p)
    this.updateGrenades()
    if (this.awake && !this.players.some(p => p.role === 'human' || p.role === 'bitten')) {
      this.conclude(false)
    }
  }

  state() {
    const line = this.line && this.elapsed - this.line.at < 6 ? { id: this.line.id, t: rounded(this.elapsed - this.line.at) } : null
    return {
      type: 'state', phase: this.phase === 'waiting' ? 'warmup' : this.phase, time: rounded(this.time),
      round: this.round, score: { red: this.escaped, blue: this.infected },
      players: this.players.map(p => ({
        ...snapshot(p), role: p.role, kind: kindOf(p),
        speed: rounded(p.speed), turn: rounded(p.turn), down: rounded(p.down),
        bites: p.bites, downs: p.downs, escapes: p.escapes,
      })),
      bomb: null, sample: null, grenades: this.grenades.map(grenadeState),
      winner: this.winner, reason: this.reason,
      zombie: {
        stage: this.stage, heli: this.heli, elapsed: rounded(this.elapsed), awakener: this.awakener ?? null,
        ringer: this.ringer, rite: this.rite, riteTime: rounded(this.elapsed - this.riteAt), seal: this.seal, line,
        treasure: { x: rounded(this.treasure.x), y: rounded(this.treasure.y), z: rounded(this.treasure.z), carrier: this.treasure.carrier, home: this.treasure.home },
      },
    }
  }
}

export const zombieRoles = ROLES
