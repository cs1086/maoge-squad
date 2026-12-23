import * as T from 'three'
import { builder } from './batch.js'
import { bricks, flagstones, soil, rockface, seeded } from './crypt-art.js'
import { furnish } from './tomb-props.js'

// 屍王古墓 renderer. The collision cells in map.cells become floors, walls and
// ceilings with world-space UVs, and a static moon shadow map keeps moonlight
// out of the tomb. Lamps share a small pool of point lights.
export const STATIC = 1
const LAMP = {
  wall: [0xff8d3e, 7.5, 0.16, 0.9], stand: [0xff9040, 8.5, 0.2, 1.1], pillar: [0xff8a3a, 9, 0.2, 1.1],
  big: [0xffa04c, 14, 0.32, 1.8], candle: [0xffb35a, 4, 0.09, 0.55], lantern: [0xff3a22, 6, 0.0, 1.5],
  worklight: [0xdde8ff, 26, 0.0, 1.4], flare: [0xff3018, 5, 0.12, 1.2],
}
const GHOST = new T.Color(0x3dffb0)

function lambert(params, metres) {
  const material = new T.MeshLambertMaterial({ vertexColors: true, ...params })
  if (metres) material.userData.metres = metres
  return material
}

// Smooth value noise for vertex tints.
function noise2(seed) {
  const random = seeded(seed), table = Float32Array.from({ length: 4096 }, random)
  const at = (i, j) => table[((i * 73856093) ^ (j * 19349663)) & 4095]
  return (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j
    const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v)
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t
  }
}

function sink() {
  const position = [], normal = [], uv = [], color = [], index = []
  return {
    quad(points, n, metres, tints, mode) {
      const start = position.length / 3
      for (let i = 0; i < 4; i++) {
        const [x, y, z] = points[i]
        position.push(x, y, z)
        normal.push(n[0], n[1], n[2])
        const c = tints[i]
        color.push(c[0], c[1], c[2])
        if (mode === 'floor') uv.push(x / metres, -z / metres)
        else if (mode === 'ceiling') uv.push(x / metres, z / metres)
        else uv.push((x * n[2] - z * n[0]) / metres, y / metres)
      }
      // Wind the pair of triangles towards the normal.
      const [a, b, c] = points
      const cross = [
        (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
        (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
      ]
      if (cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0) index.push(start, start + 1, start + 2, start, start + 2, start + 3)
      else index.push(start, start + 2, start + 1, start, start + 3, start + 2)
    },
    mesh(material) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
      g.setIndex(index)
      g.computeBoundingSphere()
      const mesh = new T.Mesh(g, material)
      mesh.receiveShadow = mesh.castShadow = true
      return mesh
    },
  }
}

function terrain(group, map, mats) {
  const { w: W, d: D, x0: X0, z0: Z0, floor, ceil, sky: SKY } = map.cells
  const at = (i, j) => i < 0 || j < 0 || i >= W || j >= D ? -1 : j * W + i
  const solid = k => k >= 0 && Number.isNaN(floor[k])
  const roofed = k => k >= 0 && Number.isFinite(ceil[k])
  const top = k => roofed(k) ? ceil[k] : SKY
  const zone = (i, j) => {
    const k = at(i, j)
    if (roofed(k)) return 'tomb'
    if (floor[k] === 0) return 'yard'
    return X0 + i > 15 ? 'pit' : 'trench'
  }
  const sinks = new Map()
  const out = (material, metres) => {
    if (!sinks.has(material)) sinks.set(material, { s: sink(), metres })
    return sinks.get(material)
  }
  const grain = noise2(5), patch = noise2(9)
  // Furniture darkens the floor around its footprint.
  const props = map.boxes.slice(map.terrain).filter(b => b.kind !== 'tree')
  const buckets = new Map()
  for (const b of props) {
    for (let i = Math.floor((b.x - b.w / 2 - 1) / 4); i <= Math.floor((b.x + b.w / 2 + 1) / 4); i++) {
      for (let j = Math.floor((b.z - b.d / 2 - 1) / 4); j <= Math.floor((b.z + b.d / 2 + 1) / 4); j++) {
        const key = i + ',' + j
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push(b)
      }
    }
  }
  function contact(x, y, z) {
    let shade = 1
    for (const b of buckets.get(Math.floor(x / 4) + ',' + Math.floor(z / 4)) ?? []) {
      if (Math.abs((b.y ?? 0) - y) > 0.25) continue
      const d = Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w / 2), Math.max(0, Math.abs(z - b.z) - b.d / 2))
      if (d < 0.9) shade = Math.min(shade, 0.5 + 0.55 * d)
    }
    return shade
  }
  function floorShade(k, ci, cj) {
    const f = floor[k]
    let sum = 0
    for (let dj = -2; dj <= 1; dj++) for (let di = -2; di <= 1; di++) {
      const n = at(ci + di, cj + dj)
      if (n === k || n < 0) continue
      const rise = solid(n) ? 2 : floor[n] - f
      if (rise < 0.3) continue
      const inner = di >= -1 && di <= 0 && dj >= -1 && dj <= 0
      sum += (inner ? 1 : 0.3) * Math.min(1, rise)
    }
    return 1 - Math.min(0.62, sum * 0.21)
  }
  function ceilShade(k, ci, cj) {
    let sum = 0
    for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) {
      const n = at(ci + di, cj + dj)
      if (n === k || n < 0) continue
      if (solid(n) || (roofed(n) && ceil[n] < ceil[k] - 0.3)) sum++
    }
    return 1 - Math.min(0.55, sum * 0.22)
  }
  const tint = (base, x, z, shade, damp = 0) => {
    const n = 0.82 + grain(x * 0.7, z * 0.7) * 0.36
    const m = patch(x * 0.21, z * 0.21)
    return [
      base[0] * shade * n * (1 - damp * m),
      base[1] * shade * n * (1 - damp * m * 0.5),
      base[2] * shade * n * (1 - damp * m * 0.7),
    ]
  }
  const yard = [0.95, 0.92, 0.85], moss = [0.82, 0.92, 0.74]
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const k = at(i, j)
    if (solid(k)) continue
    const x0 = X0 + i, z0 = Z0 + j, y = floor[k], kind = zone(i, j)
    const material = kind === 'tomb' ? mats.flag : kind === 'yard' ? mats.ground : kind === 'pit' ? mats.rubble : mats.steps
    const { s, metres } = out(material, material.userData.metres)
    const corners = [[x0, y, z0], [x0, y, z0 + 1], [x0 + 1, y, z0 + 1], [x0 + 1, y, z0]]
    const grid = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]
    const tints = corners.map(([x, , z], c) => {
      const shade = floorShade(k, ...grid[c]) * contact(x, y, z)
      if (kind === 'yard') {
        const m = patch(x * 0.13 + 3, z * 0.13)
        return tint(yard.map((v, q) => v + (moss[q] - v) * m), x, z, shade, 0.25)
      }
      const base = y < -6.5 ? [0.84, 0.86, 0.92] : [1, 1, 1]
      return tint(base, x, z, shade, kind === 'tomb' ? 0.35 : 0.2)
    })
    s.quad(corners, [0, 1, 0], metres, tints, 'floor')
    if (roofed(k)) {
      const c = ceil[k]
      const { s: roof, metres: m } = out(mats.ceiling, mats.ceiling.userData.metres)
      const points = [[x0, c, z0], [x0 + 1, c, z0], [x0 + 1, c, z0 + 1], [x0, c, z0 + 1]]
      const shades = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(g => {
        const v = ceilShade(k, ...g)
        return [v, v, v]
      })
      roof.quad(points, [0, -1, 0], m, shades, 'ceiling')
    }
  }
  // Walls face into each open cell from every higher or solid neighbour.
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const k = at(i, j)
    if (solid(k)) continue
    const fa = floor[k], ta = top(k), kind = zone(i, j), x0 = X0 + i, z0 = Z0 + j
    for (const [di, dj] of dirs) {
      const n = at(i + di, j + dj)
      if (n < 0) continue
      const segs = []
      if (solid(n)) segs.push([fa, ta, 'side'])
      else {
        if (floor[n] > fa + 1e-6) segs.push([fa, floor[n], 'low'])
        if (roofed(n) && ceil[n] < ta - 1e-6) segs.push([ceil[n], ta, 'high'])
      }
      for (let [y0, y1, type] of segs) {
        y0 = Math.max(y0, fa)
        y1 = Math.min(y1, ta)
        if (y1 - y0 < 1e-3) continue
        let material
        if (kind === 'tomb') material = mats.brick
        else if (kind === 'trench' && type === 'low') material = mats.masonry
        else material = mats.rock
        const { s, metres } = out(material, material.userData.metres)
        let a, b, normal
        if (di === 1) { a = [x0 + 1, z0 + 1]; b = [x0 + 1, z0]; normal = [-1, 0, 0] }
        else if (di === -1) { a = [x0, z0]; b = [x0, z0 + 1]; normal = [1, 0, 0] }
        else if (dj === 1) { a = [x0, z0 + 1]; b = [x0 + 1, z0 + 1]; normal = [0, 0, -1] }
        else { a = [x0 + 1, z0]; b = [x0, z0]; normal = [0, 0, 1] }
        const ground = y0 <= fa + 1e-6, capped = roofed(k) && y1 >= ta - 1e-6
        const bands = []
        if (y1 - y0 > 1.3) {
          bands.push([y0, y0 + 0.6, ground ? 0.48 : 0.95, 1])
          bands.push([y0 + 0.6, capped ? y1 - 0.45 : y1, 1, capped ? 1 : y1 > 6 ? 0.85 : 1])
          if (capped) bands.push([y1 - 0.45, y1, 1, 0.6])
        } else bands.push([y0, y1, ground ? 0.6 : 0.9, capped ? 0.62 : 0.95])
        const damp = kind === 'tomb' ? 0.3 : 0.15
        for (const [lo, hi, cl, ch] of bands) {
          const points = [[a[0], lo, a[1]], [b[0], lo, b[1]], [b[0], hi, b[1]], [a[0], hi, a[1]]]
          const tints = points.map(([x, py, z], c) => tint([1, 1, 1], x + py * 0.3, z + py * 0.4, c < 2 ? cl : ch, damp))
          s.quad(points, normal, metres, tints, 'wall')
        }
      }
    }
  }
  for (const [material, { s }] of sinks) group.add(s.mesh(material))
}

// The burial mound behind the cliff and the land around the graveyard wall.
function scenery(group, map, mats) {
  const { width: W, depth: D } = map
  const half = W / 2, south = map.cells ? map.cells.z0 + map.cells.d : D / 2, cliff = 4
  const bump = noise2(77)
  const height = (x, z) => {
    const fbm = bump(x * 0.05, z * 0.05) * 4 + bump(x * 0.13 + 7, z * 0.13) * 1.6
    const outside = Math.max(0, Math.abs(x) - half, z - south)
    // Outside the wall the land rises gently into wooded hills.
    const land = Math.max(0, outside - 6) * 0.22 + fbm * Math.min(1, outside / 10) - 0.05
    if (z > cliff) return land
    // The burial mound sits on the tomb, flush with the cliff top at z = 4.
    const into = cliff - z
    const mound = 9 + Math.min(1, into / 3) * (13 * Math.exp(-((x / 38) ** 2) - (((z + 30) / 44) ** 2)) + fbm + 1.5)
    return Math.max(land, mound - Math.max(0, Math.abs(x) - half) * 0.45)
  }
  const step = 2, span = 112
  const position = [], color = [], index = [], uv = []
  const cols = span * 2 / step + 1
  for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) {
    const x = -span + i * step, z = -span + j * step
    const y = height(x, z)
    position.push(x, y, z)
    uv.push(x / 6, -z / 6)
    const v = 0.55 + bump(x * 0.3, z * 0.3) * 0.35
    color.push(v * 0.92, v * 0.9, v * 0.8)
  }
  for (let j = 0; j + 1 < cols; j++) for (let i = 0; i + 1 < cols; i++) {
    const x = -span + i * step, z = -span + j * step
    // Leave a hole over the playable graveyard; its cells draw their own floor.
    if (x >= -half && x + step <= half && z >= cliff && z + step <= south) continue
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1
    index.push(a, c, b, b, c, d)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const land = new T.Mesh(g, mats.hill)
  land.receiveShadow = land.castShadow = true
  group.add(land)
  // Close the gaps between the playable edge and land that rises beyond it.
  const skirt = sink()
  const edge = (x0, z0, x1, z1, n) => {
    const h0 = height(x0, z0), h1 = height(x1, z1)
    if (Math.max(h0, h1) < 0.02) return
    const shade = [[0.6, 0.6, 0.6], [0.6, 0.6, 0.6], [1, 1, 1], [1, 1, 1]]
    skirt.quad([[x0, -0.1, z0], [x1, -0.1, z1], [x1, h1, z1], [x0, h0, z0]], n, 5, shade, 'wall')
  }
  for (let z = cliff; z < south; z += step) {
    edge(-half, z, -half, z + step, [1, 0, 0])
    edge(half, z, half, z + step, [-1, 0, 0])
  }
  for (let x = -half; x < half; x += step) edge(x, south, x + step, south, [0, 0, -1])
  group.add(skirt.mesh(mats.rock))
  return height
}

function sky(group, moonDir) {
  const pixels = new Uint8Array(256 * 256)
  const random = seeded(4471)
  for (let i = 0; i < pixels.length; i++) pixels[i] = random() * 255
  const field = new T.DataTexture(pixels, 256, 256, T.RedFormat)
  field.wrapS = field.wrapT = T.RepeatWrapping
  field.magFilter = T.LinearFilter
  field.minFilter = T.LinearMipmapLinearFilter
  field.generateMipmaps = true
  field.needsUpdate = true
  const material = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: {
      field: { value: field }, moonDir: { value: moonDir }, time: { value: 0 }, blood: { value: 0 },
      haze: { value: new T.Color(0x10151d) },
    },
    vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform sampler2D field;
      uniform vec3 moonDir,haze;
      uniform float time,blood;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float clouds(vec2 p){
        return texture2D(field,p).r*.5+texture2D(field,p*2.3).r*.28+texture2D(field,p*5.1).r*.15+texture2D(field,p*11.).r*.07;
      }
      void main(){
        vec3 dir=normalize(direction);
        float t=max(dir.y,0.);
        vec3 zenith=mix(vec3(.0012,.0018,.004),vec3(.006,.0004,.0003),blood);
        vec3 horizon=mix(haze,vec3(.05,.006,.004),blood);
        vec3 col=mix(horizon,zenith,sqrt(t));
        vec2 grid=vec2(atan(dir.z,dir.x)*160.,asin(clamp(dir.y,-1.,1.))*160.);
        vec2 cell=floor(grid);
        float h=hash(cell);
        float star=step(.9965,h)*smoothstep(.5,.1,length(fract(grid)-.5))*(.5+.5*sin(time*(1.+h*3.)+h*40.));
        col+=vec3(.8,.85,1.)*star*smoothstep(.05,.3,t)*.6;
        float m=dot(dir,moonDir);
        vec3 moon=mix(vec3(1.,.95,.82),vec3(1.,.12,.04),blood);
        vec2 face=(dir-moonDir*m).xy*90.;
        float craters=texture2D(field,face*.08+.3).r*.35+texture2D(field,face*.2).r*.15;
        col+=moon*smoothstep(.99955,.99975,m)*(.75-craters*.6);
        col+=moon*(pow(max(m,0.),900.)*.5+pow(max(m,0.),60.)*.05+pow(max(m,0.),8.)*.015);
        vec2 uv=dir.xz/(t+.12)*.05+time*vec2(.0024,.0008);
        float n=clouds(uv);
        float cover=smoothstep(.46,.74,n)*smoothstep(0.,.22,t);
        vec3 cloud=mix(vec3(.008,.01,.014),vec3(.03,.004,.003),blood)+moon*.05*pow(max(m,0.),6.)*(1.-n);
        col=mix(col,cloud,cover*.92);
        col=mix(horizon,col,smoothstep(-.03,.16,dir.y));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const dome = new T.Mesh(new T.BoxGeometry(1, 1, 1), material)
  dome.frustumCulled = false
  dome.renderOrder = 1000
  group.add(dome)
  return { material, dispose: () => field.dispose() }
}

// Teardrop flames and soft halos, one draw call each for every lamp.
function flames(group) {
  const material = (halo) => new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
    uniforms: { time: { value: 0 }, scale: { value: 400 } },
    vertexShader: `
      attribute float size;
      attribute float seed;
      attribute vec3 tint;
      uniform float time,scale;
      varying vec3 vTint;
      varying float vFlick;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float f=.84+.09*sin(time*13.+seed*7.)+.07*sin(time*23.7+seed*3.1);
        vFlick=f;
        vTint=tint;
        gl_PointSize=size*f*scale/max(.1,-mv.z);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: halo ? `
      varying vec3 vTint;
      varying float vFlick;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float d=dot(p,p);
        if(d>1.)discard;
        // Authored as display values: linearise, then encode like every other material.
        vec3 c=vTint*(exp(-d*4.)*.55+exp(-d*14.)*.5)*vFlick*(1.-d);
        gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` : `
      varying vec3 vTint;
      varying float vFlick;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        p.y=-p.y;
        float w=mix(.52,.16,smoothstep(-.7,1.,p.y));
        float d=length(vec2(p.x/w,(p.y+.32)/.8));
        float core=exp(-d*d*2.6);
        if(core<.01)discard;
        vec3 c=vTint*core*1.5+vec3(1.,.93,.75)*pow(core,4.)*1.2;
        gl_FragColor=vec4(pow(c*vFlick,vec3(2.2)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const make = (halo) => {
    const geometry = new T.BufferGeometry()
    const points = new T.Points(geometry, material(halo))
    points.frustumCulled = false
    points.renderOrder = 2
    group.add(points)
    return points
  }
  return { flame: make(false), halo: make(true) }
}

export function buildTomb(scene, map, renderer, { mobile = false } = {}) {
  const group = new T.Group()
  group.name = 'crypt'
  scene.add(group)
  const random = seeded(2024)
  const brick = bricks(), flag = flagstones(), dirt = soil(), stone = rockface()
  const mats = {
    brick: lambert({ map: brick.map, normalMap: brick.normalMap, color: 0xb8b0a2 }, 2),
    flag: new T.MeshPhongMaterial({ vertexColors: true, map: flag.map, normalMap: flag.normalMap, specular: 0x1c1a16, shininess: 22, color: 0xc8beac }),
    ceiling: lambert({ map: flag.map, normalMap: flag.normalMap, color: 0x6c665c }, 3),
    steps: lambert({ map: flag.map, normalMap: flag.normalMap, color: 0xa69d8c }, 2),
    masonry: lambert({ map: flag.map, normalMap: flag.normalMap, color: 0x968e80 }, 2.2),
    rock: lambert({ map: stone.map, normalMap: stone.normalMap, color: 0x9a9080 }, 5),
    rubble: lambert({ map: stone.map, normalMap: stone.normalMap, color: 0x80786a }, 3),
    ground: lambert({ map: dirt.map, color: 0xa49c88 }, 4),
    hill: lambert({ map: dirt.map, color: 0x6d6a5c }, 6),
  }
  mats.flag.userData.metres = 3
  for (const m of [mats.brick, mats.flag, mats.ceiling, mats.steps, mats.masonry, mats.rock, mats.rubble]) m.normalScale = new T.Vector2(1, 1)
  for (const m of Object.values(mats)) m.shadowSide = T.DoubleSide
  terrain(group, map, mats)
  scenery(group, map, mats)

  // Moon in the north-east, above the burial mound. Its shadow map is static.
  const moonDir = new T.Vector3(0.42, 0.5, -0.76).normalize()
  const moon = new T.DirectionalLight(0x9db2ff, 2.6)
  moon.position.copy(moonDir).multiplyScalar(150)
  moon.target.position.set(0, 0, 0)
  moon.castShadow = true
  moon.shadow.camera.layers.set(STATIC)
  const size = Math.min(renderer.capabilities.maxTextureSize, mobile ? 2048 : 4096)
  moon.shadow.mapSize.set(size, size)
  moon.updateMatrixWorld()
  moon.target.updateMatrixWorld()
  const cam = moon.shadow.camera
  cam.position.copy(moon.position)
  cam.lookAt(moon.target.position)
  cam.updateMatrixWorld()
  const inverse = cam.matrixWorldInverse
  // Cover the graveyard, both tomb levels below it and the mound that shades it.
  const box = new T.Box3()
  for (const x of [-48, 48]) for (const y of [-14, 32]) for (const z of [-102, 66]) {
    box.expandByPoint(new T.Vector3(x, y, z).applyMatrix4(inverse))
  }
  Object.assign(cam, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: -box.max.z - 5, far: -box.min.z + 5 })
  cam.updateProjectionMatrix()
  moon.shadow.bias = -0.0004
  moon.shadow.normalBias = 0.06
  moon.shadow.autoUpdate = false
  moon.shadow.needsUpdate = true
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const dome = new T.HemisphereLight(0x3a4a6e, 0x16120c, 1.2)
  group.add(moon, moon.target, dome)
  const fogOut = new T.Color(0x10151d), fogIn = new T.Color(0x040405), fogRed = new T.Color(0x1d0706)
  scene.fog = new T.FogExp2(fogOut.clone(), 0.02)
  scene.background = fogOut.clone()
  const heavens = sky(group, moonDir)

  // Static props, then everything static joins the moon's shadow layer.
  const b = builder(group)
  const dynamic = furnish({ group, map, b, random, mats, mobile })
  b.finish()
  group.traverse(o => { if (o.isMesh) o.layers.enable(STATIC) })
  // Lamps that are part of the dynamic dressing still cast nothing.
  for (const o of dynamic.movers) o.traverse(c => c.layers.disable(STATIC))

  // Flames and halos for every lamp plus drifting ghost fires in the graveyard.
  const lamps = [...map.lamps, ...dynamic.extraLamps].map((l, i) => {
    const [color, power, flame, halo] = LAMP[l.kind]
    return { ...l, i, color: new T.Color(color), base: new T.Color(color), power, flame, halo, on: 1, target: 1 }
  })
  const wisps = Array.from({ length: mobile ? 5 : 9 }, (_, i) => ({
    x: -28 + random() * 56, z: 10 + random() * 46, y: 0.8, phase: random() * 10, speed: 0.3 + random() * 0.4,
    home: [-28 + random() * 56, 10 + random() * 46],
  }))
  const fire = flames(group)
  const total = lamps.length + wisps.length
  const attrs = {}
  for (const points of [fire.flame, fire.halo]) {
    const g = points.geometry
    const pos = new T.Float32BufferAttribute(new Float32Array(total * 3), 3)
    const tint = new T.Float32BufferAttribute(new Float32Array(total * 3), 3)
    const sizeAttr = new T.Float32BufferAttribute(new Float32Array(total), 1)
    const seed = new T.Float32BufferAttribute(Float32Array.from({ length: total }, () => random() * 10), 1)
    g.setAttribute('position', pos)
    g.setAttribute('tint', tint)
    g.setAttribute('size', sizeAttr)
    g.setAttribute('seed', seed)
    attrs[points === fire.flame ? 'flame' : 'halo'] = { pos, tint, size: sizeAttr }
  }
  for (const l of lamps) {
    for (const key of ['flame', 'halo']) attrs[key].pos.setXYZ(l.i, l.x, l.y + (key === 'flame' ? l.flame * 0.35 : 0), l.z)
  }

  // A pool of point lights follows the nearest lamps.
  const pool = Array.from({ length: mobile ? 4 : 7 }, () => {
    const light = new T.PointLight(0xff9040, 0, 9.5, 1.7)
    group.add(light)
    return { light, lamp: null }
  })
  const camPos = new T.Vector3()
  let blood = 0, ghost = 0, depth = 0
  function setLamp(i, on) { lamps[i].target = on ? 1 : 0 }
  function update(dt, clock, view = {}) {
    const { camera, awake = false, undead = false, snap = false, calm = false } = view
    if (camera) camPos.copy(camera.position)
    const wantBlood = awake && !calm ? 1 : 0
    blood = snap || calm ? wantBlood : T.MathUtils.damp(blood, wantBlood, 0.8, dt)
    ghost = snap || calm ? wantBlood : T.MathUtils.damp(ghost, wantBlood, 2.2, dt)
    heavens.material.uniforms.time.value = clock
    heavens.material.uniforms.blood.value = blood
    fire.flame.material.uniforms.time.value = fire.halo.material.uniforms.time.value = clock
    const scale = renderer.domElement.height / (2 * Math.tan(T.MathUtils.degToRad((camera?.fov ?? 70) / 2)))
    fire.flame.material.uniforms.scale.value = fire.halo.material.uniforms.scale.value = scale
    // Fog and ambient follow the camera underground (and deeper into B2).
    const under = T.MathUtils.clamp((-camPos.y - 0.3) / 2.2, 0, 1)
    const deep = T.MathUtils.clamp((-camPos.y - 7.5) / 3.5, 0, 1)
    depth = snap ? under : T.MathUtils.damp(depth, under, 3, dt)
    scene.fog.color.copy(fogOut).lerp(fogIn, depth).lerp(fogRed, blood * (1 - depth) * 0.6)
    if (deep > 0.01) scene.fog.color.lerp(new T.Color(calm ? 0x100d0a : 0x040706), deep * 0.85)
    if (undead) scene.fog.color.lerp(new T.Color(0x220806), 0.6)
    scene.fog.density = calm
      ? T.MathUtils.lerp(0.014, 0.032, depth)
      : T.MathUtils.lerp(0.02, 0.055 + deep * 0.01, depth) * (undead ? 0.7 : 1)
    scene.background.copy(scene.fog.color)
    dome.intensity = (T.MathUtils.lerp(1.5, calm ? 0.55 : 0.22 + deep * 0.08, depth) + (undead ? 1.6 : 0)) * (1 - blood * 0.15)
    dome.color.setHex(undead ? 0x7a3a34 : calm && deep > 0.5 ? 0x5c4734 : deep > 0.5 ? 0x3a5248 : 0x3a4a6e)
    moon.intensity = 2.6 * (1 - blood * 0.3)
    moon.color.setHex(0x9db2ff).lerp(new T.Color(0xff5a40), blood * 0.7)
    // Lamp flames: on or out, ghostly green once the king is awake.
    for (const l of lamps) {
      l.on = T.MathUtils.damp(l.on, l.target, l.target ? 3 : 9, dt)
      const tomb = l.y < -1
      l.color.copy(l.base)
      if (tomb) l.color.lerp(GHOST, ghost * 0.85)
      const on = l.on
      attrs.flame.tint.setXYZ(l.i, l.color.r, l.color.g, l.color.b)
      attrs.halo.tint.setXYZ(l.i, l.color.r * 0.5, l.color.g * 0.5, l.color.b * 0.5)
      attrs.flame.size.setX(l.i, l.flame * on)
      attrs.halo.size.setX(l.i, l.halo * on)
    }
    wisps.forEach((w, k) => {
      const i = lamps.length + k
      w.phase += dt * w.speed
      const x = w.home[0] + Math.sin(w.phase * 0.7) * 3, z = w.home[1] + Math.cos(w.phase * 0.5) * 2.4
      const y = 0.7 + Math.sin(w.phase * 1.9) * 0.25
      const near = Math.hypot(x - camPos.x, z - camPos.z)
      // Ghost fires drift away from anyone who walks up to them.
      const fade = T.MathUtils.smoothstep(near, 3, 9) * (0.6 + 0.4 * Math.sin(w.phase * 3.1))
      attrs.flame.pos.setXYZ(i, x, y, z)
      attrs.halo.pos.setXYZ(i, x, y, z)
      attrs.flame.tint.setXYZ(i, 0.25, 0.85, 1)
      attrs.halo.tint.setXYZ(i, 0.08, 0.4, 0.5)
      attrs.flame.size.setX(i, 0.16 * fade)
      attrs.halo.size.setX(i, 1.3 * fade)
    })
    for (const key of ['flame', 'halo']) {
      attrs[key].tint.needsUpdate = attrs[key].size.needsUpdate = attrs[key].pos.needsUpdate = true
    }
    // Nearest lit lamps get the real lights. The last ones fade by rank.
    const ranked = lamps.filter(l => l.on > 0.02 && l.power)
      .map(l => ({ l, d: Math.hypot(l.x - camPos.x, (l.y - camPos.y) * 1.5, l.z - camPos.z) }))
      .sort((a, c) => a.d - c.d).slice(0, pool.length + 1)
    const edge = ranked[pool.length]?.d ?? Infinity
    pool.forEach((slot, n) => {
      const entry = ranked[n]
      if (!entry || entry.d > 26) {
        slot.light.intensity = 0
        return
      }
      const { l, d } = entry
      const flicker = 0.86 + 0.08 * Math.sin(clock * 11 + l.i * 1.7) + 0.06 * Math.sin(clock * 27.3 + l.i)
      const fade = Math.min(1, (edge - d) / 3) * T.MathUtils.smoothstep(26 - d, 0, 6)
      slot.light.position.set(l.x, l.y + 0.15, l.z)
      slot.light.color.copy(l.color)
      slot.light.intensity = l.power * l.on * (l.kind === 'worklight' ? 1 : flicker) * fade
      slot.light.distance = l.kind === 'worklight' ? 18 : l.kind === 'big' ? 12 : 9.5
    })
  }
  return {
    update, setLamp, lamps, ...dynamic,
    dispose() {
      scene.remove(group)
      scene.fog = null
      scene.background = null
      moon.shadow.dispose()
      heavens.dispose()
      group.traverse(child => {
        child.geometry?.dispose()
        if (child.material) {
          for (const prop of Object.values(child.material)) if (prop?.isTexture) prop.dispose()
          child.material.dispose()
        }
      })
    },
  }
}
