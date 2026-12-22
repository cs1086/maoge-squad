// Local dimensions are millimetres until a rigid part is assembled.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const PI = Math.PI, sides = [-1, 1]
export const ink = 0x11161a, rubber = 0x22272a, steel = 0x505960, alloy = 0x848c90
export const gunmetal = 0x30383e, amber = 0xffbc39, sand = 0x9e8b65

export function group(parent, x = 0, y = 0, z = 0) {
  const part = new T.Group()
  part.position.set(x, y, z)
  parent.add(part)
  return part
}

export function parts(detail = false) {
  const pieces = []
  const segments = detail ? 24 : 9
  function add(geometry, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (geometry.index) {
      const indexed = geometry
      geometry = geometry.toNonIndexed()
      indexed.dispose()
    }
    const {position, normal, uv} = geometry.attributes
    const colors = new Float32Array(position.count * 3)
    const tint = new T.Color(color)
    for (let i = 0; i < position.count; i++) {
      // Darken undersides, and keep the grain scale consistent for micro parts.
      const shade = 0.93 + normal.getY(i) * 0.13
      colors[3 * i] = tint.r * shade
      colors[3 * i + 1] = tint.g * shade
      colors[3 * i + 2] = tint.b * shade
      if (detail) {
        const a = position.getX(i), b = position.getY(i), c = position.getZ(i)
        uv.setXY(i, (a + c * 0.8) / 89, (b + c * 0.41) / 89)
      }
    }
    geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
    if (rx) geometry.rotateX(rx)
    if (ry) geometry.rotateY(ry)
    if (rz) geometry.rotateZ(rz)
    geometry.translate(x, y, z)
    pieces.push(geometry)
    return geometry
  }
  function box(color, x, y, z, w, h, d, bevel = 0, ...rotation) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d)
    return add(g, color, x, y, z, ...rotation)
  }
  function rod(color, from, to, r1, r2 = r1, n = segments) {
    const start = new T.Vector3(...from), end = new T.Vector3(...to)
    const center = start.clone().lerp(end, 0.5)
    const dir = end.clone().sub(start)
    const geometry = new T.CylinderGeometry(r2, r1, dir.length(), n)
    geometry.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()))
    add(geometry, color, center.x, center.y, center.z)
  }
  function oval(color, x, y, z, w, h, d, ...rotation) {
    add(new T.SphereGeometry(1, detail ? 14 : 10, detail ? 9 : 6).scale(w / 2, h / 2, d / 2), color, x, y, z, ...rotation)
  }
  function ring(color, x, y, z, radius, thickness, ...rotation) {
    add(new T.TorusGeometry(radius, thickness, 8, detail ? 40 : 16), color, x, y, z, ...rotation)
  }
  // The merged pieces in metres, without a mesh, for callers that skin or batch them.
  function geometry() {
    const merged = mergeGeometries(pieces)
    pieces.forEach(g => g.dispose())
    pieces.length = 0
    merged.scale(0.001, 0.001, 0.001)
    return merged
  }
  function mesh(parent, material) {
    const m = new T.Mesh(geometry(), material)
    parent.add(m)
    return m
  }
  return {add, box, rod, oval, ring, mesh, geometry}
}

export function release(root) {
  const geometries = new Set(), materials = new Set(), maps = new Set()
  root.traverse(object => {
    if (!object.isMesh) return
    geometries.add(object.geometry)
    materials.add(object.material)
    if (object.material.map) maps.add(object.material.map)
  })
  for (const resource of [...geometries, ...materials, ...maps]) resource.dispose()
}

// A short-lived, asymmetric starburst. The core and flame have separate falloffs.
export function muzzle(parent) {
  const data = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < 128 * 128; i++) {
    const x = (i % 128 - 64) / 64, y = (Math.floor(i / 128) - 64) / 64
    const theta = Math.atan2(y, x)
    const streaks = Math.pow(Math.max(0, Math.sin(theta * 7)), 14) + 0.4 * Math.pow(Math.cos(theta * 6), 8)
    const r = Math.sqrt(x*x + y*y)
    const strength = Math.max(0, 1 - r) * Math.exp(-r * (9 - Math.min(1, streaks) * 7))
    data.set([255, 117 + 138 * strength, 19 + 236 * strength, 255 * Math.min(1, strength * 3.3)], i * 4)
  }
  const map = new T.DataTexture(data, 128, 128)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const material = new T.MeshBasicMaterial({
    map, blending: T.AdditiveBlending, depthWrite: false, transparent: true,
    side: T.DoubleSide, fog: false, toneMapped: false,
  })
  const geometry = new T.PlaneGeometry(1, 1)
  const flash = group(parent)
  for (let i = 0; i < 3; i++) {
    const plane = new T.Mesh(geometry, material)
    if (i) {
      plane.rotation.y = PI / 2
      plane.rotation.order = 'ZYX'
      plane.rotation.z = (i - 1) * PI / 2
      plane.scale.set(1.4, 0.55, 1)
      plane.position.z = -0.18
    }
    flash.add(plane)
  }
  flash.visible = false
  return flash
}
