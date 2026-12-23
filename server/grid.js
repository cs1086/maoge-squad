import { RADIUS, STEP_UP } from '../shared.js'

// Flow-field navigation for large multi-level maps. Each 0.5 m cell stores the
// floor a player would stand on there, so stairs and ledges are respected.
// Distance fields are integer Dijkstra over 8 neighbours, 2 straight and 3
// diagonal, solved with buckets in linear time.
const CELL = 0.5
const BODY = 1.75
const grids = new WeakMap()
const DIRS = [[1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 3], [1, -1, 3], [-1, 1, 3], [-1, -1, 3]]

export function navGrid(map) {
  let grid = grids.get(map)
  if (grid) return grid
  const cols = Math.round((map.cells ? map.cells.w : map.width) / CELL)
  const rows = Math.round((map.cells ? map.cells.d : map.depth) / CELL)
  const x0 = map.cells ? map.cells.x0 : -map.width / 2
  const z0 = map.cells ? map.cells.z0 : -map.depth / 2
  const bottom = map.bottom ?? 0
  const maxFloor = map.cells ? 2.5 : bottom + 8.5
  const spanW = map.cells ? map.cells.w : map.width
  const spanD = map.cells ? map.cells.d : map.depth
  const tile = 4, tc = Math.ceil(spanW / tile), tr = Math.ceil(spanD / tile)
  const buckets = Array.from({ length: tc * tr }, () => [])
  for (const b of map.boxes) {
    const ax = Math.max(0, Math.floor((b.x - b.w / 2 - RADIUS - x0) / tile))
    const bx = Math.min(tc - 1, Math.floor((b.x + b.w / 2 + RADIUS - x0) / tile))
    const az = Math.max(0, Math.floor((b.z - b.d / 2 - RADIUS - z0) / tile))
    const bz = Math.min(tr - 1, Math.floor((b.z + b.d / 2 + RADIUS - z0) / tile))
    for (let j = az; j <= bz; j++) for (let i = ax; i <= bx; i++) buckets[j * tc + i].push(b)
  }
  const floor = new Float32Array(cols * rows).fill(NaN)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL
    const near = buckets[Math.floor((z - z0) / tile) * tc + Math.floor((x - x0) / tile)].filter(b =>
      Math.abs(x - b.x) < b.w / 2 + RADIUS && Math.abs(z - b.z) < b.d / 2 + RADIUS)
    const levels = [bottom, ...near.map(b => (b.y ?? 0) + b.h)].sort((a, b) => a - b)
    for (const f of levels) {
      if (f > maxFloor) break
      if (near.some(b => (b.y ?? 0) < f + BODY && (b.y ?? 0) + b.h > f + STEP_UP)) continue
      floor[j * cols + i] = f
      break
    }
  }
  grid = { cols, rows, x0, z0, floor, fields: new Map() }
  grids.set(map, grid)
  return grid
}

const walkable = (grid, k) => !Number.isNaN(grid.floor[k])
function linked(grid, a, b) {
  return walkable(grid, a) && walkable(grid, b) && Math.abs(grid.floor[a] - grid.floor[b]) <= STEP_UP + 0.01
}
function neighbour(grid, k, [di, dj]) {
  const i = k % grid.cols + di, j = Math.floor(k / grid.cols) + dj
  if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return -1
  const m = j * grid.cols + i
  if (!linked(grid, k, m)) return -1
  // No corner cutting past walls.
  if (di && dj && (!linked(grid, k, k + di) || !linked(grid, k, k + dj * grid.cols))) return -1
  return m
}

export function cellOf(grid, p) {
  const i = Math.floor((p.x - grid.x0) / CELL), j = Math.floor((p.z - grid.z0) / CELL)
  if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return -1
  return j * grid.cols + i
}
export function centre(grid, k) {
  return { x: grid.x0 + (k % grid.cols + 0.5) * CELL, z: grid.z0 + (Math.floor(k / grid.cols) + 0.5) * CELL, y: grid.floor[k] }
}

// The walkable cell nearest to a point at about the same height. Players can
// stand at the edge of a cell that only fits the centre of another.
export function locate(grid, p, accept = k => walkable(grid, k), reach = 6) {
  const k = cellOf(grid, p)
  if (k >= 0 && accept(k) && Math.abs(grid.floor[k] - (p.y ?? grid.floor[k])) < 1.2) return k
  const i0 = Math.floor((p.x - grid.x0) / CELL), j0 = Math.floor((p.z - grid.z0) / CELL)
  let best = -1, score = Infinity
  for (let r = 1; r <= reach && best < 0; r++) {
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
      const i = i0 + di, j = j0 + dj
      if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) continue
      const m = j * grid.cols + i
      if (!accept(m) || Math.abs(grid.floor[m] - (p.y ?? grid.floor[m])) > 1.2) continue
      const d = di * di + dj * dj
      if (d < score) { score = d; best = m }
    }
  }
  return best
}

export function field(grid, sources) {
  const dist = new Int32Array(grid.cols * grid.rows).fill(0x3fffffff)
  const queue = [[]]
  for (const s of sources) {
    const k = locate(grid, s)
    if (k < 0 || dist[k] === 0) continue
    dist[k] = 0
    queue[0].push(k)
  }
  for (let d = 0; d < queue.length; d++) {
    const list = queue[d]
    if (!list) continue
    for (const k of list) {
      if (dist[k] !== d) continue
      for (const dir of DIRS) {
        const m = neighbour(grid, k, dir)
        if (m < 0) continue
        const next = d + dir[2]
        if (next >= dist[m]) continue
        dist[m] = next
        ;(queue[next] ??= []).push(m)
      }
    }
  }
  return dist
}

// Cache fields to fixed destinations such as the altar or the helipad.
export function fieldTo(grid, key, point) {
  let f = grid.fields.get(key)
  if (!f) {
    f = field(grid, [point])
    grid.fields.set(key, f)
  }
  return f
}

export const reachable = (dist, k) => k >= 0 && dist[k] < 0x3fffffff

// Grid ray: every sample is walkable and no step exceeds the climb height.
function clearWalk(grid, from, to) {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const n = Math.ceil(length / 0.2)
  let last = locate(grid, from, k => walkable(grid, k), 1)
  if (last < 0) return false
  for (let s = 1; s <= n; s++) {
    const t = s / n
    const k = cellOf(grid, { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t })
    if (k < 0 || !walkable(grid, k) || Math.abs(grid.floor[k] - grid.floor[last]) > STEP_UP + 0.01) return false
    last = k
  }
  return true
}

// Next point to walk towards along the field. Look ahead down the gradient
// and keep the farthest cell with a straight walkable line, which smooths
// the staircase pattern of grid paths.
export function steer(grid, dist, p, lookahead = 14) {
  let k = locate(grid, p, m => reachable(dist, m))
  if (k < 0) return null
  if (dist[k] === 0) return centre(grid, k)
  let best = k, current = k
  for (let n = 0; n < lookahead; n++) {
    let next = -1, low = dist[current]
    for (const dir of DIRS) {
      const m = neighbour(grid, current, dir)
      if (m >= 0 && dist[m] < low) {
        low = dist[m]
        next = m
      }
    }
    if (next < 0) break
    current = next
    if (clearWalk(grid, p, centre(grid, current))) best = current
    else if (n > 3) break
  }
  if (best === k) {
    // Already inside the best cell: head for the next one regardless.
    for (const dir of DIRS) {
      const m = neighbour(grid, k, dir)
      if (m >= 0 && dist[m] < dist[best]) best = m
    }
  }
  return centre(grid, best)
}

export function pathLength(grid, dist, p) {
  const k = locate(grid, p, m => reachable(dist, m))
  return k < 0 ? Infinity : dist[k] * CELL / 2
}
