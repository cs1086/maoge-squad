// Static hosting has no WebSocket server. Run the same match locally, and
// only contact PeerJS for invitation rooms. The host owns every player's state.
import {Match, STEP, MAX_PLAYERS, safeName} from './server/match.js'
import {ZombieMatch, ZOMBIE_PLAYERS, zombieRoles, STAGES, RITES} from './server/zombie.js'
import {LINES} from './crypt.js'
import {maps} from './maps.js'
import {WEAPONS, throwable} from './shared.js'

const prefix = 'maoge-squad-v1-'
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const signalingError = '配對服務無法連線，請稍後再試或使用單人練習。'
const noRoom = '無法加入房間，請確認房號、網路與房主是否仍在線上。'
const randomCode = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => alphabet[b & 31]).join('')
const validId = id => typeof id === 'string' && /^\d{1,10}$/.test(id)
const validPosition = p => p && [p.x,p.z].every(x => Number.isFinite(x) && Math.abs(x) < 1024)
const validSpatial = p => validPosition(p) && Number.isFinite(p.y) && Math.abs(p.y) < 1024
const validWeapon = w => typeof w === 'string' && Object.hasOwn(WEAPONS,w)
const oneOf = (value, list) => list.includes(value)
const validName = name => typeof name === 'string' && name.length <= 28 && !/[<>&"'\p{Cc}\p{Cf}]/u.test(name)
const SIDES = ['red','blue']
const capacityOf = map => maps[map].zombie ? ZOMBIE_PLAYERS : MAX_PLAYERS
// A private room's lobby roster, as the host sends it to each member.
function validRoom(m, code) {
  return m.code === code && typeof m.map === 'string' && Object.hasOwn(maps,m.map) && typeof m.bots === 'boolean'
    && Number.isInteger(m.capacity) && m.capacity > 0 && m.capacity <= MAX_PLAYERS && validId(m.you) && validId(m.host)
    && Array.isArray(m.members) && m.members.length <= MAX_PLAYERS
    && m.members.every(p => validId(p.id) && validName(p.name) && oneOf(p.side,SIDES))
}
// Zombie rooms add the undead: twelve raiders, the king, his burial corpses,
// and up to six extra cursed NPCs in Basement Floor 2 when bots are off.
function validZombie(m) {
  const z = m.zombie
  if (!z || typeof z !== 'object') return false
  if (!oneOf(z.stage,STAGES) || !oneOf(z.heli,['away','inbound','landed','leaving'])) return false
  if (!oneOf(z.rite,RITES) || !oneOf(z.seal,['none','chant','up','broken'])) return false
  if (typeof z.b2Open !== 'boolean' || !oneOf(z.b2Door,['none','shut','open']) || typeof z.kingExploded !== 'boolean') return false
  if (!oneOf(z.ending,['none','truth','clear']) || !Number.isInteger(z.b2Kills) || z.b2Kills < 0) return false
  if (![z.elapsed,z.riteTime,z.twistTime].every(Number.isFinite)) return false
  if (![z.awakener,z.ringer].every(id => id === null || validId(id))) return false
  if (z.line !== null && !(z.line && Object.hasOwn(LINES,z.line.id) && Number.isFinite(z.line.t))) return false
  const t = z.treasure
  if (!validSpatial(t) || !(t.carrier === null || validId(t.carrier)) || typeof t.home !== 'boolean' || typeof t.real !== 'boolean') return false
  return m.players.every(p => oneOf(p.role,zombieRoles) && oneOf(p.kind,['raider','king','ghoul','monk','taoist','hunter'])
    && [p.speed,p.turn,p.down,p.bites,p.downs,p.escapes].every(Number.isFinite))
}

function unpack(data, limit) {
  if (typeof data !== 'string' || data.length > limit) return null
  try { return JSON.parse(data) } catch { return null }
}

// Remote hosts aren't trusted. Bound entity counts and only accept known
// weapons, teams and numeric simulation data before passing them to the HUD.
function validFrame(m) {
  if (m?.type === 'pong') return Number.isFinite(m.time)
  if (m?.type === 'shot') return validId(m.id) && validWeapon(m.weapon) && validSpatial(m)
    && (m.hit === null || validId(m.hit))
  if (m?.type === 'throw' || m?.type === 'blast') return validId(m.id) && throwable(m.weapon) && validSpatial(m)
  if (m?.type !== 'state' || !Array.isArray(m.players) || m.players.length > MAX_PLAYERS + 8) return false
  if (m.zombie !== undefined && !validZombie(m)) return false
  if (!['waiting','warmup','live','end','match'].includes(m.phase)) return false
  if (m.grenades && (!Array.isArray(m.grenades) || m.grenades.length > MAX_PLAYERS*2 ||
    !m.grenades.every(g => validSpatial(g) && validId(g.owner) && throwable(g.weapon) &&
      typeof g.id === 'string' && /^g\d+$/.test(g.id) && Number.isFinite(g.time)))) return false
  if (![m.time,m.round,m.score?.red,m.score?.blue].every(Number.isFinite)) return false
  if (m.bomb && (!validPosition(m.bomb) || !['A','B'].includes(m.bomb.label))) return false
  if (m.sample && !validPosition(m.sample)) return false
  return m.players.every(p => validSpatial(p) && validId(p.id) && validWeapon(p.weapon)
    && ['red','blue'].includes(p.team) && typeof p.name === 'string' && p.name.length <= 28
    && !/[<>&"'\p{Cc}\p{Cf}]/u.test(p.name)
    && [p.y,p.vy,p.yaw,p.pitch,p.kills,p.deaths,p.hp,p.ammo,p.reserve,p.reload,p.progress,p.seq].every(Number.isFinite))
}

// The host's browser runs the room. Quick play starts its match at once; a
// private room first gathers players in a lobby, where the host picks the map
// and everyone their side, and starts the match for everyone together.
function openRoom(join, code, deliver) {
  const practice = join.mode === 'quick'
  let map = join.map, bots = practice || join.bots !== false, match = null, loop = null, nextMember = 1
  const member = (name, weapon, conn) => ({id:String(nextMember++), name:safeName(name), weapon, side:'red', conn, player:null})
  const host = member(join.name, join.weapon, null)
  if (oneOf(join.side,SIDES)) host.side = join.side
  const members = [host]
  const guests = new Set()
  const sendTo = (m, data) => m.conn ? m.conn.open && m.conn.send(data) : deliver(data)
  function announce() {
    const list = members.map(m => ({id:m.id, name:m.name, side:m.side}))
    for (const m of members) {
      sendTo(m, JSON.stringify({type:'room', code, map, bots, capacity:capacityOf(map), you:m.id, host:host.id, members:list}))
    }
  }
  function welcome(m) {
    sendTo(m, JSON.stringify({type:'welcome', id:m.player.id, code, map, mode:practice ? 'practice' : 'create', bots:match.bots}))
    sendTo(m, JSON.stringify(match.state()))
  }
  function full(conn) {
    conn.send(JSON.stringify({type:'error', message:'房間已滿，最多 '+(match ? match.capacity : capacityOf(map))+' 人'}))
  }
  function begin() {
    const Mode = maps[map].zombie ? ZombieMatch : Match
    match = new Mode(map, bots)
    const teams = !maps[map].zombie
    for (const m of members) {
      m.player = match.addHuman(m.name, m.weapon, m.side, teams)
      if (m.player) welcome(m)
      else if (m.conn) full(m.conn)
    }
    let frame = 0, next = performance.now()
    loop = setInterval(() => {
      const now = performance.now()
      next = Math.max(next,now-100)
      while (next <= now) {
        next += STEP * 1000
        match.tick()
        for (const shot of match.shots) broadcast(shot)
        if (++frame % 3 === 0) broadcast(match.state())
      }
    },STEP*1000)
  }
  // Lobby requests: anyone may switch sides, only the host sets up and starts.
  function lobby(m, msg) {
    if (msg?.type === 'side' && oneOf(msg.side,SIDES) && m.side !== msg.side) {
      if (members.filter(x => x.side === msg.side).length >= MAX_PLAYERS / 2) return
      m.side = msg.side
      announce()
    } else if (m === host && msg?.type === 'setup') {
      if (typeof msg.map === 'string' && Object.hasOwn(maps,msg.map) && members.length <= capacityOf(msg.map)) map = msg.map
      if (typeof msg.bots === 'boolean') bots = msg.bots
      announce()
    } else if (m === host && msg?.type === 'start') begin()
  }
  function receive(player,msg,reply) {
    if (msg?.type === 'input') match.input(player,msg)
    if (msg?.type === 'ping' && Number.isFinite(msg.time)) reply(JSON.stringify({type:'pong',time:msg.time}))
  }
  function accept(conn) {
    if (conn.label !== prefix || conn.serialization !== 'raw') return conn.close()
    let guest = null, count = 0, since = performance.now(), closed = false
    const deadline = setTimeout(disconnect, 12000)
    function disconnect() {
      if (closed) return
      closed = true
      clearTimeout(deadline)
      guests.delete(conn)
      if (guest?.player) match.removeHuman(guest.player)
      else if (guest && !match && members.includes(guest)) {
        members.splice(members.indexOf(guest),1)
        announce()
      }
      conn.close()
    }
    conn.on('error',disconnect)
    conn.on('close',disconnect)
    conn.on('data',data => {
      if (closed) return
      const now = performance.now()
      if (now - since > 1000) { since = now; count = 0 }
      const msg = unpack(data,4096)
      if (++count > 240 || !msg) return disconnect()
      if (guest?.player) return receive(guest.player,msg,raw => conn.send(raw))
      if (guest) return match ? undefined : lobby(guest,msg)
      if (msg.type !== 'join' || msg.mode !== 'join' || msg.code !== code) return disconnect()
      const next = member(msg.name, msg.weapon, conn)
      if (match) {
        next.player = match.addHuman(msg.name,msg.weapon)
        if (!next.player) return full(conn)
        clearTimeout(deadline)
        guest = next
        guests.add(conn)
        return welcome(guest)
      }
      if (members.length >= capacityOf(map)) return full(conn)
      clearTimeout(deadline)
      guest = next
      const reds = members.filter(m => m.side === 'red').length
      guest.side = reds > members.length - reds ? 'blue' : 'red'
      members.push(guest)
      guests.add(conn)
      announce()
    })
  }
  function broadcast(message) {
    const data = JSON.stringify(message)
    deliver(data)
    for (const conn of guests) {
      if (conn.open && conn.dataChannel?.bufferedAmount < 65536) conn.send(data)
    }
  }
  return {
    begin() { practice ? begin() : announce() },
    input(data) {
      const msg = unpack(data,4096)
      if (host.player) receive(host.player,msg,deliver)
      else if (!match) lobby(host,msg)
    },
    // Closing a lobby sends everyone back to the menu with a reason.
    stop() {
      clearInterval(loop)
      if (match) return
      for (const conn of guests) if (conn.open) conn.send(JSON.stringify({type:'error', message:'房主已解散房間'}))
    },
    get gathering() { return !match },
    accept
  }
}

export function pageSocket() {
  let peer, channel, simulation, joining=false, welcomed=false, reconnect
  const socket = {
    readyState:0,
    get bufferedAmount() { return channel?.dataChannel?.bufferedAmount ?? 0 },
    send(data) {
      if (socket.readyState !== 1) return
      if (simulation) return simulation.input(data)
      if (channel?.open) return channel.send(data)
      const join = unpack(data,4096)
      if (joining || join?.type !== 'join') return
      joining = true
      if (join.mode === 'join') {
        if (!/^[A-Z2-9]{6}$/.test(join.code)) return fail(noRoom)
      } else if (!Object.hasOwn(maps,join.map)) return fail('找不到這張地圖')
      if (join.mode === 'quick') return host(join,'單人練習')
      import('./vendor/peerjs.min.js').then(() => connect(join,0)).catch(() => fail(signalingError))
    },
    close() {
      if (socket.readyState === 3) return
      socket.readyState = 3
      clearTimeout(reconnect)
      const notice = simulation?.gathering
      simulation?.stop()
      const old = peer
      if (notice) setTimeout(() => old?.destroy(), 400)
      else old?.destroy()
      socket.onclose?.()
    }
  }
  function deliver(data) {
    if (socket.readyState === 1) socket.onmessage?.({data})
  }
  function fail(message) {
    if (!welcomed) deliver(JSON.stringify({type:'error', message}))
    socket.close()
  }
  function host(join,code) {
    simulation = openRoom(join,code,deliver)
    welcomed = true
    simulation.begin()
  }
  function connect(join,attempt) {
    if (socket.readyState !== 1) return
    const creating = join.mode === 'create'
    const code = creating ? randomCode(6) : join.code
    const id = creating ? prefix + code : prefix + 'guest-' + randomCode(16)
    const client = peer = new window.peerjs.Peer(id, {secure:true})
    client.on('connection',conn => {
      if (creating && simulation) simulation.accept(conn)
      else conn.close()
    })
    client.on('open',() => {
      if (client !== peer || socket.readyState !== 1 || simulation || channel) return
      if (creating) return host(join,code)
      channel = client.connect(prefix + code, {label:prefix, serialization:'raw', reliable:true})
      let gathered = false
      const lost = () => fail(gathered && !welcomed ? '房主已離開，房間已解散' : noRoom)
      channel.on('open',() => channel.send(JSON.stringify(join)))
      channel.on('error',lost)
      channel.on('close',lost)
      channel.on('data',data => {
        const msg = unpack(data,16384)
        if (!welcomed) {
          if (msg?.type === 'error') {
            const text = typeof msg.message === 'string' && msg.message.length <= 40 && validName(msg.message)
            return fail(text ? msg.message : '房間已滿，無法加入')
          }
          // Waiting in the host's lobby until they start the match.
          if (msg?.type === 'room') {
            if (!validRoom(msg,code)) return fail(noRoom)
            gathered = true
            return deliver(data)
          }
          if (msg?.type !== 'welcome' || msg.code !== code || !validId(msg.id) || typeof msg.map !== 'string'
              || !Object.hasOwn(maps,msg.map) || msg.mode !== 'create') return fail(noRoom)
          welcomed = true
        } else if (!validFrame(msg)) return fail(noRoom)
        deliver(data)
      })
    })
    client.on('error',error => {
      if (client !== peer || socket.readyState !== 1 || welcomed) return
      if (creating && error.type === 'unavailable-id' && attempt < 3) {
        peer = null
        client.destroy()
        return connect(join,attempt+1)
      }
      fail(error.type === 'peer-unavailable' ? noRoom : signalingError)
    })
    // Existing data channels keep running during a signaling outage.
    client.on('disconnected',() => {
      if (creating && welcomed && socket.readyState === 1) {
        reconnect = setTimeout(() => {
          if (!client.destroyed && client.disconnected) client.reconnect()
        },2500)
      }
    })
  }
  queueMicrotask(() => {
    if (socket.readyState !== 0) return
    socket.readyState = 1
    socket.onopen?.()
  })
  return socket
}
