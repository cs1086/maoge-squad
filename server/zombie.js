import { Match, STEP, loadout, safeName, snapshot, grenadeState, rounded } from './match.js'
import { movePlayer, WEAPONS, slotFor, eyeHeight, groundAt } from '../shared.js'
import { clearPath, distance } from './geometry.js'
import { navGrid, field } from './grid.js'
import { survivor, undead } from './horde.js'
import { TIMES } from '../crypt.js'

// 喪屍模式. Up to twelve raiders enter the tomb. Taking the luminous pearl wakes
// the zombie king, and a bite turns a raider into a zombie two seconds later.
// Only raiders who board the helicopter win. Bots fill every empty place.
export const ZOMBIE_PLAYERS = 12
export const TURN = 2
export const ZOMBIE_HP = 300
export const KING_HP = 2400
export const GHOUL_HP = 200
// The client animates the same stages, so the timings live with the map.
export { TIMES }
const NAMES = ['阿龍', '大熊', '老K', '眼鏡仔', '阿財', '鐵頭', '小六', '阿彪', '老許', '阿萍', '黑狗', '小馬']
const ROLES = ['human', 'bitten', 'zombie', 'king', 'escaped']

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
    return this.players.filter(p => !p.king && !p.ghoul)
  }

  reset(phase = 'warmup') {
    if (!this.players.some(p => p.king)) {
      this.players.push({
        id: String(this.nextId++), team: 'blue', king: true, bot: true, name: '殭屍王', spawn: -1,
        kills: 0, deaths: 0, seq: 0, bites: 0, downs: 0, escapes: 0, primary: 'claw',
      })
    }
    this.players = this.players.filter(p => !p.ghoul)
    this.rising = []
    this.phase = phase
    this.time = phase === 'waiting' ? 0 : TIMES.warmup
    this.stage = 'explore'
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
    if (this.phase === 'live' && this.stage !== 'explore') {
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

  // Held interaction. The pearl lies on the altar, or wherever a carrier turned.
  action(p) {
    const t = this.treasure, spec = this.map.zombie
    if (p.role !== 'human' || t.carrier || p.y > t.y + 0.5) return null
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
    if (!action) return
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
    this.woke = this.elapsed
    this.stage = 'rising'
    this.time = TIMES.rising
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

  biteTarget(p, range) {
    const y = p.y + eyeHeight(p)
    const dx = -Math.sin(p.yaw), dz = -Math.cos(p.yaw)
    let best = null, nearest = range
    for (const q of this.players) {
      if (q.role !== 'human') continue
      const x = q.x - p.x, z = q.z - p.z, d = Math.hypot(x, z)
      if (d > nearest || Math.abs(q.y - p.y) > 1.6) continue
      if (d > 0.45 && (x * dx + z * dz) / d < 0.55) continue
      if (!clearPath(this.map, p, q, 0, y - 0.3, q.y + 1.2)) continue
      nearest = d
      best = q
    }
    return best
  }

  bite(p, input) {
    p.cooldown = Math.max(0, p.cooldown - STEP)
    if (!input.fire || p.cooldown > 1e-7 || this.stage === 'explore' || this.stage === 'rising') return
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

  // The king stands up in his coffin, then leaps down in front of the dais.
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

  speedOf(p) {
    if (p.role === 'bitten') return 0.55
    // The cursed pearl weighs its carrier down.
    if (p.role === 'human') return this.treasure.carrier === p.id ? 0.88 : 1
    if (p.feed > 0) return 0
    if (p.ghoul) return p.slow > 0 ? 0.5 : 0.8
    if (p.role === 'zombie') return p.slow > 0 ? 0.58 : 0.95
    if (p.role === 'king') return p.lunge > 0 ? 1.55 : p.slow > 0 ? 0.78 : 0.9
    return 1
  }

  step(p) {
    if (p.role === 'escaped') return
    if (p.king && (this.stage === 'explore' || this.stage === 'rising')) {
      if (this.stage === 'rising') this.wake(p)
      return
    }
    if (p.down > 0) {
      p.down -= STEP
      if (p.down <= 1e-7) {
        p.down = 0
        p.hp = p.king ? KING_HP : p.ghoul ? GHOUL_HP : ZOMBIE_HP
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
    movePlayer(p, input, this.map, STEP)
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
        if (p.king || p.bot) continue
        p.pending = null
        p.yaw = p.input.yaw
        p.pitch = p.input.pitch
      }
      if (this.time < 1e-7) {
        this.phase = 'live'
        this.time = TIMES.explore
      }
      return
    }
    this.elapsed += STEP
    if (this.time < 1e-7) {
      if (this.stage === 'explore') this.awaken(null)
      else if (this.stage === 'rising') {
        this.stage = 'escape'
        this.time = TIMES.escape
        this.heli = 'inbound'
      } else if (this.stage === 'escape') {
        this.stage = 'board'
        this.time = TIMES.board
        this.heli = 'landed'
      } else return this.conclude(true)
    }
    if (this.stage !== 'explore') {
      const since = this.elapsed - this.woke
      while (this.rising.length && since >= this.rising[0].at) this.raise(this.rising.shift().spot)
      this.track()
    }
    for (const p of this.players) this.step(p)
    this.updateGrenades()
    if (this.stage !== 'explore' && !this.players.some(p => p.role === 'human' || p.role === 'bitten')) {
      this.conclude(false)
    }
  }

  state() {
    return {
      type: 'state', phase: this.phase === 'waiting' ? 'warmup' : this.phase, time: rounded(this.time),
      round: this.round, score: { red: this.escaped, blue: this.infected },
      players: this.players.map(p => ({
        ...snapshot(p), role: p.role, kind: p.king ? 'king' : p.ghoul ? 'ghoul' : 'raider',
        speed: rounded(p.speed), turn: rounded(p.turn), down: rounded(p.down),
        bites: p.bites, downs: p.downs, escapes: p.escapes,
      })),
      bomb: null, sample: null, grenades: this.grenades.map(grenadeState),
      winner: this.winner, reason: this.reason,
      zombie: {
        stage: this.stage, heli: this.heli, elapsed: rounded(this.elapsed), awakener: this.awakener ?? null,
        treasure: { x: rounded(this.treasure.x), y: rounded(this.treasure.y), z: rounded(this.treasure.z), carrier: this.treasure.carrier, home: this.treasure.home },
      },
    }
  }
}

export const zombieRoles = ROLES
