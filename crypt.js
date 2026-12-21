// 屍王古墓. A night graveyard above a large underground tomb. Metres, x right
// and z south. The graveyard is at y = 0 and the tomb floor is 6 m below it.
// Rooms are carved from solid rock on a 1 m grid, then merged into the same
// boxes the original maps use, so movement, bullets and grenades share one
// collision model. Steps are 0.375 m, below the walkable step height.
export const BOTTOM = -6
// Stage lengths in seconds, shared by the match and the client animations.
export const TIMES = { warmup: 6, explore: 240, rising: 3.4, escape: 24, board: 40, end: 10 }
const SKY = 9, W = 72, D = 124, X0 = -W / 2, Z0 = -D / 2
const ROCK = NaN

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
  merge(k => Number.isNaN(floor[k]) ? 'rock' : floor[k] > BOTTOM ? String(floor[k]) : null,
    (key, x, z, w, d, k) => {
      if (key === 'rock') add('rock', x, z, w, d, SKY - BOTTOM, BOTTOM)
      else add(floor[k] === 0 ? 'earth' : 'step', x, z, w, d, floor[k] - BOTTOM, BOTTOM)
    })
  merge(k => Number.isFinite(ceil[k]) ? String(ceil[k]) : null,
    (key, x, z, w, d, k) => add('ceiling', x, z, w, d, SKY - ceil[k], ceil[k]))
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
    width: W, depth: D, bottom: BOTTOM, spawns, boxes, terrain, sites: [], sample: null, exit: null,
    zombie: {
      treasure: { x: 0, z: -51.5, y: B + 1.1, r: 1.9, label: '夜明珠' },
      king: { x: 0, z: -57.5, y: B + 1.65, yaw: 0, leap: { x: 0, z: -53.1 } },
      heli: { x: 24, z: 48, r: 4.6, label: '直升機' },
      // Survivor bots tour different wings before gathering in the burial chamber.
      routes: [
        [{ x: 0, z: 18 }, { x: 0, z: -2 }, { x: 0, z: -16 }, { x: -12.2, z: -13 }, { x: 0, z: -30 }, { x: -7, z: -50 }],
        [{ x: 0, z: 18 }, { x: -24, z: -4 }, { x: -27, z: -24 }, { x: -27, z: -44 }, { x: -18, z: -53 }],
        [{ x: 24.5, z: 16 }, { x: 24, z: -4 }, { x: 27, z: -26 }, { x: 27, z: -45 }, { x: 18, z: -53 }],
        [{ x: 0, z: 18 }, { x: 0, z: -12 }, { x: 11.2, z: -13.5 }, { x: 0, z: -26 }, { x: 10, z: -34 }, { x: 7, z: -50 }],
      ],
      posts: [{ x: -6, z: -50 }, { x: 6, z: -50 }, { x: -11, z: -53 }, { x: 11, z: -53 }, { x: -3, z: -49 }, { x: 3, z: -49 }],
      // Burial corpses climb out of these coffins once the king is awake.
      ghouls: [
        { x: -16.5, z: -32, y: B + 0.85 }, { x: 16.5, z: -36, y: B + 0.85 }, { x: -16.5, z: -40, y: B + 0.85 },
        { x: 16.5, z: -28, y: B + 0.85 }, { x: -28, z: -2.5, y: B + 0.85 }, { x: 9, z: -16.5, y: B + 1 },
      ],
      rooms,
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
