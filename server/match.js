import { maps } from '../maps.js'
import { movePlayer, WEAPONS, SLOTS, slotFor, throwable, eyeHeight } from '../shared.js'
import { distance, trace, clearPath, meleeTrace } from './geometry.js'
import { launch, advance, fragDamage, flashStrength } from './grenades.js'
import { think } from './bots.js'

export const MAX_PLAYERS = 18
export const STEP = 1 / 60
const TEAMS = ['red', 'blue']
const CALLSIGNS = ['Echo', 'Hawk', 'Frost', 'Viper', 'Atlas', 'Lynx', 'Raven', 'Ghost', 'Wolf']
const limit = (n, max = 1) => Number.isFinite(n) ? Math.max(-max, Math.min(max, n)) : 0
export const rounded = n => Math.round(n * 1000) / 1000

export function safeName(name) {
  if (typeof name !== 'string') return '遊騎兵'
  const clean = name.replace(/[<>&"'\p{Cc}\p{Cf}]/gu, '').trim()
  return Array.from(clean).slice(0, 14).join('') || '遊騎兵'
}

export function loadout(key) {
  const { mag, reserve } = WEAPONS[key]
  return { weapon: key, ammo: mag, reserve }
}

function equip(p, slot) {
  const { weapon, ammo, reserve } = p
  if (!throwable(weapon)) p.lastSlot = p.slot
  p.stowed[weapon] = { weapon, ammo, reserve }
  Object.assign(p, p.stowed[SLOTS[slot]] ?? loadout(SLOTS[slot]))
  p.slot = slot
  p.cooldown = Math.max(p.cooldown, 0.25)
  p.reload = 0
  p.queued = false
  p.drawing = true
}

export function grenadeState(g) {
  return {
    id: g.id, owner: g.owner, weapon: g.weapon, time: rounded(g.time),
    x: rounded(g.x), y: rounded(g.y), z: rounded(g.z),
  }
}

export function snapshot(p) {
  return {
    id: p.id, team: p.team, name: p.name, bot: p.bot,
    x: rounded(p.x), y: rounded(p.y), z: rounded(p.z), vy: rounded(p.vy),
    yaw: rounded(p.yaw), pitch: rounded(p.pitch), crouch: p.crouch, seq: p.seq,
    hp: p.hp, kills: p.kills, deaths: p.deaths, weapon: p.weapon,
    ammo: p.ammo, reserve: p.reserve, slot: p.slot,
    frags: p.frags, flashes: p.flashes, flash: rounded(p.flash),
    reload: rounded(p.reload), progress: rounded(p.progress),
  }
}

export class Match {
  constructor(map, bots = true) {
    this.map = maps[map]
    this.bots = bots
    this.capacity = MAX_PLAYERS
    this.players = []
    this.nextId = 1
    this.nextGrenade = 1
    this.score = { red: 0, blue: 0 }
    this.round = 0
    this.shots = []
    this.reset('waiting')
  }

  reset(phase = 'warmup') {
    this.phase = phase
    this.time = phase === 'waiting' ? 0 : 3
    this.winner = null
    this.reason = ''
    this.bomb = null
    this.grenades = []
    this.sample = this.map.sample ? { x: this.map.sample.x, z: this.map.sample.z, carrier: null } : null
    if (phase === 'warmup') this.round++
    for (const p of this.players) this.spawn(p)
  }

  spawn(p) {
    const pos = this.map.spawns[p.team][p.spawn]
    Object.assign(p, pos, loadout(p.primary), {
      y: 0, vy: 0, pitch: 0, crouch: false, hp: 100, progress: 0, action: null,
      slot: slotFor(p.primary), lastSlot: slotFor(p.primary), stowed: {}, cooldown: 0, reload: 0,
      frags: 1, flashes: 1, flash: 0, queued: false, released: true, drawing: false,
      brain: { plan: 0, scan: 0, react: 0 }, pending: null, stale: 0, input: { yaw: pos.yaw, pitch: 0 },
    })
  }

  addPlayer(team, bot, name, primary) {
    const spawn = this.map.spawns[team].findIndex((_, i) =>
      !this.players.some(p => p.team === team && p.spawn === i))
    const p = {
      team, spawn, bot, id: String(this.nextId++), kills: 0, deaths: 0, seq: 0,
      name: bot ? CALLSIGNS[team === 'red' ? spawn : 8 - spawn] : safeName(name),
      primary: bot && spawn % 2 ? 'smg' : primary,
    }
    this.spawn(p)
    this.players.push(p)
    return p
  }

  squad(team, humansOnly = false) {
    return this.players.filter(p => p.team === team && (!humansOnly || !p.bot))
  }

  balance() {
    if (this.bots) {
      const count = Math.max(3, ...TEAMS.map(team => this.squad(team, true).length))
      for (const team of TEAMS) {
        const squad = this.squad(team)
        if (squad.length > count) this.remove(squad.find(p => p.bot))
        for (let i = squad.length; i < count; i++) this.addPlayer(team, true, null, 'rifle')
      }
    }
    const ready = TEAMS.every(team => this.squad(team).length)
    if (ready && this.phase === 'waiting') this.reset()
    if (!ready && this.phase !== 'waiting') {
      if (this.phase === 'warmup' || this.phase === 'live') this.round--
      if (this.phase === 'match') this.resetScore()
      this.reset('waiting')
    }
  }

  // `side` is the host's pick for the first player. A side `chosen` in a
  // private room's lobby is kept for anyone, as long as that team has room.
  addHuman(name, weapon, side, chosen = false) {
    const reds = this.squad('red', true).length, blues = this.squad('blue', true).length
    if (reds + blues >= MAX_PLAYERS) return null
    let team = (!reds && !blues && side === 'blue') || reds > blues ? 'blue' : 'red'
    if (chosen && TEAMS.includes(side) && (side === 'red' ? reds : blues) < MAX_PLAYERS / 2) team = side
    const bot = this.squad(team).find(p => p.bot)
    if (bot) this.remove(bot)
    const primary = ['rifle', 'smg', 'sniper'].includes(weapon) ? weapon : 'rifle'
    const p = this.addPlayer(team, false, name, primary)
    this.balance()
    return p
  }

  remove(p) {
    if (this.sample?.carrier === p.id) this.sample.carrier = null
    this.players.splice(this.players.indexOf(p), 1)
  }

  removeHuman(p) {
    this.remove(p)
    this.balance()
    const substitute = this.players.find(b => b.bot && b.team === p.team && b.spawn === p.spawn)
    if (substitute && this.phase === 'live') {
      // Disconnecting must not give a team an extra life during a round.
      const { x, y, z, vy, hp, yaw, pitch } = p
      Object.assign(substitute, { x, y, z, vy, hp, yaw, pitch })
    }
  }

  input(p, msg) {
    const seq = Number.isSafeInteger(msg.seq) ? msg.seq : p.seq
    if (seq < p.seq) return
    p.seq = seq
    p.stale = 0
    p.input = {
      yaw: limit(msg.yaw, 1e5), pitch: limit(msg.pitch, 1.56),
      forward: limit(msg.forward), right: limit(msg.right),
      fire: !!msg.fire, jump: !!msg.jump, reload: !!msg.reload,
      aim: !!msg.aim, sprint: !!msg.sprint, crouch: !!msg.crouch,
      use: !!msg.use, slot: Number.isInteger(msg.slot) && SLOTS[msg.slot] ? msg.slot : p.slot,
    }
    // Preserve clicks shorter than one tick, then use the actual held state.
    const prev = p.pending
    p.pending = prev ? {
      ...p.input, fire: p.input.fire || prev.fire, jump: p.input.jump || prev.jump,
      reload: p.input.reload || prev.reload,
    } : p.input
  }

  fire(p, input) {
    const gun = WEAPONS[p.weapon]
    p.ammo--
    p.cooldown = gun.interval
    const moving = input.forward || input.right
    const spread = (input.aim ? 0.0009 : p.weapon === 'sniper' ? 0.024 : 0.003) *
      (p.y > 0 ? 6 : p.crouch ? 0.6 : moving ? 2 : 1)
    const yaw = p.yaw + (Math.random() * 2 - 1) * spread
    const pitch = p.pitch + (Math.random() * 2 - 1) * spread
    const { x, y, z, victim, part } = trace(this.map, this.players, p, yaw, pitch)
    const head = part === 'head'
    const multiplier = head ? 3 : part === 'leg' ? 0.74 : 1
    this.impact(p.id, p.weapon, { x, y, z, victim }, Math.round(gun.damage * multiplier), head)
  }

  impact(id, weapon, { x, y, z, victim }, damage, head = false) {
    if (victim) {
      victim.hp = Math.max(0, victim.hp - damage)
      if (!victim.hp) {
        victim.deaths++
        victim.progress = victim.reload = victim.flash = 0
        const attacker = this.players.find(p => p.id === id)
        if (attacker && attacker !== victim) attacker.kills++
        if (this.sample?.carrier === victim.id) this.sample.carrier = null
      }
    }
    this.shots.push({
      type: 'shot', id, weapon, x: rounded(x), y: rounded(y), z: rounded(z),
      hit: victim?.id ?? null, kill: victim?.hp === 0, head,
    })
  }

  throwGrenade(p) {
    const g = launch(p, 'g' + this.nextGrenade++)
    this.grenades.push(g)
    this.shots.push({ type: 'throw', id: p.id, weapon: p.weapon, x: g.x, y: g.y, z: g.z })
    if (p.weapon === 'frag') p.frags--
    else p.flashes--
    p.ammo = 0
    p.released = false
    p.cooldown = WEAPONS[p.weapon].interval
    equip(p, p.lastSlot)
  }

  updateGrenades() {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i]
      if (!advance(g, this.map, STEP)) continue
      this.grenades.splice(i, 1)
      this.shots.push({ type: 'blast', id: g.owner, weapon: g.weapon, x: g.x, y: g.y, z: g.z })
      for (const p of this.players) {
        if (!p.hp) continue
        if (g.weapon === 'flash') {
          p.flash = Math.max(p.flash, flashStrength(this.map, g, p))
        } else if (this.phase === 'live') {
          // The waiting room has no round reset to revive a lone player.
          const damage = fragDamage(this.map, g, p)
          if (damage) this.impact(g.owner, g.weapon, {
            x: p.x, y: p.y + eyeHeight(p) * 0.62, z: p.z, victim: p,
          }, damage)
        }
      }
    }
  }

  weapon(p, input) {
    p.cooldown = Math.max(0, p.cooldown - STEP)
    if (!input.fire) p.released = true
    if (input.slot && input.slot !== p.slot) {
      const requested = SLOTS[input.slot]
      if ((requested === 'frag' && !p.frags) || (requested === 'flash' && !p.flashes)) return
      equip(p, input.slot)
    }
    const gun = WEAPONS[p.weapon]
    if (throwable(p.weapon) || p.weapon === 'knife') {
      // Retain a click made while drawing the item, but never repeat a throw
      // or fire the previous gun until the trigger has been released.
      if (p.progress) p.queued = false
      else if (input.fire && p.released && (p.drawing || p.cooldown < 1e-7)) p.queued = true
      if (p.queued && p.cooldown < 1e-7) {
        p.queued = false
        p.drawing = false
        if (throwable(p.weapon)) this.throwGrenade(p)
        else {
          p.cooldown = gun.interval
          this.impact(p.id, p.weapon, meleeTrace(this.map, this.players, p, gun.range), gun.damage)
        }
      }
      return
    }
    if (!p.progress && (input.reload || p.ammo === 0) && p.reserve > 0 && p.ammo < gun.mag && !p.reload) {
      p.reload = 1e-6
    }
    if (p.reload) {
      p.reload += STEP / gun.reload
      if (p.reload >= 1) {
        const rounds = Math.min(gun.mag - p.ammo, p.reserve)
        p.ammo += rounds
        p.reserve -= rounds
        p.reload = 0
      }
    } else if (input.fire && p.released && !p.progress && p.ammo > 0 && p.cooldown < 1e-7) {
      this.fire(p, input)
    }
  }

  action(p) {
    if (p.y > 0 || this.map.escape) return null
    if (this.sample) {
      if (p.team === 'red' && !this.sample.carrier &&
          distance(p, this.sample) <= this.map.sample.r && clearPath(this.map, p, this.sample)) {
        return { key: 'take', duration: 1 }
      }
    } else if (this.bomb) {
      if (p.team === 'blue' && distance(p, this.bomb) <= 2.5 && clearPath(this.map, p, this.bomb)) {
        return { key: 'defuse', duration: 4 }
      }
    } else if (p.team === 'red') {
      const site = this.map.sites.find(s => distance(p, s) <= s.r)
      if (site) return { key: site.label, duration: 2.5 }
    }
    return null
  }

  interact(p, input) {
    const { escape } = this.map
    if (escape) {
      if (p.team === 'red' && distance(p, escape) <= escape.r && clearPath(this.map, p, escape)) {
        this.finish('red', '攻方已登上潛艇')
      }
      return
    }
    if (this.sample?.carrier === p.id) {
      this.sample.x = p.x
      this.sample.z = p.z
      if (distance(p, this.map.exit) <= this.map.exit.r) return this.finish('red', '樣本已撤離')
    }
    const action = input.use && this.action(p)
    if (!action || action.key !== p.action) p.progress = 0
    if (!action) return
    p.action = action.key
    p.progress += STEP / action.duration
    p.reload = 0
    if (p.progress < 1 - 1e-7) return
    p.progress = 0
    if (p.action === 'defuse') this.finish('blue', '炸彈已拆除')
    else if (p.action === 'take') this.sample = { x: p.x, z: p.z, carrier: p.id }
    else {
      this.bomb = { x: p.x, z: p.z, label: p.action }
      this.time = 30
    }
  }

  finish(team, reason) {
    this.winner = team
    this.reason = reason
    this.score[team]++
    const complete = this.score[team] >= 5
    this.phase = complete ? 'match' : 'end'
    this.time = complete ? 8 : 4
    this.grenades = []
    for (const p of this.players) p.reload = p.progress = p.flash = 0
  }

  resetScore() {
    this.score = { red: 0, blue: 0 }
    this.round = 0
    for (const p of this.players) p.kills = p.deaths = 0
  }

  tick() {
    this.shots.length = 0
    if (this.phase !== 'waiting') this.time = Math.max(0, this.time - STEP)
    if (this.phase === 'end' || this.phase === 'match') {
      if (this.time < 1e-7) {
        if (this.phase === 'match') this.resetScore()
        this.reset()
      }
      return
    }
    if (this.phase === 'warmup' && this.time < 1e-7) {
      this.phase = 'live'
      this.time = 120
    }
    for (const p of this.players) {
      if (!p.hp) continue
      p.flash = Math.max(0, p.flash - STEP / 3)
      const pending = p.pending
      p.pending = null
      p.stale += STEP
      if (!p.bot && p.stale > 0.5) p.input = { yaw: p.yaw, pitch: p.pitch }
      if (this.phase === 'warmup') {
        p.yaw = p.input.yaw
        p.pitch = p.input.pitch
        continue
      }
      const input = p.bot ? think(this, p, STEP) : pending ?? p.input
      movePlayer(p, input, this.map, STEP)
      if (this.phase === 'live') this.interact(p, input)
      if (this.phase === 'end' || this.phase === 'match') return
      this.weapon(p, input)
    }
    this.updateGrenades()
    if (this.phase !== 'live') return
    const alive = team => this.players.some(p => p.team === team && p.hp)
    if (!alive('blue')) this.finish('red', '守方全滅')
    else if (!this.bomb && !alive('red')) this.finish('blue', '攻方全滅')
    else if (this.time < 1e-7) {
      if (this.bomb) this.finish('red', '炸彈已引爆')
      else this.finish('blue', '守方成功拖至時間結束')
    }
  }

  state() {
    return {
      type: 'state', phase: this.phase, time: rounded(this.time), round: this.round,
      score: { ...this.score }, players: this.players.map(snapshot),
      bomb: this.bomb, sample: this.sample, grenades: this.grenades.map(grenadeState),
      winner: this.winner, reason: this.reason,
    }
  }
}
