// 屍王古墓. A night graveyard above a two-level underground tomb. Metres, x
// right and z south. The graveyard is at y = 0, the first tomb level is 6 m
// below it, and the secret second basement (地下二層) lies 12 m below ground
// behind the king's sarcophagus.
// Rooms are carved from solid rock on a 1 m grid, then merged into the same
// boxes the original maps use, so movement, bullets and grenades share one
// collision model. Steps are 0.375 m, below the walkable step height.
export const BOTTOM = -6
export const DEEP = -12
// Stage lengths in seconds, shared by the match and the client animations.
// bell: the tomb is locked until someone shoots the bell on the old tree.
// arrival: three exorcists descend. explore: until the masters seal the
// burial chamber (seal), then until the king stirs by himself (wake).
// rising: the king wakes and poisons the masters. fight: sealed in with
// the dead until all three masters fall. b2open: the king explodes and the
// passage behind the coffin opens down to 地下二層. b2: the B2 gate slams
// shut and all NPCs turn hideous and grin nonstop until killed. escape: the
// helicopter flies in. board: it waits on the pad. twist: helicopter takeoff,
// pilot 180° head-turn reveal, smash-cut back to B2, THE END.
export const TIMES = {
  warmup: 6, bell: 30, arrival: 13, seal: 60, wake: 60, rising: 6.4, fight: 90, b2open: 90, b2: 180, escape: 16, board: 60, twist: 999, crash: 4.8, truth: 20.5, clear: 11.5, end: 6,
}
// The exorcists' rite inside the burial chamber, in seconds.
// charge: longest run before they are placed at their posts. watch: they
// look around before sealing. chant: the seal takes shape. take: bots leave
// the pearl alone this long after the seal. mist: when the king breathes
// on the masters during rising, and turn: when their change is complete.
export const RITE = { charge: 24, watch: 7, chant: 2.5, take: 28, mist: 3.5, turn: 5.6 }
export const MASTERS = { monk: '老和尚', taoist: '茅山道士', hunter: '捉鬼大師' }
// What the masters say. Scripted lines play at fixed times in a rite phase.
export const LINES = {
  greet: ['monk', '阿彌陀佛。各位施主，不可以拿走寶物！'],
  smell: ['taoist', '好重的屍氣……這座墓裡養著一具屍王。'],
  go: ['hunter', '別發呆了，我們趕快下去殺屍！'],
  compass: ['hunter', '羅盤轉個不停，屍王就躺在那口石棺裡。'],
  warn: ['taoist', '千萬別碰那顆夜明珠。'],
  wait: ['monk', '外面的人快進來，要封印了！'],
  seal: ['monk', '為了防止殭屍逃走，我封印此處！'],
  guard: ['taoist', '有貧道在，屍王翻不了身。'],
  stop: ['monk', '施主，萬萬不可！'],
  woke: ['taoist', '不好！屍王醒了！'],
  mist: ['monk', '這……這是屍毒……'],
  betray: ['monk', '阿彌陀佛！施主為何對貧僧痛下殺手！？'],
  mad: ['hunter', '瘋了……你們全都中邪了嗎！？'],
}
export const SCRIPT = {
  arrive: [[6.2, 'greet'], [8.5, 'smell'], [10.5, 'go']],
  watch: [[0.8, 'compass'], [3.5, 'warn']],
  guard: [[6, 'guard']],
  mist: [[0.7, 'woke'], [4.2, 'mist']],
}
export const LINE_TIME = 3.2
const SKY = 9, W = 72, D = 160, X0 = -W / 2, Z0 = -98, MAP_DEPTH = 196
const ROCK = NaN
const ease = t => t * t * (3 - 2 * t)
const clamp01 = t => Math.max(0, Math.min(1, t))
function bezier([a, b, c, d], t) {
  const u = 1 - t
  const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  const at = i => k[0] * a[i] + k[1] * b[i] + k[2] * c[i] + k[3] * d[i]
  const slope = i => 3 * u * u * (b[i] - a[i]) + 6 * u * t * (c[i] - b[i]) + 3 * t * t * (d[i] - c[i])
  return { x: at(0), y: at(1), z: at(2), dx: slope(0), dz: slope(2) }
}
const turnTo = (from, to, t) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t
const heading = (dx, dz) => Math.atan2(-dx, -dz)

// The exorcists' entrance, shared by the match and the renderer so every
// client sees the same flight. t is seconds since the bell rang. ride is
// 1 while the master stands on the cloud or sword or sits on the bike.
// The monk drops from the sky on a cloud, the Taoist swoops in on his
// flying sword and the ghost hunter skids up the road on his motorbike.
const FLIGHT = {
  taoist: [[40, 32, -26], [22, 27, 4], [11, 12, 43], [3.1, 0.5, 30.4]],
  hunter: [[-2, 0, 72], [-2, 0, 47], [-2.2, 0, 36.5], [-3.9, 0, 32.4]],
}
export function arrival(kind, t) {
  if (kind === 'monk') {
    const u = clamp01((t - 0.1) / 4.5), e = 1 - (1 - u) ** 3
    const step = clamp01((t - 4.7) / 0.4)
    const y = 34 + (0.42 - 34) * e
    return { x: 0, y: y * (1 - step), z: 33 + (29.6 - 33) * e, yaw: t > 11.6 ? turnTo(Math.PI, 0, ease(clamp01((t - 11.6) / 0.8))) : Math.PI, ride: step < 1 ? 1 : 0 }
  }
  if (kind === 'taoist') {
    const u = clamp01((t - 0.6) / 3.7), e = 1 - (1 - u) ** 2.2
    const p = bezier(FLIGHT.taoist, e)
    const hop = clamp01((t - 4.3) / 0.3)
    let yaw = t < 4.3 ? heading(p.dx, p.dz) : turnTo(heading(-7.9, -12.6), Math.PI, ease(clamp01((t - 4.4) / 0.7)))
    if (t > 11.6) yaw = turnTo(Math.PI, 0, ease(clamp01((t - 11.6) / 0.8)))
    return { x: p.x, y: p.y * (1 - hop) + Math.sin(hop * Math.PI) * 0.35, z: p.z, yaw, ride: hop < 1 ? 1 : 0 }
  }
  // The bike brakes hard and its tail swings out as it stops.
  const u = clamp01((t - 1.4) / 3.5), e = 1 - (1 - u) ** 2
  const p = bezier(FLIGHT.hunter, e)
  const bike = { x: p.x, z: p.z, yaw: heading(p.dx, p.dz) + 0.55 * ease(clamp01((u - 0.72) / 0.28)) }
  if (t < 4.9) return { x: p.x, y: 0, z: p.z, yaw: bike.yaw, ride: 1, bike }
  const off = ease(clamp01((t - 4.9) / 0.8))
  const land = { x: -3.0, z: 30.4 }
  let yaw = turnTo(bike.yaw, Math.PI, off)
  if (t > 11.6) yaw = turnTo(Math.PI, 0, ease(clamp01((t - 11.6) / 0.8)))
  return { x: p.x + (land.x - p.x) * off, y: Math.sin(off * Math.PI) * 0.25, z: p.z + (land.z - p.z) * off, yaw, ride: 0, bike }
}

// Movement colliders that come and go: the locked tomb gates before the
// masters arrive, the golden seal over the burial chamber's doors, the secret
// wall behind the coffin before the king explodes, and the heavy B2 gate.
const views = new WeakMap()
export function walls(map, z) {
  const spec = map.zombie
  if (!spec || !z) return map
  const gated = z.stage === 'bell' || z.stage === 'arrival'
  const sealed = z.seal === 'up'
  const b2Entry = !z.b2Open
  const b2Door = z.b2Door === 'shut'
  if (!gated && !sealed && !b2Entry && !b2Door) return map
  const key = (gated ? 1 : 0) | (sealed ? 2 : 0) | (b2Entry ? 4 : 0) | (b2Door ? 8 : 0)
  let cache = views.get(map)
  if (!cache) views.set(map, cache = {})
  return cache[key] ??= {
    ...map,
    boxes: [
      ...map.boxes,
      ...(gated ? spec.gates : []),
      ...(sealed ? spec.seal.doors : []),
      ...(b2Entry ? [spec.b2.entry] : []),
      ...(b2Door ? [spec.b2.door] : []),
    ],
  }
}
export function inChamber(map, p) {
  const r = map.zombie.seal.room
  return p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y > BOTTOM - 1 && p.y < BOTTOM + 3
}
export function inB2(map, p) {
  const r = map.zombie.b2.room
  return p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && p.y < BOTTOM - 3
}

function seeded(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296)
}

export function buildCrypt() {
  const floor = new Float32Array(W * D).fill(ROCK)
  const ceil = new Float32Array(W * D).fill(Infinity)
  const index = (x, z) => Math.floor(z - Z0) * W + Math.floor(x - X0)
  function fill(x0, z0, x1, z1, fn) {
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) fn(index(x, z), x, z)
  }
  // Open air at ground level, then the tomb passage and a collapsed sinkhole.
  fill(-36, 4, 36, 62, k => { floor[k] = 0 })
  const stairs = (x0, x1, top) => fill(x0, 4, x1, top, (k, x, z) => {
    floor[k] = Math.max(BOTTOM, -(top - z) * 0.375)
  })
  stairs(-3, 3, 24)
  stairs(22, 27, 22)
  const rooms = []
  function carve(name, x0, z0, x1, z1, height) {
    fill(x0, z0, x1, z1, k => {
      floor[k] = BOTTOM
      ceil[k] = BOTTOM + height
    })
    if (name) rooms.push({ name, x0, z0, x1, z1, height })
  }
  carve('前室', -10, -8, 10, 4, 5)
  carve('', -16, -3, -10, 0, 3.2)
  carve('西耳室', -32, -10, -16, 2, 4)
  carve('', 10, -3, 16, 0, 3.2)
  carve('東耳室', 16, -10, 32, 2, 4)
  carve('', 22, 2, 27, 4, 3.2)
  carve('甬道', -2, -24, 2, -8, 3.6)
  carve('棺室', 5, -21, 13, -12, 3.5)
  carve('', 2, -17, 5, -14, 3)
  carve('殉葬坑', -13, -21, -5, -12, 3.5)
  carve('', -5, -17, -2, -14, 3)
  carve('骨廊', -29, -57, -25, -10, 3.2)
  carve('東迴廊', 25, -57, 29, -10, 3.2)
  carve('大殿', -20, -44, 20, -24, 6)
  carve('', -25, -35, -20, -31, 3.2)
  carve('', 20, -35, 25, -31, 3.2)
  carve('', -3, -48, 3, -44, 4.5)
  carve('主墓室', -15, -61, 15, -48, 6.5)
  carve('', -25, -55, -15, -51, 3.2)
  carve('', 15, -55, 25, -51, 3.2)
  // Secret entrance behind the sarcophagus leading down to Basement Floor 2 (地下二層).
  carve('', -2, -62, 2, -61, 3.8)
  fill(-2, -78, 2, -62, (k, x, z) => {
    const step = -62 - z
    const f = Math.max(DEEP, BOTTOM - step * 0.375)
    floor[k] = f
    ceil[k] = f + 3.8
  })
  fill(-13, -95, 13, -78, k => {
    floor[k] = DEEP
    ceil[k] = DEEP + 5.8
  })
  rooms.push({ name: '地下二層', x0: -13, z0: -95, x1: 13, z1: -78, height: 5.8, y: DEEP })

  const boxes = []
  const add = (kind, x, z, w, d, h, y = 0) => {
    const box = { kind, x, z, w, d, h, y }
    boxes.push(box)
    return box
  }
  // Greedy rectangles of equal cells keep the collider count small.
  function merge(key, emit) {
    const used = new Uint8Array(W * D)
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
      const k = key(j * W + i)
      if (k === null || used[j * W + i]) continue
      let i1 = i, j1 = j
      while (i1 + 1 < W && !used[j * W + i1 + 1] && key(j * W + i1 + 1) === k) i1++
      grow: while (j1 + 1 < D) {
        for (let t = i; t <= i1; t++) if (used[(j1 + 1) * W + t] || key((j1 + 1) * W + t) !== k) break grow
        j1++
      }
      for (let jj = j; jj <= j1; jj++) for (let t = i; t <= i1; t++) used[jj * W + t] = 1
      emit(k, X0 + (i + i1 + 1) / 2, Z0 + (j + j1 + 1) / 2, i1 - i + 1, j1 - j + 1, j * W + i)
    }
  }
  merge(k => Number.isNaN(floor[k]) ? 'rock' : floor[k] > DEEP ? String(floor[k]) : null,
    (key, x, z, w, d, k) => {
      if (key === 'rock') add('rock', x, z, w, d, SKY - DEEP, DEEP)
      else add(floor[k] === 0 ? 'earth' : floor[k] === BOTTOM ? 'slab' : 'step', x, z, w, d, floor[k] - DEEP, DEEP)
    })
  merge(k => Number.isFinite(ceil[k]) ? String(ceil[k]) : null,
    (key, x, z, w, d, k) => add('ceiling', x, z, w, d, SKY - ceil[k], ceil[k]))
  // Keep players inside the south graveyard boundary (z <= 62) despite north-extended depth.
  add('bound', 0, 80, W, 36, SKY - DEEP, DEEP)
  const terrain = boxes.length

  // Tomb furniture. Pillars reach the ceiling; coffins and the dais are cover.
  const B = BOTTOM
  add('jamb', -2.6, 3.5, 0.8, 1, 5, B)
  add('jamb', 2.6, 3.5, 0.8, 1, 5, B)
  for (const x of [-6.5, 6.5]) for (const z of [0.5, -4.5]) add('pillar', x, z, 1, 1, 5, B)
  add('guardian', -4.6, 2.4, 1.1, 1.1, 2.1, B)
  add('guardian', 4.6, 2.4, 1.1, 1.1, 2.1, B)
  for (const x of [-13, -5, 5, 13]) for (const z of [-29, -39]) add('pillar', x, z, 1.2, 1.2, 6, B)
  for (const x of [-16.5, 16.5]) for (const z of [-28, -32, -36, -40]) add('coffin', x, z, 2.4, 1.1, 0.85, B)
  add('cauldron', 0, -34, 1.5, 1.5, 1.3, B)
  for (const x of [-16, -8, 8, 16]) add('statue', x, -42.6, 1, 1, 2.3, B)
  add('dais', 0, -57, 12, 6, 0.4, B)
  add('sarcophagus', 0, -57.5, 2.4, 4.2, 1.25, B + 0.4)
  add('altar', 0, -51.5, 1, 1, 1.1, B)
  add('lampstand', -4, -50.5, 0.7, 0.7, 1.9, B)
  add('lampstand', 4, -50.5, 0.7, 0.7, 1.9, B)
  for (const x of [-9.5, 9.5]) for (const z of [-51, -58]) add('pillar', x, z, 1.2, 1.2, 6.5, B)
  add('coffin', -12.5, -57, 1.1, 2.4, 0.9, B)
  add('coffin', 12.5, -57, 1.1, 2.4, 0.9, B)
  add('coffin', -28, -6.5, 2.4, 1.1, 0.85, B)
  add('coffin', -28, -2.5, 2.4, 1.1, 0.85, B)
  add('coffin', -20.5, -7.5, 1.1, 2.4, 0.85, B)
  add('chest', -18.4, 0.6, 1.3, 0.8, 0.8, B)
  for (const [x, z] of [[-31.2, -9.2], [-23.5, -9.3], [-17, -9.2], [-31.3, -4.5]]) add('urn', x, z, 0.7, 0.7, 0.95, B)
  for (let i = 0; i < 5; i++) add('effigy', -30.8 + i * 1.5, 1.25, 0.55, 0.45, 1.75, B)
  add('rubble', 18.6, -8.4, 2.6, 2.2, 1.1, B)
  add('rubble', 30.4, -1.2, 2.2, 2.6, 1.3, B)
  add('coffin', 20.5, -2, 2.4, 1.1, 0.6, B)
  add('coffin', 28, -7.4, 2.4, 1.1, 0.6, B)
  add('coffin', 9, -16.5, 1.2, 2.6, 1, B)
  for (const [x, z, w, d] of [[-9, -14.4, 4.2, 0.3], [-9, -18.6, 4.2, 0.3], [-11.1, -16.5, 0.3, 4.2], [-6.9, -16.5, 0.3, 4.2]]) {
    add('fence', x, z, w, d, 0.75, B)
  }
  add('rubble', -28.2, -22, 1.6, 2, 0.9, B)
  add('rubble', 26, -31, 1.4, 1.8, 1, B)
  add('urn', 28.3, -44, 0.7, 0.7, 0.95, B)
  add('urn', -25.7, -50, 0.7, 0.7, 0.95, B)
  // Basement Floor 2 (地下二層) sanctum furniture: altar dais for the real pearl,
  // four heavy pillars, flanking braziers and silent stone sentinels.
  add('dais2', 0, -90, 6.4, 5.2, 0.4, DEEP)
  add('altar2', 0, -90.6, 1.1, 1.1, 1.15, DEEP + 0.4)
  add('lampstand2', -4.2, -88.2, 0.7, 0.7, 2.0, DEEP)
  add('lampstand2', 4.2, -88.2, 0.7, 0.7, 2.0, DEEP)
  for (const x of [-8.5, 8.5]) for (const z of [-82.5, -90.5]) add('pillar2', x, z, 1.2, 1.2, 5.8, DEEP)
  for (const x of [-12.2, 12.2]) for (const z of [-82, -86.5, -91]) add('statue2', x, z, 1, 1, 2.3, DEEP)

  // Graveyard. Keep the tomb passage, sinkhole, camp, helipad and paths clear.
  const random = seeded(8848)
  const graves = []
  const trees = [[-12, 36], [9.5, 40.5], [-33, 20], [33, 31], [-20, 14], [12, 13], [-7.5, 49], [31.5, 12], [-30, 42]]
  const clear = (x, z) =>
    (Math.abs(x) < 7.5 && z < 30) || (x > 17 && x < 32 && z < 27) ||
    (x > 13 && z > 37) || (x < -10 && z > 45) || (Math.abs(x + 2) < 3.2 && z > 26) ||
    (x < -27 && z > 26 && z < 34) || Math.abs(x) > 33.5 || z > 58.5 || z < 7 ||
    trees.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 2.4)
  for (let row = 0; row < 9; row++) {
    const z = 11.5 + row * 5.6
    for (let col = 0; col < 14; col++) {
      const x = -32 + col * 5 + (random() - 0.5) * 1.6 + (row % 2) * 1.8
      const zz = z + (random() - 0.5) * 1.2
      if (clear(x, zz) || clear(x, zz - 2.8) || random() < 0.24) continue
      const tall = 1.05 + random() * 0.5
      graves.push({ x, z: zz, h: tall, tilt: (random() - 0.5) * 0.24, kind: Math.floor(random() * 4) })
      add('tomb', x, zz, 0.92, 0.32, tall)
      add('mound', x, zz - 1.55, 1.9, 2.4, 0.72)
    }
  }
  for (const [x, z] of trees) add('tree', x, z, 0.75, 0.75, 7)
  // The old bell tree, right of the tomb road as you face the tomb.
  const bellTree = { x: 7.4, z: 25 }
  add('tree', bellTree.x, bellTree.z, 1, 1, 7)
  add('arch', -4.3, 25.6, 0.9, 0.9, 5.6)
  add('arch', 4.3, 25.6, 0.9, 0.9, 5.6)
  add('rail', -3.3, 14, 0.6, 19.6, 0.9)
  add('rail', 3.3, 14, 0.6, 19.6, 0.9)
  add('shrine', -31, 30, 3, 2.4, 2.6)
  add('tent', -29.5, 51.5, 2.6, 3.2, 1.9)
  add('crate', -25.6, 58.6, 1.3, 1.2, 1.1)
  add('crate', -14.2, 57.8, 1.2, 1.2, 1.25)
  add('crate', -13.8, 47.6, 1.4, 1, 0.95)
  add('generator', -16.6, 59.2, 1.6, 1, 1.2)
  for (const [x, z, w, d, h] of [[20.4, 23, 1.6, 1.4, 1.1], [29.2, 21.6, 1.8, 1.6, 1.2], [21.2, 18.5, 1.2, 1.4, 0.9]]) {
    add('rubble', x, z, w, d, h)
  }

  const spawns = { red: [], blue: [] }
  for (let i = 0; i < 12; i++) {
    spawns.red.push({ x: -24.5 + (i % 4) * 2, z: 50.5 + Math.floor(i / 4) * 2.3, yaw: -0.64 })
  }

  return {
    width: W, depth: MAP_DEPTH, bottom: DEEP, b1: BOTTOM, spawns, boxes, terrain, sites: [], sample: null, exit: null,
    zombie: {
      treasure: { x: 0, z: -51.5, y: B + 1.1, r: 1.9, label: '夜明珠' },
      king: { x: 0, z: -57.5, y: B + 1.65, yaw: 0, leap: { x: 0, z: -53.1 } },
      heli: { x: 24, z: 48, r: 4.6, label: '直升機' },
      // Basement Floor 2 (地下二層): secret stone wall behind the coffin, heavy
      // chamber door that slams shut once entered, and the true luminous pearl.
      b2: {
        room: { x0: -13, x1: 13, z0: -95, z1: -78 },
        entry: { kind: 'b2entry', x: 0, z: -61.15, w: 4.4, d: 0.4, h: 4.0, y: B },
        door: { kind: 'b2door', x: 0, z: -78.0, w: 4.4, d: 0.5, h: 3.9, y: DEEP, inward: { x: 0, z: -1 } },
        treasure: { x: 0, z: -90.6, y: DEEP + 1.55, r: 2.1, label: '夜明珠真品' },
        reveal: { x: 0, y: DEEP + 0.4, z: -88.5 },
        spots: [
          [-5.5, -81.5], [5.5, -81.5], [-10.2, -84.2], [10.2, -84.2],
          [-6.0, -85.8], [6.0, -85.8], [-10.4, -88.5], [10.4, -88.5],
          [-5.8, -92.5], [5.8, -92.5], [-10.2, -93.4], [10.2, -93.4],
        ].map(([x, z]) => ({ x, z, y: DEEP })),
      },
      // Survivor bots tour different wings before gathering in the burial chamber.
      routes: [
        [{ x: 0, z: 18 }, { x: 0, z: -2 }, { x: 0, z: -16 }, { x: -12.2, z: -13 }, { x: 0, z: -30 }, { x: -7, z: -50 }],
        [{ x: 0, z: 18 }, { x: -24, z: -4 }, { x: -27, z: -24 }, { x: -27, z: -44 }, { x: -18, z: -53 }],
        [{ x: 24.5, z: 16 }, { x: 24, z: -4 }, { x: 27, z: -26 }, { x: 27, z: -45 }, { x: 18, z: -53 }],
        [{ x: 0, z: 18 }, { x: 0, z: -12 }, { x: 11.2, z: -13.5 }, { x: 0, z: -26 }, { x: 10, z: -34 }, { x: 7, z: -50 }],
      ],
      // Raider posts in the burial chamber, clear of the masters and the dais.
      posts: [[-6.5, -49.4], [6.5, -49.4], [-11.6, -49.8], [11.6, -49.8], [-12.6, -53.4], [12.6, -53.4], [-7.4, -55.6], [7.4, -55.6]]
        .map(([x, z]) => ({ x, z })),
      // Burial corpses climb out of these coffins once the king is awake.
      ghouls: [
        { x: -16.5, z: -32, y: B + 0.85 }, { x: 16.5, z: -36, y: B + 0.85 }, { x: -16.5, z: -40, y: B + 0.85 },
        { x: 16.5, z: -28, y: B + 0.85 }, { x: -28, z: -2.5, y: B + 0.85 }, { x: 9, z: -16.5, y: B + 1 },
      ],
      rooms,
      // A bronze bell hangs from the old tree. Shooting it calls the masters.
      bell: { x: 6, y: 3.05, z: 26.85, r: 0.62, tree: bellTree },
      // Where the crew waits in front of the arch before the tomb opens.
      crowd: [[0.4, 33.8], [2.4, 33.8], [4.4, 33.8], [6.4, 33.8], [8.4, 33.8], [1.4, 35.8], [3.4, 35.8], [5.4, 35.8],
        [7.4, 35.8], [9.2, 35.4], [0.6, 37.6], [-0.4, 35.6]].map(([x, z]) => ({ x, z })),
      // The iron gate at the foot of the tomb stairs and boards across the sinkhole.
      gates: [
        { kind: 'gate', x: 0, z: 3.3, w: 4.4, d: 0.3, h: 4.6, y: B },
        { kind: 'gate', x: 24.5, z: 3, w: 5, d: 0.3, h: 3.2, y: B },
      ],
      // The golden seal closes the burial chamber's three doorways.
      seal: {
        room: { x0: -15, x1: 15, z0: -61, z1: -48 },
        doors: [
          { kind: 'seal', x: 0, z: -47.8, w: 6, d: 0.4, h: 4.5, y: B, inward: { x: 0, z: -1 } },
          { kind: 'seal', x: -15.25, z: -53, w: 0.4, d: 4, h: 3.2, y: B, inward: { x: 1, z: 0 } },
          { kind: 'seal', x: 15.25, z: -53, w: 0.4, d: 4, h: 3.2, y: B, inward: { x: -1, z: 0 } },
        ],
      },
      // The three masters: where they land in the graveyard and where they
      // stand guard around the king's coffin.
      masters: [
        { kind: 'monk', name: MASTERS.monk, post: { x: 0, z: -49.7 } },
        { kind: 'taoist', name: MASTERS.taoist, post: { x: 3.4, z: -52.6 } },
        { kind: 'hunter', name: MASTERS.hunter, post: { x: -3.4, z: -52.6 } },
      ],
    },
    cells: { w: W, d: D, x0: X0, z0: Z0, floor, ceil, sky: SKY },
    graves, trees,
    lamps: [
      ...[-10, -14, -18, -22].flatMap(z => [{ x: -1.75, z, y: B + 1.9, kind: 'wall', group: 'corridor' }, { x: 1.75, z, y: B + 1.9, kind: 'wall', group: 'corridor' }]),
      { x: -8.4, z: -6.4, y: B + 1.6, kind: 'stand' }, { x: 8.4, z: -6.4, y: B + 1.6, kind: 'stand' },
      ...[-13, 13].flatMap(x => [{ x, z: -28.3, y: B + 2.6, kind: 'pillar' }, { x, z: -38.3, y: B + 2.6, kind: 'pillar' }]),
      { x: -4, z: -50.5, y: B + 2.2, kind: 'big' }, { x: 4, z: -50.5, y: B + 2.2, kind: 'big' },
      { x: -14.6, z: -54, y: B + 2.4, kind: 'wall' }, { x: 14.6, z: -54, y: B + 2.4, kind: 'wall' },
      { x: -27, z: -14, y: B + 1.6, kind: 'candle' }, { x: -19, z: -4, y: B + 1.0, kind: 'candle' },
      { x: 7.4, z: -14.6, y: B + 0.9, kind: 'candle' }, { x: 10.6, z: -18.4, y: B + 0.9, kind: 'candle' },
      { x: -28.6, z: -40, y: B + 1.7, kind: 'wall' }, { x: -12.6, z: -20.4, y: B + 1.8, kind: 'wall' },
      { x: -4.1, z: 27, y: 4.2, kind: 'lantern' }, { x: 4.1, z: 27, y: 4.2, kind: 'lantern' },
      { x: -31, z: 31.6, y: 0.9, kind: 'candle' },
      { x: -19.5, z: 57.6, y: 2.6, kind: 'worklight' },
      // Basement Floor 2 stair sconces and sanctum lamps.
      { x: -1.75, z: -65, y: B - 3 * 0.375 + 1.9, kind: 'wall', b2: true },
      { x: 1.75, z: -69, y: B - 7 * 0.375 + 1.9, kind: 'wall', b2: true },
      { x: -1.75, z: -73, y: B - 11 * 0.375 + 1.9, kind: 'wall', b2: true },
      { x: 1.75, z: -77, y: B - 15 * 0.375 + 1.9, kind: 'wall', b2: true },
      { x: -4.2, z: -88.2, y: DEEP + 2.3, kind: 'big', b2: true },
      { x: 4.2, z: -88.2, y: DEEP + 2.3, kind: 'big', b2: true },
      { x: -12.6, z: -80, y: DEEP + 2.4, kind: 'wall', b2: true },
      { x: 12.6, z: -80, y: DEEP + 2.4, kind: 'wall', b2: true },
      { x: -12.6, z: -93, y: DEEP + 2.4, kind: 'wall', b2: true },
      { x: 12.6, z: -93, y: DEEP + 2.4, kind: 'wall', b2: true },
      { x: -8.5, z: -81.8, y: DEEP + 2.6, kind: 'pillar', b2: true },
      { x: 8.5, z: -81.8, y: DEEP + 2.6, kind: 'pillar', b2: true },
      { x: -8.5, z: -89.8, y: DEEP + 2.6, kind: 'pillar', b2: true },
      { x: 8.5, z: -89.8, y: DEEP + 2.6, kind: 'pillar', b2: true },
    ],
    scares: [
      { id: 'crows', x: -10, z: 36, r: 7 },
      { id: 'whisper', x: 0, z: 7, r: 3.5, text: '……回去……' },
      { id: 'lamps', x: 0, z: -12, r: 2.6 },
      { id: 'effigies', x: -24, z: -4, r: 6 },
      { id: 'knock', x: 9, z: -16.5, r: 4.6 },
      { id: 'face', x: -9, z: -16.5, r: 3.4 },
      { id: 'ghost', x: -27, z: -27, r: 3, from: { x: -27, z: -46 } },
      { id: 'bats', x: 23, z: -3, r: 5 },
      { id: 'corpse', x: 27, z: -21, r: 2.6, drop: { x: 27, z: -24.5 } },
      { id: 'shadow', x: 0, z: -25.5, r: 3, from: { x: -12, z: -35 }, to: { x: 13, z: -33 } },
      { id: 'breath', x: 0, z: -45.5, r: 2.8, text: '……把它……還給我……' },
      { id: 'writing', x: 0, z: -2, r: 4, text: '擅入者死' },
    ],
  }
}
