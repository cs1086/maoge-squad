import { icon } from './ui.js'

const drawings = {
  pause: 'M7 5h3v14H7zm7 0h3v14h-3z',
  scores: 'M3 4h18v16H3zM3 9h18M3 14.5h18M15 4v16',
  fire: 'M9.5 9.6c0-3.1 1-5.4 2.5-7.1 1.5 1.7 2.5 4 2.5 7.1V17h-5zM8.4 17h7.2v4.5H8.4zM9.5 10.6h5',
  jump: 'M4 12l8-9 8 9m-8-9v14M4 21h16',
  crouch: 'M15 5a2.4 2.4 0 1 1 4.8 0 2.4 2.4 0 1 1-4.8 0M4 14l5-6 4 1 2 4h6M12 9l-4 6 8 1 2 5M9 15l-1 5H2',
  reload: 'M3 11a9 9 0 1 1 3 8M3 5v6h6',
  slot: 'M3 8h18l-5-5M21 16H3l5 5',
  use: 'M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7l-2 6H9L3 12q-1-3 2-2z',
}
const labels = {
  scores: '按住查看戰績', pause: '選單', fire: '射擊或切換觀戰', aim: '瞄準',
  jump: '跳躍', crouch: '蹲下', reload: '換彈', slot: '切換武器', use: '按住互動',
}
const held = { jump:'Space', reload:'KeyR', use:'KeyE', scores:'Tab' }
const movement = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']

function control(name) {
  const glyph = name === 'aim' ? icon('target') :
    `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${name === 'pause' ? 'currentColor' : 'none'}"
          stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round">
       <path d="${drawings[name]}"/>
     </svg>`
  const toggle = name === 'aim' || name === 'crouch' ? 'aria-pressed="false"' : ''
  return `<button type="button" tabindex="-1" data-control="${name}" ${toggle}
      aria-label="${labels[name]}">${glyph}${name === 'use' ? '<span>互動</span>' : ''}</button>`
}

export function attachTouch({ root, keys, turn, fire, aim, slot, pause, cycle }) {
  const pad = document.createElement('div')
  pad.id = 'touchpad'
  pad.innerHTML = `
    <div class="move-base" data-control="move" aria-label="移動，推到底疾跑">
      <i>${icon('fast')}</i><span></span>
    </div>
    <div class="touch-menu">${control('scores')}${control('pause')}</div>
    <div class="touch-actions">${Object.keys(labels).slice(2).map(control).join('')}</div>`
  root.appendChild(pad)
  const stick = pad.querySelector('.move-base')
  const knob = stick.querySelector('span')
  const pointers = new Map()
  const owned = new Set()
  const timers = new Map()

  function key(code, active) {
    if (active) {
      keys.add(code)
      owned.add(code)
    } else if (owned.delete(code)) keys.delete(code)
  }

  // Independent pointer captures allow moving, turning, and holding an action
  // concurrently. Swipes that start on the trigger continue to steer the view.
  function steer(p, x, y) {
    const dx = x - p.x, dy = y - p.y
    const length = Math.hypot(dx, dy)
    const scale = Math.min(1, p.radius / (length || 1))
    knob.style.transform = `translate(${dx * scale}px,${dy * scale}px)`
    const threshold = Math.max(p.radius * 0.21, length * 0.38)
    key('KeyW', dy < -threshold)
    key('KeyS', dy > threshold)
    key('KeyA', dx < -threshold)
    key('KeyD', dx > threshold)
    const sprint = dy < -0.94 * p.radius && dy < -threshold && !keys.has('KeyC')
    key('ShiftLeft', sprint)
    stick.classList.toggle('sprint', sprint)
  }

  function down(e) {
    if (e.button !== 0) return
    e.preventDefault()
    const x = e.clientX, y = e.clientY
    const button = e.target.closest('[data-control]')
    const name = button?.dataset.control ||
      (x < pad.clientWidth * 0.40 && y > pad.clientHeight * 0.38 ? 'move' : 'look')
    if (name === 'pause') {
      clear()
      pause()
      return
    }
    if ([...pointers.values()].some(p => p.name === name)) return
    const p = { x, y, name, button, time: performance.now() }
    pointers.set(e.pointerId, p)
    pad.setPointerCapture(e.pointerId)
    if (name === 'move') {
      const rect = stick.getBoundingClientRect()
      p.radius = rect.width * 0.32
      if (button === stick) {
        p.x = rect.left + rect.width / 2
        p.y = rect.top + rect.height / 2
      } else {
        stick.style.transform = `translate(${x - rect.left - rect.width/2}px,${y - rect.top - rect.height/2}px)`
      }
      stick.classList.add('held')
      steer(p, x, y)
    } else if (name === 'aim' || name === 'crouch') {
      const enabled = button.getAttribute('aria-pressed') !== 'true'
      button.setAttribute('aria-pressed', String(enabled))
      if (name === 'aim') aim(enabled)
      else key('KeyC', enabled)
    } else if (button) {
      button.classList.add('held')
      if (name === 'fire') {
        cycle()
        fire(true)
      }
      if (name === 'slot') slot()
      if (held[name]) {
        clearTimeout(timers.get(name))
        key(held[name], true)
      }
    }
  }

  function move(e) {
    const p = pointers.get(e.pointerId)
    if (!p) return
    const x = e.clientX, y = e.clientY
    if (p.name === 'move') steer(p, x, y)
    if (p.name === 'look' || p.name === 'fire') {
      const gain = Math.min(4.4, Math.max(2.35, 1700 / pad.clientWidth + 0.9))
      turn((x - p.x) * gain, (y - p.y) * gain)
      p.x = x
      p.y = y
    }
  }

  function resetStick() {
    for (const code of movement) key(code, false)
    stick.classList.remove('held', 'sprint')
    stick.style.transform = knob.style.transform = ''
  }

  function up(e) {
    if (e.type === 'lostpointercapture' && e.target !== pad) return
    const p = pointers.get(e.pointerId)
    if (!p) return
    pointers.delete(e.pointerId)
    p.button?.classList.remove('held')
    if (p.name === 'move') resetStick()
    if (p.name === 'fire') fire(false)
    if (held[p.name]) {
      // Even a fast jump or reload tap should reach the next input packet.
      const remaining = 70 - (performance.now() - p.time)
      if (e.type === 'pointerup' && remaining > 0 && ['jump', 'reload'].includes(p.name)) {
        timers.set(p.name, setTimeout(() => key(held[p.name], false), remaining))
      } else key(held[p.name], false)
    }
  }

  function clear() {
    pointers.clear()
    for (const t of timers.values()) clearTimeout(t)
    timers.clear()
    for (const code of owned) key(code, false)
    resetStick()
    pad.querySelectorAll('.held').forEach(button => button.classList.remove('held'))
    pad.querySelectorAll('[aria-pressed]').forEach(button => button.setAttribute('aria-pressed', 'false'))
    fire(false)
    aim(false)
  }

  pad.addEventListener('pointerdown', down)
  pad.addEventListener('pointermove', move)
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(event, up)
  pad.addEventListener('contextmenu', e => e.preventDefault())
  window.addEventListener('blur', clear)
  window.addEventListener('orientationchange', clear)
  return {
    clear,
    dispose() {
      window.removeEventListener('blur', clear)
      window.removeEventListener('orientationchange', clear)
      clear()
      pad.remove()
    },
  }
}
