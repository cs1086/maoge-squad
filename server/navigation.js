import { RADIUS } from '../shared.js'
import { clearPath, distance } from './geometry.js'

const graphs = new WeakMap()
const canWalk = (map, a, b) => clearPath(map, a, b, RADIUS - 1e-6)

// A small shared graph of walkable obstacle corners keeps pathfinding independent
// of player count. Cache distances for every pair of corners once per map.
function build(map) {
  const corners = []
  for (const b of map.boxes) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const point = {
        x: b.x + i * (b.w / 2 + RADIUS + 0.20),
        z: b.z + j * (b.d / 2 + RADIUS + 0.20),
      }
      if (Math.abs(point.x) > map.width / 2 - RADIUS ||
          Math.abs(point.z) > map.depth / 2 - RADIUS) continue
      if (canWalk(map, point, point)) corners.push(point)
    }
  }
  const costs = corners.map(a =>
    corners.map(b => canWalk(map, a, b) ? distance(a, b) : Infinity))
  const n = corners.length
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      const via = costs[i][k]
      if (via === Infinity) continue
      for (let j = 0; j < n; j++) {
        costs[i][j] = Math.min(costs[i][j], via + costs[k][j])
      }
    }
  }
  const graph = { corners, costs }
  graphs.set(map, graph)
  return graph
}

export function waypoint(map, from, goal) {
  if (canWalk(map, from, goal)) return goal
  const { corners, costs } = graphs.get(map) ?? build(map)
  const visible = []
  for (let j = 0; j < corners.length; j++) {
    if (canWalk(map, corners[j], goal)) visible.push({ j, tail: distance(corners[j], goal) })
  }
  let best = Infinity, next = goal
  for (let i = 0; i < corners.length; i++) {
    const start = distance(from, corners[i])
    if (start < 0.09 || !canWalk(map, from, corners[i])) continue
    for (const { j, tail } of visible) {
      const length = start + costs[i][j] + tail
      if (length < best) {
        best = length
        next = corners[i]
      }
    }
  }
  return next
}
