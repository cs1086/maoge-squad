import * as T from 'three'
import { canvas2d } from './batch.js'

// Procedural surfaces for 屍王古墓. Every texture tiles, and the masonry has
// a matching normal map so torch light grazing a wall shows the joints.
export const seeded = seed => () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296)
export const BRUSH = '"Kaiti TC","STKaiti","BiauKai","DFKai-SB","KaiTi","Songti TC",serif'

function texture(ctx, srgb = true) {
  const tex = new T.CanvasTexture(ctx.canvas)
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

// Draw a feature and its copies across the tile edges.
function tiled(size, x, y, reach, fn) {
  for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
    if (x + ox + reach < 0 || x + ox - reach > size || y + oy + reach < 0 || y + oy - reach > size) continue
    fn(x + ox, y + oy)
  }
}

function heights(ctx, size, blur = 1) {
  const data = ctx.getImageData(0, 0, size, size).data
  let h = new Float32Array(size * size)
  for (let i = 0; i < h.length; i++) h[i] = data[i * 4] / 255
  // Soften the edges into bevels with a wrapping box blur.
  for (let pass = 0; pass < blur; pass++) {
    const next = new Float32Array(h.length)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let sum = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        sum += h[((y + j + size) % size) * size + (x + i + size) % size]
      }
      next[y * size + x] = sum / 9
    }
    h = next
  }
  return h
}

function normals(h, size, strength) {
  const ctx = canvas2d(size, size), img = ctx.createImageData(size, size)
  const at = (x, y) => h[((y + size) % size) * size + (x + size) % size]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength
    const len = Math.hypot(dx, dy, 1), k = (y * size + x) * 4
    img.data[k] = (0.5 - 0.5 * dx / len) * 255
    img.data[k + 1] = (0.5 + 0.5 * dy / len) * 255
    img.data[k + 2] = (0.5 + 0.5 / len) * 255
    img.data[k + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return texture(ctx, false)
}

function grime(ctx, size, random, count, color, max) {
  for (let i = 0; i < count; i++) {
    const x = random() * size, y = random() * size, r = 4 + random() * max
    tiled(size, x, y, r, (px, py) => {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r)
      g.addColorStop(0, color)
      g.addColorStop(1, color.slice(0, 7) + '00')
      ctx.fillStyle = g
      ctx.fillRect(px - r, py - r, r * 2, r * 2)
    })
  }
}

function speckle(ctx, size, random, count, colors, scale = 2) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[i % colors.length]
    ctx.fillRect(random() * size, random() * size, 1 + random() * scale, 1 + random() * scale)
  }
}

// Grey tomb bricks in running bond, 0.5 m by 0.125 m. One tile is 2 m.
export function bricks(seed = 11) {
  const S = 512, random = seeded(seed)
  const color = canvas2d(S, S), relief = canvas2d(S, S)
  color.fillStyle = '#3b3833'
  color.fillRect(0, 0, S, S)
  relief.fillStyle = '#262626'
  relief.fillRect(0, 0, S, S)
  const rowH = 32, len = 128, per = S / len
  const tone = Array.from({ length: (S / rowH) * per }, () => [0.72 + random() * 0.4, random()])
  for (let row = 0; row < S / rowH; row++) {
    const off = row % 2 ? len / 2 : 0
    for (let n = -1; n <= per; n++) {
      const [shade, hue] = tone[row * per + ((n % per) + per) % per]
      const x = n * len + off, y = row * rowH
      const r = (78 + hue * 22) * shade, g = (80 + hue * 9) * shade, b = (82 - hue * 12) * shade
      color.fillStyle = 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'
      color.fillRect(x + 3, y + 3, len - 5, rowH - 5)
      relief.fillStyle = '#d0d0d0'
      relief.fillRect(x + 4, y + 4, len - 7, rowH - 7)
      // Worn corners and chips.
      if (hue > 0.6) {
        color.fillStyle = '#2c2a26'
        relief.fillStyle = '#5a5a5a'
        const cx = x + 4 + hue * (len - 20)
        color.fillRect(cx, y + 3, 9 + hue * 8, 5)
        relief.fillRect(cx, y + 3, 9 + hue * 8, 5)
      }
    }
  }
  speckle(color, S, random, 9000, ['#ffffff10', '#00000020', '#6b5d4a18'])
  grime(color, S, random, 60, '#14110d55', 44)
  grime(color, S, random, 26, '#2f3a2a40', 30)
  // Damp streaks running down from the joints.
  for (let i = 0; i < 40; i++) {
    const x = random() * S, y = random() * S, h = 30 + random() * 140
    tiled(S, x, y, h, (px, py) => {
      const g = color.createLinearGradient(px, py, px, py + h)
      g.addColorStop(0, '#120f0b50')
      g.addColorStop(1, '#120f0b00')
      color.fillStyle = g
      color.fillRect(px, py, 2 + random() * 5, h)
    })
  }
  return { map: texture(color), normalMap: normals(heights(relief, S, 1), S, 3.2) }
}

// Irregular paving slabs, 0.75 m rows. One tile is 3 m.
export function flagstones(seed = 23) {
  const S = 512, random = seeded(seed)
  const color = canvas2d(S, S), relief = canvas2d(S, S)
  color.fillStyle = '#26231e'
  color.fillRect(0, 0, S, S)
  relief.fillStyle = '#1e1e1e'
  relief.fillRect(0, 0, S, S)
  const rowH = 128
  for (let row = 0; row < 4; row++) {
    const cuts = [0]
    while (cuts.at(-1) < S - 150) cuts.push(cuts.at(-1) + 110 + random() * 110)
    cuts.push(S)
    const shift = random() * S, y = row * rowH
    for (let k = 0; k + 1 < cuts.length; k++) {
      const w = cuts[k + 1] - cuts[k], shade = 0.7 + random() * 0.45, warm = random()
      const r = (92 + warm * 18) * shade, g = (86 + warm * 8) * shade, b = (76 - warm * 6) * shade
      for (const ox of [0, -S]) {
        const x = (cuts[k] + shift) % S + ox
        color.fillStyle = 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')'
        color.fillRect(x + 4, y + 4, w - 7, rowH - 7)
        relief.fillStyle = '#c8c8c8'
        relief.fillRect(x + 5, y + 5, w - 9, rowH - 9)
        if (x + w > S) {
          color.fillRect(x - S + 4, y + 4, w - 7, rowH - 7)
          relief.fillRect(x - S + 5, y + 5, w - 9, rowH - 9)
        }
      }
    }
  }
  grime(color, S, random, 70, '#0e0c0960', 60)
  grime(color, S, random, 18, '#3a2d1d45', 50)
  speckle(color, S, random, 12000, ['#ffffff0c', '#00000022', '#8a7a6010'])
  // Hairline cracks.
  color.strokeStyle = '#0d0b0899'
  relief.strokeStyle = '#3a3a3a'
  for (let i = 0; i < 26; i++) {
    let x = random() * S, y = random() * S
    color.lineWidth = relief.lineWidth = 1 + random() * 1.4
    color.beginPath()
    relief.beginPath()
    color.moveTo(x, y)
    relief.moveTo(x, y)
    for (let j = 0; j < 6; j++) {
      x += (random() - 0.5) * 40
      y += (random() - 0.5) * 40
      color.lineTo(x, y)
      relief.lineTo(x, y)
    }
    color.stroke()
    relief.stroke()
  }
  return { map: texture(color), normalMap: normals(heights(relief, S, 1), S, 2.6) }
}

// Graveyard soil with dead grass, pebbles and scraps of paper money. 4 m.
export function soil(seed = 31) {
  const S = 512, random = seeded(seed)
  const color = canvas2d(S, S)
  color.fillStyle = '#2b261d'
  color.fillRect(0, 0, S, S)
  grime(color, S, random, 140, '#3b3426a0', 40)
  grime(color, S, random, 90, '#15120daa', 36)
  grime(color, S, random, 40, '#2f3a22a0', 46)
  speckle(color, S, random, 16000, ['#00000030', '#4a4234', '#1a1712', '#5c5440'], 2.4)
  for (let i = 0; i < 2600; i++) {
    const x = random() * S, y = random() * S, len = 4 + random() * 14, a = -Math.PI / 2 + (random() - 0.5) * 1.6
    tiled(S, x, y, len, (px, py) => {
      color.strokeStyle = ['#6d6447', '#4f4a33', '#857a55', '#3e4430'][i % 4]
      color.lineWidth = 0.8 + random() * 0.8
      color.beginPath()
      color.moveTo(px, py)
      color.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len)
      color.stroke()
    })
  }
  for (let i = 0; i < 160; i++) {
    const x = random() * S, y = random() * S, r = 1.5 + random() * 3.5
    tiled(S, x, y, r, (px, py) => {
      color.fillStyle = ['#59544a', '#3f3b33', '#6a6457'][i % 3]
      color.beginPath()
      color.ellipse(px, py, r, r * 0.7, random() * 3, 0, Math.PI * 2)
      color.fill()
    })
  }
  return { map: texture(color) }
}

// Wood grain for coffins, beams and the camp crates. 1.5 m.
export function woodgrain(seed = 41) {
  const S = 256, random = seeded(seed)
  const color = canvas2d(S, S)
  color.fillStyle = '#8a8a8a'
  color.fillRect(0, 0, S, S)
  for (let y = 0; y < S; y += 2) {
    const v = 120 + Math.sin(y * 0.09 + Math.sin(y * 0.023) * 3) * 28 + random() * 20
    color.fillStyle = 'rgb(' + (v | 0) + ',' + (v | 0) + ',' + (v | 0) + ')'
    color.fillRect(0, y, S, 2)
  }
  grime(color, S, random, 30, '#00000040', 26)
  speckle(color, S, random, 3000, ['#00000030', '#ffffff18'])
  return { map: texture(color) }
}

// Rough cave rock. 4 m.
export function rockface(seed = 53) {
  const S = 512, random = seeded(seed)
  const color = canvas2d(S, S), relief = canvas2d(S, S)
  color.fillStyle = '#3a352d'
  color.fillRect(0, 0, S, S)
  relief.fillStyle = '#808080'
  relief.fillRect(0, 0, S, S)
  for (let i = 0; i < 420; i++) {
    const x = random() * S, y = random() * S, r = 6 + random() * 46, v = random()
    tiled(S, x, y, r, (px, py) => {
      const g = relief.createRadialGradient(px, py, 0, px, py, r)
      const shade = v > 0.5 ? '255,255,255' : '0,0,0'
      g.addColorStop(0, 'rgba(' + shade + ',' + (0.18 + v * 0.12) + ')')
      g.addColorStop(1, 'rgba(' + shade + ',0)')
      relief.fillStyle = g
      relief.fillRect(px - r, py - r, r * 2, r * 2)
      const c = color.createRadialGradient(px, py, 0, px, py, r)
      c.addColorStop(0, v > 0.5 ? '#5a524440' : '#15120e50')
      c.addColorStop(1, '#00000000')
      color.fillStyle = c
      color.fillRect(px - r, py - r, r * 2, r * 2)
    })
  }
  // Strata.
  for (let y = 0; y < S; y += 18 + random() * 30) {
    color.fillStyle = random() > 0.5 ? '#0f0d0a30' : '#6b604c20'
    color.fillRect(0, y, S, 2 + random() * 6)
  }
  speckle(color, S, random, 14000, ['#00000030', '#ffffff10', '#6f664f20'], 2.5)
  grime(color, S, random, 30, '#2a3522a0', 34)
  return { map: texture(color), normalMap: normals(heights(relief, S, 2), S, 4) }
}

export function glowTexture(inner = 1, outer = 0) {
  const ctx = canvas2d(128, 128)
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,' + inner + ')')
  g.addColorStop(0.22, 'rgba(255,255,255,' + inner * 0.42 + ')')
  g.addColorStop(1, 'rgba(255,255,255,' + outer + ')')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new T.CanvasTexture(ctx.canvas)
  return tex
}

// One atlas for everything printed or carved: talismans, grave inscriptions,
// paper effigy faces and the warning written in blood.
export function inscriptions() {
  const S = 2048, ctx = canvas2d(S, S), random = seeded(97)
  const cells = new Map()
  let next = 0
  function cell(name, w, h, draw) {
    // Cells are 256 px units on a 8 x 8 grid. Tall cells must come last.
    if (next % 8 + w > 8) next = Math.ceil(next / 8) * 8
    const u = next % 8, v = Math.floor(next / 8)
    next += w
    ctx.save()
    ctx.translate(u * 256, v * 256)
    ctx.beginPath()
    ctx.rect(0, 0, w * 256, h * 256)
    ctx.clip()
    draw(w * 256, h * 256)
    ctx.restore()
    cells.set(name, [(u * 256 + 2) / S, 1 - (v * 256 + h * 256 - 2) / S, (w * 256 - 4) / S, (h * 256 - 4) / S])
  }
  const vertical = (text, x, y, size, color, gap = 1.06) => {
    ctx.fillStyle = color
    ctx.font = '700 ' + size + 'px ' + BRUSH
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    Array.from(text).forEach((c, i) => ctx.fillText(c, x, y + i * size * gap))
  }
  // Talismans: yellow paper, cinnabar brush strokes.
  for (const [i, text] of ['敕令鎮屍', '急急如律令', '鎮煞', '敕封'].entries()) {
    cell('talisman' + i, 1, 1, (w, h) => {
      ctx.fillStyle = '#d9b545'
      ctx.fillRect(w * 0.3, 0, w * 0.4, h)
      grime(ctx, 256, random, 10, '#8a6a2040', 30)
      ctx.strokeStyle = '#b3241a'
      ctx.lineWidth = 3
      ctx.strokeRect(w * 0.32, 6, w * 0.36, h - 12)
      const chars = Array.from(text)
      vertical(text, w / 2, 14, Math.min(40, (h - 30) / chars.length / 1.06), '#a5160f')
      ctx.strokeStyle = '#a5160f'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      for (let k = 0; k < 5; k++) ctx.lineTo(w * (0.4 + random() * 0.2), h * (0.72 + k * 0.05))
      ctx.stroke()
    })
  }
  // Grave steles: weathered stone with carved columns of text.
  const names = [['顯考', '陳公', '之墓'], ['林氏', '孺人', '之墓'], ['無名', '氏墓'], ['先妣', '黃氏', '之墓'], ['皇清', '王公', '之墓'], ['故', '李', '公墓']]
  names.forEach((cols, i) => cell('stele' + i, 1, 1, (w, h) => {
    ctx.fillStyle = '#7d786d'
    ctx.fillRect(0, 0, w, h)
    grime(ctx, 256, random, 40, '#3b3a3390', 40)
    grime(ctx, 256, random, 14, '#4b5a3a90', 36)
    speckle(ctx, 256, random, 3000, ['#00000030', '#ffffff20'])
    const size = 44
    cols.forEach((text, k) => {
      const x = w / 2 + (k - (cols.length - 1) / 2) * size * 1.25
      vertical(text, x + 1.5, 30 + 1.5, size, '#ffffff28')
      vertical(text, x, 30, size, i % 3 === 1 ? '#5e1b14' : '#1c1a16')
    })
  }))
  // A paper effigy's painted face and robe.
  cell('effigy', 1, 1, (w, h) => {
    ctx.fillStyle = '#efe8da'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#d43a2d'
    for (const x of [0.3, 0.7]) {
      ctx.beginPath()
      ctx.arc(w * x, h * 0.62, 26, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#121110'
    for (const x of [0.33, 0.67]) {
      ctx.beginPath()
      ctx.ellipse(w * x, h * 0.42, 22, 8, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillRect(w * x - 26, h * 0.3, 52, 5)
    }
    ctx.fillStyle = '#b81d1d'
    ctx.beginPath()
    ctx.ellipse(w / 2, h * 0.8, 14, 9, 0, 0, Math.PI * 2)
    ctx.fill()
  })
  cell('robe', 1, 1, (w, h) => {
    const colors = ['#3f6fb7', '#c9384b', '#2f8f6b', '#d8a23c']
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = colors[(y / 32) % 4]
      ctx.fillRect(0, y, w, 32)
      ctx.fillStyle = '#f3e7c8'
      for (let x = 8; x < w; x += 28) ctx.fillRect(x, y + 12, 10, 8)
    }
  })
  cell('blood', 4, 1, (w, h) => {
    ctx.fillStyle = '#8d0a07'
    ctx.font = '900 190px ' + BRUSH
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('擅入者死', w / 2, h / 2 - 10)
    for (let i = 0; i < 26; i++) {
      const x = 80 + random() * (w - 160), y = h * 0.55 + random() * 40, l = 20 + random() * 70
      ctx.fillRect(x, y, 3 + random() * 4, l)
      ctx.beginPath()
      ctx.arc(x + 3, y + l, 4, 0, Math.PI * 2)
      ctx.fill()
    }
  })
  cell('plaque', 2, 1, (w, h) => {
    ctx.fillStyle = '#26211c'
    ctx.fillRect(0, 0, w, h)
    grime(ctx, 512, random, 30, '#00000070', 40)
    ctx.strokeStyle = '#8b6b2e'
    ctx.lineWidth = 10
    ctx.strokeRect(14, 14, w - 28, h - 28)
    ctx.fillStyle = '#b8913f'
    ctx.font = '900 150px ' + BRUSH
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('陰陽界', w / 2, h / 2 + 6)
  })
  cell('mural', 4, 1, (w, h) => {
    ctx.fillStyle = '#6b5a45'
    ctx.fillRect(0, 0, w, h)
    grime(ctx, 1024, random, 80, '#2a201690', 60)
    // A faded funeral procession: hooded figures, a palanquin and banners.
    for (let i = 0; i < 14; i++) {
      const x = 40 + i * 70, y = 70 + (i % 2) * 8
      ctx.fillStyle = ['#8e2f22c0', '#2d3a4ac0', '#d8c9a0b0', '#3d2b20c0'][i % 4]
      ctx.beginPath()
      ctx.moveTo(x, y + 150)
      ctx.lineTo(x + 18, y + 40)
      ctx.lineTo(x + 36, y + 150)
      ctx.fill()
      ctx.fillStyle = '#e6d9bcb0'
      ctx.beginPath()
      ctx.arc(x + 18, y + 30, 13, 0, Math.PI * 2)
      ctx.fill()
      if (i % 3 === 0) {
        ctx.fillStyle = '#efe6d0c0'
        ctx.fillRect(x + 30, y - 20, 5, 120)
        ctx.fillRect(x + 35, y - 20, 22, 60)
      }
    }
    ctx.fillStyle = '#2b1d16c0'
    ctx.fillRect(560, 90, 150, 90)
    ctx.fillStyle = '#9b2a1dc0'
    ctx.fillRect(570, 70, 130, 24)
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = random() > 0.5 ? '#00000040' : '#c9b48a30'
      ctx.fillRect(random() * w, random() * h, 2 + random() * 10, 1 + random() * 3)
    }
  })
  cell('lantern', 1, 1, (w, h) => {
    ctx.fillStyle = '#f2ead8'
    ctx.fillRect(0, 0, w, h)
    vertical('奠', w / 2, h * 0.28, 120, '#181412')
  })
  cell('pad', 2, 2, (w, h) => {
    ctx.fillStyle = '#00000000'
    ctx.clearRect(0, 0, w, h)
    ctx.strokeStyle = '#f2f0e6'
    ctx.lineWidth = 22
    ctx.beginPath()
    ctx.arc(w / 2, h / 2, w / 2 - 20, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#f2f0e6'
    ctx.fillRect(w * 0.33, h * 0.27, 40, h * 0.46)
    ctx.fillRect(w * 0.67 - 40, h * 0.27, 40, h * 0.46)
    ctx.fillRect(w * 0.33, h * 0.47, w * 0.34, 34)
  })
  const map = new T.CanvasTexture(ctx.canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return { map, cells }
}
