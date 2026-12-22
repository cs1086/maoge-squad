export const $ = id => document.getElementById(id)
export const pages = document.documentElement.hasAttribute('data-pages')
export const mapNames = { satellite:'天台', nerve:'神經毒霧', peng:'澎島', crypt:'屍王古墓' }
export const modeNames = { satellite:'爆破任務', nerve:'樣本撤離', peng:'潛艇逃脫', crypt:'喪屍模式' }
export const classes = { rifle:'突擊步槍', smg:'衝鋒槍', sniper:'狙擊步槍', pistol:'手槍', knife:'小刀', frag:'手榴彈', flash:'閃光彈', claw:'屍爪' }
export const safeText = value => String(value).replace(/[<>&"']/g,'')
export const isGun = type => ['rifle','smg','sniper','pistol'].includes(type)
// command.ttf is a 116 glyph subset of Noto Sans TC Black. Text that needs
// other characters uses the system CJK face throughout instead of mixing two
// weights inside one word.
const GLYPHS = new Set('中主人代任作備傷儲入利加動務勝匣南取台合哥單器回圖團地場大天失始存守定害容射對庫廳建彈待快戰戲房手技指撤擇擊操改攻效敗方暱更本械槍樣步武毒消爆狙率生破確神私移稱立競等經線編繼續號行衝裝觀設認貓軍輯返速連進遊選部配重量鋒開間隊離霧音')
const loose = c => c < '\u2e80' || c >= '\u3000' && c <= '\u303f' || c >= '\uff00'
export const branded = text => [...String(text)].every(c => loose(c) || GLYPHS.has(c))
const paths = {
  anchor:'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6v14M7 11h10M2 15q1 6 10 7 9-1 10-7m-20 4v-4l4 1m16 3v-4l-4 1',
  target:'M12 1v6m0 10v6M1 12h6m10 0h6M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0m8 0h2',
  gun:'M1 9h4l2-1h2V6h4v2h5v2h5v1h-8l1 4-3 1-1-4H9l-1 5H5l1-6-5 2z',
  book:'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
  rank:'M12 1l3 5 5 1-4 4 .8 4.8-4.8-2.4-4.8 2.4L8 11 4 7l5-1zM2 14l10 5 10-5v3l-10 6-10-6z',
  pen:'M3 16L16 3l5 5L8 21H3zM13 6l5 5',
  sound:'M2 9h4l6-5v16l-6-5H2zM16 8q4 4 0 8m3-11q7 7 0 14',
  muted:'M2 9h4l6-5v16l-6-5H2zM16 9l6 6m-6 0 6-6',
  gear:'M10 2h4l.7 2.3 2 .9 2.2-1.1 2.9 3-1.2 2.2.8 2 2.1.6v3.6l-2.3.7-.9 2 1.1 2.3-2.9 2.8-2.2-1.1-2 .8-.6 2.3h-4l-.7-2.4-2-.8-2.2 1.1-2.9-2.9 1.2-2.2-.8-2-2.3-.6V12l2.4-.8.8-2L2 7l3-3 2.3 1.2 2-.9zM8 13.5a4 4 0 1 1 8 0 4 4 0 1 1-8 0',
  map:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17',
  people:'M8 4a4 4 0 1 1 0 8 4 4 0 1 1 0-8M1 21v-2q0-5 7-5t7 5v2m1-17a4 4 0 0 1 0 8m2 2q5 1 5 5v2',
  bomb:'M14 7a8 8 0 1 1-4-1l4-4 4 4zM17 3l2-2m2 4h2M6 14q0-3 3-4',
  sample:'M8 3h8M9 3v6L3 19q-1 2 2 2h14q3 0 2-2L15 9V3M7 14h10',
  check:'M4 12l5 5L20 6',
  fast:'M2 4h5l7 8-7 8H2l7-8zm9 0h5l7 8-7 8h-5l7-8z',
  plus:'M12 3v18M3 12h18',join:'M13 3h8v18h-8M2 12h14m-6-6 6 6-6 6',
  arrow:'M8 4l8 8-8 8', signal:'M2 16h3v6H2zm6-4h3v10H8zm6-5h3v15h-3zm6-5h3v20h-3z',
  health:'M8 2h8v6h6v8h-6v6H8v-6H2V8h6z', close:'M4 4l16 16M4 20L20 4',
  copy:'M3 15V3h12v4M8 8h13v13H8z',
  skull:'M12 2C6.5 2 3 5.8 3 10.5c0 2.8 1.3 4.6 3 5.8V20h3v-2h2v2h2v-2h2v2h3v-3.7c1.7-1.2 3-3 3-5.8C21 5.8 17.5 2 12 2zM8.5 9.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 13.5l1.2 2.3h-2.4z',
  heli:'M2 6h20M12 6v3M4 12q0-3 4-3h7q5 0 6 4l1 3h-4l-1 2H7q-3 0-3-3zM14 10v3h4M7 20h11M9 18v2m7-2v2',
  play:'M6 3.5l14 8.5-14 8.5z',
  exit:'M10 3H3v18h7M15 7l5 5-5 5m5-5H8',
  eye:'M1 12q4-7 11-7t11 7q-4 7-11 7T1 12zm11-3.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  bell:'M5 17V11a7 7 0 0 1 14 0v6l2 2H3zM12 4V2m-2.5 19a2.5 2.5 0 0 0 5 0',
  seal:'M6 2h12v20H6zM9 6h6M9 10h6M12 6v12m-3 0h6',
  pearl:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7.5 11A4.5 4.5 0 0 1 12 6.5',
  key:'M8 15a5 5 0 1 1 3.5-1.5L21 23m-4-4 2-2m-5-1 2-2',
  display:'M2 4h20v13H2zM8 21h8m-4-4v4',
  mouse:'M12 2a6 6 0 0 0-6 6v8a6 6 0 0 0 12 0V8a6 6 0 0 0-6-6zm0 4v4',
  shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z',
  clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 5v5l3.5 3.5',
}
const solid = new Set(['rank','fast','signal','health','gun','skull','play'])
export function icon(key){
  const fill = solid.has(key)
  return '<svg aria-hidden="true" viewBox="'+(key==='gear'?'-2 -1 28 29':'0 0 24 24')+'" fill="'+(fill?'currentColor':'none')+'" stroke="'+(fill?'none':'currentColor')+'" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[key]+'"/></svg>'
}
const outlines = {
  knife:'M9 25l35-10h48V9h6v6h48l5 5v8l-5 5H98v7h-6v-7H48L28 31z M41 22h44v3H32z M108 19h4v10h-4z M124 19h4v10h-4z M140 19h4v10h-4z',
  frag:'M68 4h26l11 24-4 2-10-20H80v5q13 2 13 16 0 18-15 18T62 31q0-13 11-16v-5h-5zM66 25h23v3H66zm0 10h23v3H66zM75 18h4v27h-4z',
  flash:'M63 8l9-6h21l11 19-4 3L90 8H78v6h13v34H63V14h9v-4zM68 20h6v6h-6zm11 0h6v6h-6zM68 34h6v6h-6zm11 0h6v6h-6z',
  rifle:'M2 25h5v1h21v-6h2v-5h2v8h3v-2h42v-3h9v-3h-2v-3h-5V8h9v1h11V8h3v8H92v2h20v-2h4v5h11v2h17l8-4h6v23h-4l-15-12h-14v-2h-15l-5 16h-9l4-11H86l-4 15-12-3 6-16H35v-1H7v2H2z M87 27v4h11v-4h-5v3h-2v-3z M40 23h31v1H40z',
  smg:'M7 24h14v-3h16v-3h3v3h29v-3h4v-7h12v7h17v-3h3v7h9v2h29l10-5h4v23h-4l-13-13h-26v2h-12l-1 13H90l2-10H77l-3 15-10-1 3-18H45l-4 12h-6l1-13H22v-1H7zM78 28v4h13v-4h-5v3h-2v-3z',
  sniper:'M1 21h13v2h42v-3h12v2h6v-3h10v-5H73v2h-9V6h9v2h17V4h6v4h12V5h6v11h-6v-2h-6v5h12v3h21v-3h23v21h-5l-18-10h-18l-3 12h-7l1-9H96v-4h-3v10H82V29H51v-3H14v1H1zM88 14v5h10v-5zM99 28v3h9v-3z',
  pistol:'M51 9h5v3h39V9h4v3h4v8h-5l8 24H90l-4-12H71v-9H49V12h2zM74 23v6h11v-6h-5v4h-2v-4z',
  claw:'M40 44l10-30 6 2-7 24 10-28 6 2-8 27 12-26 6 3-10 25 14-21 5 4-14 22q-4 6-12 6H52q-8 0-12-9zM46 46l-6 4 2-8z'
}
export const weaponArt = key => '<svg class="weapon" aria-hidden="true" viewBox="0 0 160 52"><path fill-rule="evenodd" fill="currentColor" d="'+outlines[key]+'"/></svg>'

// Crosshair options shared by the HUD and the settings preview.
export const crosshairs = { cross:'十字', dot:'圓點', circle:'圓環', combo:'十字＋點' }
export const crosshairColors = ['#eeffeb','#6dff8e','#ffe14d','#5ff0ff','#ff6bd6']
// Draws around the canvas origin. gap is the spread in px; outline keeps it
// legible over bright and dark scenes without a costly shadow blur.
export function drawCrosshair(ctx, style, color, gap, scale=1){
  const arm=7*scale, w=1.75*scale
  const lines=()=>{
    ctx.beginPath()
    ctx.moveTo(gap,0);ctx.lineTo(gap+arm,0)
    ctx.moveTo(-gap,0);ctx.lineTo(-gap-arm,0)
    ctx.moveTo(0,gap);ctx.lineTo(0,gap+arm)
    ctx.moveTo(0,-gap);ctx.lineTo(0,-gap-arm)
  }
  const ring=()=>{ctx.beginPath();ctx.arc(0,0,gap+4*scale,0,Math.PI*2)}
  const dot=r=>{ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2)}
  ctx.lineCap='butt'
  const paint=shape=>{
    shape()
    ctx.strokeStyle='#000000a6';ctx.lineWidth=w+2;ctx.stroke()
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke()
  }
  if(style==='cross'||style==='combo')paint(lines)
  if(style==='circle')paint(ring)
  if(style==='dot'||style==='combo'||style==='circle'){
    const r=(style==='dot'?2.1:1.4)*scale
    dot(r+1);ctx.fillStyle='#000000a6';ctx.fill()
    dot(r);ctx.fillStyle=color;ctx.fill()
  }
}
