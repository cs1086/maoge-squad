// Static hosting has no WebSocket server. Run the same match locally, and
// only contact PeerJS for invitation rooms. The host owns every player's state.
import {Match, STEP, MAX_PLAYERS} from './server/match.js'
import {ZombieMatch, zombieRoles} from './server/zombie.js'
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
// Zombie rooms add the undead: twelve raiders, the king and his burial corpses.
function validZombie(m) {
  const z = m.zombie
  if (!z || typeof z !== 'object') return false
  if (!oneOf(z.stage,['explore','rising','escape','board']) || !oneOf(z.heli,['away','inbound','landed','leaving'])) return false
  if (!Number.isFinite(z.elapsed) || !(z.awakener === null || validId(z.awakener))) return false
  const t = z.treasure
  if (!validSpatial(t) || !(t.carrier === null || validId(t.carrier)) || typeof t.home !== 'boolean') return false
  return m.players.every(p => oneOf(p.role,zombieRoles) && oneOf(p.kind,['raider','king','ghoul'])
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

function startMatch(join, code, deliver) {
  const practice = join.mode === 'quick'
  const Mode = maps[join.map].zombie ? ZombieMatch : Match
  const match = new Mode(join.map, practice || join.bots !== false)
  const host = match.addHuman(join.name, join.weapon, join.side)
  const guests = new Set()
  function welcome(player) {
    return JSON.stringify({type:'welcome', id:player.id, code, map:join.map,
      mode:practice ? 'practice' : 'create', bots:match.bots})
  }
  function receive(player,msg,reply) {
    if (msg?.type === 'input') match.input(player,msg)
    if (msg?.type === 'ping' && Number.isFinite(msg.time)) reply(JSON.stringify({type:'pong',time:msg.time}))
  }
  function accept(conn) {
    if (conn.label !== prefix || conn.serialization !== 'raw') return conn.close()
    let player, count = 0, since = performance.now(), closed = false
    const deadline = setTimeout(disconnect, 12000)
    function disconnect() {
      if (closed) return
      closed = true
      clearTimeout(deadline)
      guests.delete(conn)
      if (player) match.removeHuman(player)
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
      if (player) return receive(player,msg,raw => conn.send(raw))
      if (msg.type !== 'join' || msg.mode !== 'join' || msg.code !== code) return disconnect()
      player = match.addHuman(msg.name,msg.weapon)
      if (!player) {
        conn.send(JSON.stringify({type:'error',message:'房間已滿，最多 '+match.capacity+' 人'}))
        return
      }
      clearTimeout(deadline)
      guests.add(conn)
      conn.send(welcome(player))
      conn.send(JSON.stringify(match.state()))
    })
  }
  function broadcast(message) {
    const data = JSON.stringify(message)
    deliver(data)
    for (const conn of guests) {
      if (conn.open && conn.dataChannel?.bufferedAmount < 65536) conn.send(data)
    }
  }
  let frame = 0, next = performance.now()
  const loop = setInterval(() => {
    const now = performance.now()
    next = Math.max(next,now-100)
    while (next <= now) {
      next += STEP * 1000
      match.tick()
      for (const shot of match.shots) broadcast(shot)
      if (++frame % 3 === 0) broadcast(match.state())
    }
  },STEP*1000)
  return {
    begin() { deliver(welcome(host)); broadcast(match.state()) },
    input(data) { receive(host,unpack(data,4096),deliver) },
    stop() { clearInterval(loop) },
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
      simulation?.stop()
      peer?.destroy()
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
    simulation = startMatch(join,code,deliver)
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
      channel.on('open',() => channel.send(JSON.stringify(join)))
      channel.on('error',() => fail(noRoom))
      channel.on('close',() => fail(noRoom))
      channel.on('data',data => {
        const msg = unpack(data,16384)
        if (!welcomed) {
          if (msg?.type === 'error') return fail('房間已滿，無法加入')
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
