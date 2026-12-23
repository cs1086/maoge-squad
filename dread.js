import { mixer } from './audio.js'

// Horror sound design for 屍王古墓, synthesised like the rest of the game:
// a tomb reverb, wind and drone beds, a chase drum, and one-shot voices for
// whispers, stingers, screams, the suona, bells, knocks and the undead.
let bus = null
const clamp = (n, a = -1, b = 1) => Math.max(a, Math.min(b, n))

function impulse(ctx, seconds, decay) {
  const length = Math.floor(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay)
  }
  return buffer
}

function setup() {
  const m = mixer()
  if (!m) return null
  if (bus?.ctx === m.ctx) return bus
  const { ctx, master, noise } = m
  const out = ctx.createGain()
  out.connect(master)
  const convolver = ctx.createConvolver()
  convolver.buffer = impulse(ctx, 3.2, 2.4)
  const wet = ctx.createGain()
  wet.gain.value = 0.5
  convolver.connect(wet).connect(out)
  const curve = new Float32Array(1024)
  for (let i = 0; i < curve.length; i++) {
    const x = i / 512 - 1
    curve[i] = Math.tanh(x * 4)
  }
  bus = { ctx, out, convolver, wet, noise, curve, loops: null, beat: 0 }
  return bus
}

// A voice: gain -> pan -> dry out and reverb send.
function voice(level, pan = 0, reverb = 0.4, delay = 0) {
  const b = setup()
  if (!b || level <= 0.002) return null
  const { ctx } = b
  const gain = ctx.createGain(), stereo = ctx.createStereoPanner(), send = ctx.createGain()
  gain.gain.value = level
  stereo.pan.value = clamp(pan)
  send.gain.value = reverb
  gain.connect(stereo)
  stereo.connect(b.out)
  stereo.connect(send).connect(b.convolver)
  return { b, ctx, gain, t: ctx.currentTime + delay }
}

function noiseSource(v, start, duration, rate = 1) {
  const src = v.ctx.createBufferSource()
  src.buffer = v.b.noise
  src.loop = true
  src.playbackRate.value = rate
  src.start(start, Math.random() * 0.9)
  src.stop(start + duration + 0.05)
  return src
}

function envelope(param, start, attack, peak, hold, release) {
  param.setValueAtTime(0.0001, start)
  param.linearRampToValueAtTime(peak, start + attack)
  param.setValueAtTime(peak, start + attack + hold)
  param.exponentialRampToValueAtTime(0.0001, start + attack + hold + release)
}

function tone(v, type, freq, start, duration, peak, to = freq, attack = 0.01) {
  const osc = v.ctx.createOscillator(), g = v.ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration)
  envelope(g.gain, start, attack, peak, duration * 0.3, duration * 0.7)
  osc.connect(g).connect(v.gain)
  osc.start(start)
  osc.stop(start + attack + duration + 0.05)
  return osc
}

function filtered(v, type, freq, q, start, duration, peak, sweep, attack = 0.005) {
  const src = noiseSource(v, start, attack + duration)
  const f = v.ctx.createBiquadFilter(), g = v.ctx.createGain()
  f.type = type
  f.frequency.setValueAtTime(freq, start)
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, start + duration)
  f.Q.value = q
  envelope(g.gain, start, attack, peak, duration * 0.2, duration * 0.8)
  src.connect(f).connect(g).connect(v.gain)
  return { src, f, g }
}

export const sounds = {
  whisper(level = 0.5, pan = 0) {
    const v = voice(level, pan, 0.8)
    if (!v) return
    for (let i = 0; i < 9; i++) {
      const start = v.t + i * (0.14 + Math.random() * 0.1)
      const { f } = filtered(v, 'bandpass', 900 + Math.random() * 1800, 4 + Math.random() * 4, start, 0.12 + Math.random() * 0.18, 0.5)
      f.frequency.linearRampToValueAtTime(700 + Math.random() * 2000, start + 0.2)
    }
    filtered(v, 'highpass', 3000, 0.7, v.t, 1.6, 0.12)
  },
  stinger(level = 1) {
    const v = voice(level, 0, 0.6)
    if (!v) return
    for (const f of [92, 97.5, 184, 196, 739, 783, 1480]) tone(v, 'sawtooth', f, v.t, 1.8, 0.09, f * 0.97, 0.004)
    tone(v, 'sine', 3200, v.t, 1.2, 0.08, 2600, 0.01)
    filtered(v, 'highpass', 2000, 0.7, v.t, 0.5, 0.35)
    tone(v, 'sine', 70, v.t, 0.9, 0.6, 32, 0.004)
  },
  scream(level = 0.7, pan = 0) {
    const v = voice(level, pan, 0.7)
    if (!v) return
    const osc = v.ctx.createOscillator(), lfo = v.ctx.createOscillator(), depth = v.ctx.createGain()
    const formant = v.ctx.createBiquadFilter(), g = v.ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(620, v.t)
    osc.frequency.exponentialRampToValueAtTime(1150, v.t + 0.25)
    osc.frequency.exponentialRampToValueAtTime(780, v.t + 1.3)
    lfo.frequency.value = 7.5
    depth.gain.value = 40
    lfo.connect(depth).connect(osc.frequency)
    formant.type = 'bandpass'
    formant.frequency.value = 1500
    formant.Q.value = 1.4
    envelope(g.gain, v.t, 0.05, 0.5, 0.7, 0.6)
    osc.connect(formant).connect(g).connect(v.gain)
    for (const node of [osc, lfo]) { node.start(v.t); node.stop(v.t + 1.5) }
    filtered(v, 'bandpass', 2600, 2, v.t, 1.2, 0.25)
  },
  // A short phrase on the suona, the reed horn of funerals.
  suona(level = 0.3, pan = 0) {
    const v = voice(level, pan, 0.9)
    if (!v) return
    const scale = [440, 523.3, 587.3, 659.3, 784, 880]
    const phrase = [[3, 0.5], [4, 0.3], [3, 0.3], [2, 0.6], [1, 0.4], [2, 0.3], [0, 1.1]]
    const osc = v.ctx.createOscillator(), lfo = v.ctx.createOscillator(), depth = v.ctx.createGain()
    const body = v.ctx.createBiquadFilter(), nasal = v.ctx.createBiquadFilter(), g = v.ctx.createGain()
    osc.type = 'sawtooth'
    lfo.frequency.value = 5.6
    depth.gain.value = 9
    lfo.connect(depth).connect(osc.frequency)
    body.type = 'bandpass'
    body.frequency.value = 1300
    body.Q.value = 1.2
    nasal.type = 'peaking'
    nasal.frequency.value = 2600
    nasal.gain.value = 9
    let t = v.t
    osc.frequency.setValueAtTime(scale[phrase[0][0]], t)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.5, t + 0.06)
    for (const [note, length] of phrase) {
      osc.frequency.exponentialRampToValueAtTime(scale[note], t + 0.07)
      t += length
    }
    g.gain.setValueAtTime(0.5, t - 0.3)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
    osc.connect(body).connect(nasal).connect(g).connect(v.gain)
    for (const node of [osc, lfo]) { node.start(v.t); node.stop(t + 0.3) }
  },
  bell(level = 0.35, pan = 0) {
    const v = voice(level, pan, 0.7)
    if (!v) return
    for (let k = 0; k < 4; k++) {
      const start = v.t + k * (0.09 + Math.random() * 0.12), f0 = 1700 + Math.random() * 300
      for (const [ratio, amp] of [[1, 0.3], [2.76, 0.16], [5.4, 0.08], [8.93, 0.04]]) tone(v, 'sine', f0 * ratio, start, 0.9, amp)
    }
  },
  knock(level = 0.6, pan = 0, count = 3) {
    const v = voice(level, pan, 0.5)
    if (!v) return
    for (let k = 0; k < count; k++) {
      const start = v.t + k * 0.32 + Math.random() * 0.04
      filtered(v, 'lowpass', 500, 1, start, 0.12, 0.8)
      tone(v, 'sine', 95, start, 0.14, 0.7, 60, 0.002)
    }
  },
  creak(level = 0.4, pan = 0) {
    const v = voice(level, pan, 0.6)
    if (!v) return
    const osc = v.ctx.createOscillator(), f = v.ctx.createBiquadFilter(), g = v.ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(60, v.t)
    for (let k = 1; k < 12; k++) osc.frequency.linearRampToValueAtTime(55 + Math.random() * 90, v.t + k * 0.1)
    f.type = 'bandpass'
    f.frequency.value = 900
    f.Q.value = 3
    envelope(g.gain, v.t, 0.15, 0.5, 0.7, 0.4)
    osc.connect(f).connect(g).connect(v.gain)
    osc.start(v.t)
    osc.stop(v.t + 1.4)
  },
  growl(level = 0.4, pan = 0, pitch = 1) {
    const v = voice(level, pan, 0.4)
    if (!v) return
    const duration = 0.5 + Math.random() * 0.6
    const osc = v.ctx.createOscillator(), trem = v.ctx.createOscillator(), depth = v.ctx.createGain()
    const shaper = v.ctx.createWaveShaper(), f = v.ctx.createBiquadFilter(), g = v.ctx.createGain(), am = v.ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(80 * pitch, v.t)
    osc.frequency.linearRampToValueAtTime((60 + Math.random() * 40) * pitch, v.t + duration)
    trem.frequency.value = 18 + Math.random() * 14
    depth.gain.value = 0.5
    am.gain.value = 0.5
    trem.connect(depth).connect(am.gain)
    shaper.curve = v.b.curve
    f.type = 'lowpass'
    f.frequency.value = 700 * pitch
    envelope(g.gain, v.t, 0.06, 0.5, duration * 0.5, duration * 0.5)
    osc.connect(shaper).connect(f).connect(am).connect(g).connect(v.gain)
    for (const node of [osc, trem]) { node.start(v.t); node.stop(v.t + duration + 0.1) }
    filtered(v, 'bandpass', 400 * pitch, 2, v.t, duration, 0.4)
  },
  bite(level = 0.8, pan = 0) {
    const v = voice(level, pan, 0.25)
    if (!v) return
    filtered(v, 'highpass', 1800, 0.8, v.t, 0.08, 0.9)
    filtered(v, 'bandpass', 700, 1.5, v.t + 0.05, 0.25, 0.8, 200)
    tone(v, 'sine', 140, v.t, 0.18, 0.5, 50, 0.002)
  },
  swipe(level = 0.4, pan = 0) {
    const v = voice(level, pan, 0.2)
    if (v) filtered(v, 'bandpass', 1200, 1.2, v.t, 0.2, 0.6, 300)
  },
  roar(level = 1, pan = 0) {
    const v = voice(level, pan, 0.9)
    if (!v) return
    for (const [f, d] of [[48, 2.6], [61, 2.4], [96, 2.2], [143, 1.8]]) {
      const osc = v.ctx.createOscillator(), shaper = v.ctx.createWaveShaper(), g = v.ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(f * 1.3, v.t)
      osc.frequency.exponentialRampToValueAtTime(f, v.t + 0.4)
      osc.frequency.exponentialRampToValueAtTime(f * 0.8, v.t + d)
      shaper.curve = v.b.curve
      envelope(g.gain, v.t, 0.15, 0.22, d * 0.5, d * 0.5)
      osc.connect(shaper).connect(g).connect(v.gain)
      osc.start(v.t)
      osc.stop(v.t + d + 0.3)
    }
    filtered(v, 'bandpass', 500, 0.8, v.t, 2.2, 0.6, 180, 0.1)
  },
  quake(level = 1) {
    const v = voice(level, 0, 0.5)
    if (!v) return
    filtered(v, 'lowpass', 120, 1, v.t, 3.4, 1.2, 60, 0.2)
    for (let k = 0; k < 14; k++) filtered(v, 'bandpass', 1500 + Math.random() * 3000, 3, v.t + Math.random() * 3, 0.05, 0.3)
  },
  crack(level = 0.8, pan = 0) {
    const v = voice(level, pan, 0.6)
    if (!v) return
    filtered(v, 'bandpass', 1400, 1, v.t, 0.12, 1)
    filtered(v, 'lowpass', 300, 1, v.t + 0.02, 0.5, 0.8)
    tone(v, 'sine', 80, v.t, 0.4, 0.6, 40, 0.003)
  },
  crows(level = 0.6, pan = 0) {
    const v = voice(level, pan, 0.5)
    if (!v) return
    for (let k = 0; k < 7; k++) {
      const start = v.t + k * 0.2 + Math.random() * 0.25
      const osc = v.ctx.createOscillator(), f = v.ctx.createBiquadFilter(), g = v.ctx.createGain(), shaper = v.ctx.createWaveShaper()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(950 + Math.random() * 200, start)
      osc.frequency.exponentialRampToValueAtTime(560, start + 0.22)
      shaper.curve = v.b.curve
      f.type = 'bandpass'
      f.frequency.value = 1600
      f.Q.value = 1.5
      envelope(g.gain, start, 0.01, 0.35, 0.08, 0.14)
      osc.connect(shaper).connect(f).connect(g).connect(v.gain)
      osc.start(start)
      osc.stop(start + 0.3)
    }
    filtered(v, 'bandpass', 600, 1, v.t, 1.4, 0.3)
  },
  bats(level = 0.6, pan = 0) {
    const v = voice(level, pan, 0.4)
    if (!v) return
    for (let k = 0; k < 40; k++) tone(v, 'sine', 5500 + Math.random() * 4000, v.t + Math.random() * 1.8, 0.03, 0.12)
    const flutter = filtered(v, 'bandpass', 900, 0.8, v.t, 2, 0.5)
    const lfo = v.ctx.createOscillator(), depth = v.ctx.createGain()
    lfo.frequency.value = 26
    depth.gain.value = 0.3
    lfo.connect(depth).connect(flutter.g.gain)
    lfo.start(v.t)
    lfo.stop(v.t + 2)
  },
  breath(level = 0.6, pan = 0) {
    const v = voice(level, pan, 0.6)
    if (!v) return
    for (let k = 0; k < 2; k++) {
      const start = v.t + k * 2.1
      const inhale = filtered(v, 'bandpass', 500, 1.2, start, 0.9, 0.5, 900, 0.5)
      inhale.f.Q.value = 1.2
      filtered(v, 'bandpass', 800, 1, start + 1.1, 0.9, 0.7, 350, 0.08)
    }
  },
  laugh(level = 0.3, pan = 0) {
    const v = voice(level, pan, 0.8)
    if (!v) return
    for (let k = 0; k < 6; k++) {
      const start = v.t + k * 0.13
      tone(v, 'triangle', 1100 - k * 40 + Math.random() * 80, start, 0.1, 0.25, 900 - k * 30, 0.01)
    }
  },
  thud(level = 0.8, pan = 0) {
    const v = voice(level, pan, 0.4)
    if (!v) return
    tone(v, 'sine', 70, v.t, 0.3, 0.9, 38, 0.003)
    filtered(v, 'lowpass', 400, 1, v.t, 0.2, 0.6)
  },
  gust(level = 0.6, pan = 0) {
    const v = voice(level, pan, 0.6)
    if (!v) return
    const { f } = filtered(v, 'bandpass', 300, 0.9, v.t, 1.6, 0.9, 300, 0.4)
    f.frequency.exponentialRampToValueAtTime(1800, v.t + 0.7)
    f.frequency.exponentialRampToValueAtTime(260, v.t + 1.6)
  },
  steps(level = 0.4, pan = 0, count = 4, gap = 0.38) {
    const v = voice(level, pan, 0.5)
    if (!v) return
    for (let k = 0; k < count; k++) {
      filtered(v, 'lowpass', 700, 1, v.t + k * gap, 0.1, 0.7, 120)
      tone(v, 'sine', 90, v.t + k * gap, 0.06, 0.2, 50, 0.002)
    }
  },
  heartbeat(level = 0.6) {
    const v = voice(level, 0, 0)
    if (!v) return
    tone(v, 'sine', 58, v.t, 0.14, 0.9, 40, 0.004)
    tone(v, 'sine', 52, v.t + 0.24, 0.16, 0.7, 36, 0.004)
  },
  stone(level = 0.5, pan = 0) {
    const v = voice(level, pan, 0.6)
    if (!v) return
    filtered(v, 'lowpass', 220, 2, v.t, 1.8, 0.8, 140, 0.3)
    filtered(v, 'bandpass', 1200, 4, v.t, 1.6, 0.15)
  },

  // The exorcists' entrance and rite.
  // A great bronze temple bell: a wooden strike, then inharmonic partials
  // that beat against each other for a long time.
  toll(level = 1, pan = 0) {
    const v = voice(level, pan, 0.7)
    if (!v) return
    filtered(v, 'lowpass', 900, 1, v.t, 0.12, 0.7, 300, 0.002)
    for (const [ratio, amp, decay] of [[0.5, 0.32, 9], [1, 0.4, 7.5], [1.006, 0.25, 7.5], [1.19, 0.2, 5.5], [1.56, 0.16, 4.5], [2.0, 0.12, 3.8], [2.51, 0.07, 2.6], [3.24, 0.05, 1.8], [4.1, 0.03, 1.2]]) {
      const osc = v.ctx.createOscillator(), g = v.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = 98 * ratio
      g.gain.setValueAtTime(0.0001, v.t)
      g.gain.linearRampToValueAtTime(amp, v.t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, v.t + decay)
      osc.connect(g).connect(v.gain)
      osc.start(v.t)
      osc.stop(v.t + decay + 0.1)
    }
  },
  // Light from heaven: a choir swelling on an open fifth with a shimmer above.
  heaven(level = 0.5) {
    const v = voice(level, 0, 0.9)
    if (!v) return
    const formant = v.ctx.createBiquadFilter(), g = v.ctx.createGain()
    formant.type = 'bandpass'
    formant.frequency.value = 900
    formant.Q.value = 0.9
    g.gain.setValueAtTime(0.0001, v.t)
    g.gain.linearRampToValueAtTime(0.5, v.t + 1.8)
    g.gain.setValueAtTime(0.5, v.t + 4.2)
    g.gain.exponentialRampToValueAtTime(0.0001, v.t + 7.5)
    formant.connect(g).connect(v.gain)
    for (const f of [220, 220.8, 329.6, 330.5, 440, 554.4, 659.3]) {
      const osc = v.ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = f
      osc.connect(formant)
      osc.start(v.t)
      osc.stop(v.t + 7.6)
    }
    for (let i = 0; i < 14; i++) tone(v, 'sine', 1760 + Math.random() * 1900, v.t + 0.6 + i * 0.36, 0.9, 0.025, undefined, 0.05)
  },
  // The wooden fish of Buddhist chanting.
  muyu(level = 0.5, pan = 0) {
    const v = voice(level, pan, 0.5)
    if (!v) return
    tone(v, 'sine', 640, v.t, 0.1, 0.8, 560, 0.001)
    tone(v, 'sine', 1290, v.t, 0.05, 0.25, 1100, 0.001)
    filtered(v, 'bandpass', 900, 6, v.t, 0.05, 0.5)
  },
  // The Taoist's small brass hand bell.
  handbell(level = 0.4, pan = 0) {
    const v = voice(level, pan, 0.6)
    if (!v) return
    for (let i = 0; i < 4; i++) {
      const start = v.t + i * 0.09
      for (const [f, a] of [[2380, 0.22], [3910, 0.1], [5640, 0.05]]) tone(v, 'sine', f, start, 1.2, a, f * 0.995, 0.002)
    }
  },
  // Air torn by a blade or a flying sword.
  whoosh(level = 0.5, pan = 0, duration = 0.5) {
    const v = voice(level, pan, 0.3)
    if (!v) return
    filtered(v, 'bandpass', 500, 1.4, v.t, duration, 0.7, 2600, duration * 0.4)
  },
  // Sword qi: a whoosh with a bright ring.
  qi(level = 0.7, pan = 0) {
    const v = voice(level, pan, 0.5)
    if (!v) return
    filtered(v, 'bandpass', 1200, 2, v.t, 0.35, 0.6, 5200, 0.03)
    tone(v, 'sine', 2960, v.t + 0.05, 0.7, 0.12, 2400, 0.004)
    tone(v, 'triangle', 1480, v.t + 0.05, 0.5, 0.1, 1250, 0.004)
  },
  // A motorbike coming up the road, the hard brake and the idle that dies.
  motorbike(level = 0.8) {
    const v = voice(level, 0, 0.3)
    if (!v) return
    const { ctx } = v, t = v.t
    const engine = ctx.createOscillator(), sub = ctx.createOscillator()
    const shaper = ctx.createWaveShaper(), low = ctx.createBiquadFilter(), g = ctx.createGain()
    shaper.curve = v.b.curve
    low.type = 'lowpass'
    low.frequency.setValueAtTime(500, t)
    low.frequency.linearRampToValueAtTime(1500, t + 2.6)
    low.frequency.linearRampToValueAtTime(420, t + 3.6)
    engine.type = 'sawtooth'
    sub.type = 'square'
    const rev = [[0, 38], [0.9, 72], [1.4, 64], [2.2, 96], [2.9, 82], [3.4, 46], [3.9, 31], [4.4, 26]]
    engine.frequency.setValueAtTime(38, t)
    sub.frequency.setValueAtTime(19, t)
    for (const [at, f] of rev) {
      engine.frequency.linearRampToValueAtTime(f, t + at)
      sub.frequency.linearRampToValueAtTime(f / 2, t + at)
    }
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(0.25, t + 0.6)
    g.gain.linearRampToValueAtTime(0.6, t + 2.6)
    g.gain.linearRampToValueAtTime(0.45, t + 3.6)
    g.gain.setValueAtTime(0.4, t + 4.3)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.9)
    engine.connect(shaper)
    sub.connect(shaper)
    shaper.connect(low).connect(g).connect(v.gain)
    for (const o of [engine, sub]) { o.start(t); o.stop(t + 5) }
    // Tyres skidding on gravel.
    filtered(v, 'bandpass', 2200, 1.6, t + 2.85, 0.75, 0.35, 900, 0.04)
  },
  // An iron gate: a struck grille, then the chain rattling to the floor.
  clang(level = 0.8, pan = 0) {
    const v = voice(level, pan, 0.7)
    if (!v) return
    for (const [f, a] of [[212, 0.3], [341, 0.25], [517, 0.18], [1033, 0.1], [1721, 0.06]]) tone(v, 'triangle', f, v.t, 1.4, a, f * 0.99, 0.002)
    filtered(v, 'highpass', 3000, 0.8, v.t, 0.15, 0.4)
    for (let i = 0; i < 9; i++) {
      const start = v.t + 0.25 + i * (0.06 + Math.random() * 0.08)
      filtered(v, 'bandpass', 3000 + Math.random() * 3000, 8, start, 0.05, 0.25 * (1 - i / 10))
    }
  },
  // The monk's mantra: six chanted syllables over a drone, closed by a gong.
  chant(level = 0.6, pan = 0, gap = 0.36) {
    const v = voice(level, pan, 0.8)
    if (!v) return
    const { ctx } = v
    const drone = ctx.createOscillator(), mouth = ctx.createBiquadFilter(), g = ctx.createGain()
    drone.type = 'sawtooth'
    drone.frequency.value = 98
    mouth.type = 'bandpass'
    mouth.Q.value = 3
    const vowels = [700, 420, 820, 560, 650, 380]
    g.gain.setValueAtTime(0.0001, v.t)
    vowels.forEach((f, i) => {
      const at = v.t + i * gap
      mouth.frequency.setTargetAtTime(f, at, 0.03)
      g.gain.setTargetAtTime(0.45, at, 0.02)
      g.gain.setTargetAtTime(0.12, at + gap * 0.7, 0.04)
    })
    g.gain.setTargetAtTime(0.0001, v.t + vowels.length * gap, 0.2)
    drone.connect(mouth).connect(g).connect(v.gain)
    drone.start(v.t)
    drone.stop(v.t + vowels.length * gap + 1.2)
    const end = v.t + vowels.length * gap
    for (const [f, a] of [[110, 0.4], [164, 0.2], [231, 0.12], [329, 0.06]]) tone(v, 'sine', f, end, 3.5, a, f * 0.98, 0.003)
  },
  // Golden light breaking like glass, over a deep blast.
  shatter(level = 1, pan = 0) {
    const v = voice(level, pan, 0.8)
    if (!v) return
    filtered(v, 'highpass', 2400, 0.7, v.t, 0.9, 0.6)
    tone(v, 'sine', 80, v.t, 1.2, 0.9, 30, 0.003)
    for (let i = 0; i < 18; i++) tone(v, 'sine', 2200 + Math.random() * 5200, v.t + Math.random() * 0.7, 0.4, 0.05, undefined, 0.002)
  },
  // Corpse poison pouring from the king's mouth.
  hiss(level = 0.6, pan = 0, duration = 2.4) {
    const v = voice(level, pan, 0.5)
    if (!v) return
    filtered(v, 'highpass', 1800, 0.6, v.t, duration, 0.5, 900, 0.25)
    filtered(v, 'lowpass', 300, 1, v.t, duration, 0.35, 120, 0.4)
  },
  // Gagging on the poison: a wet, gurgling throat.
  choke(level = 0.6, pan = 0, pitch = 1) {
    const v = voice(level, pan, 0.5)
    if (!v) return
    const { ctx } = v
    const throat = ctx.createOscillator(), wobble = ctx.createOscillator(), depth = ctx.createGain()
    const band = ctx.createBiquadFilter(), g = ctx.createGain()
    throat.type = 'sawtooth'
    throat.frequency.setValueAtTime(150 * pitch, v.t)
    throat.frequency.exponentialRampToValueAtTime(85 * pitch, v.t + 1.6)
    wobble.frequency.value = 17
    depth.gain.value = 0.5
    wobble.connect(depth).connect(g.gain)
    band.type = 'bandpass'
    band.frequency.value = 650
    band.Q.value = 2.5
    envelope(g.gain, v.t, 0.05, 0.5, 0.9, 0.7)
    throat.connect(band).connect(g).connect(v.gain)
    for (const node of [throat, wobble]) { node.start(v.t); node.stop(v.t + 1.8) }
    filtered(v, 'bandpass', 420, 5, v.t + 0.2, 1.2, 0.3)
  },
  // A pump shotgun racked.
  rack(level = 0.5, pan = 0) {
    const v = voice(level, pan, 0.2)
    if (!v) return
    filtered(v, 'bandpass', 2500, 3, v.t, 0.06, 0.8)
    filtered(v, 'bandpass', 1800, 3, v.t + 0.16, 0.07, 0.9)
    tone(v, 'square', 180, v.t + 0.16, 0.05, 0.15, 120, 0.001)
  },
  // The zombie king violently detonates: subterranean sub-boom, wet burst,
  // dying screech and collapsing rock.
  kingExplode(level = 1) {
    const v = voice(level, 0, 0.9)
    if (!v) return
    tone(v, 'sine', 96, v.t, 1.8, 1.1, 22, 0.004)
    tone(v, 'sawtooth', 72, v.t, 1.2, 0.45, 28, 0.004)
    filtered(v, 'lowpass', 380, 0.9, v.t, 2.2, 1.1, 70, 0.01)
    filtered(v, 'bandpass', 1100, 1.2, v.t, 0.55, 0.85, 260, 0.004)
    for (const f of [320, 465, 690]) tone(v, 'sawtooth', f, v.t + 0.02, 1.1, 0.12, f * 0.42, 0.01)
    for (let k = 0; k < 12; k++) filtered(v, 'bandpass', 1200 + Math.random() * 2400, 2.5, v.t + 0.2 + Math.random() * 1.4, 0.08, 0.35)
  },
  // Heavy ancient stone slab door slamming shut or grinding open.
  stoneDoor(level = 0.9, pan = 0, slam = true) {
    const v = voice(level, pan, 0.75)
    if (!v) return
    if (slam) {
      filtered(v, 'lowpass', 240, 1.4, v.t, 0.35, 0.7, 130, 0.02)
      tone(v, 'sine', 68, v.t + 0.24, 0.65, 1.15, 26, 0.003)
      filtered(v, 'lowpass', 520, 0.8, v.t + 0.24, 0.5, 0.95, 90, 0.003)
      for (const [f, a] of [[186, 0.22], [312, 0.16], [590, 0.1]]) tone(v, 'triangle', f, v.t + 0.24, 0.9, a, f * 0.96, 0.002)
    } else {
      filtered(v, 'lowpass', 210, 1.6, v.t, 2.2, 0.9, 120, 0.2)
      filtered(v, 'bandpass', 720, 2.8, v.t, 2.0, 0.25, 380, 0.15)
      tone(v, 'sine', 54, v.t, 2.1, 0.45, 42, 0.15)
    }
  },
  // Uncanny, breathy, distorted human-like creepy grinning giggle for cursed
  // NPCs in Basement Floor 2 and the twist reveal.
  creepyLaugh(level = 0.55, pan = 0, pitch = 1) {
    const v = voice(level, pan, 0.75)
    if (!v) return
    const { ctx } = v
    const bursts = 4 + Math.floor(Math.random() * 4)
    for (let k = 0; k < bursts; k++) {
      const start = v.t + k * (0.145 + Math.random() * 0.055)
      const dur = 0.11 + Math.random() * 0.045
      const osc = ctx.createOscillator(), formant = ctx.createBiquadFilter(), g = ctx.createGain()
      osc.type = 'sawtooth'
      const f0 = (280 + Math.random() * 90 - k * 14) * pitch
      osc.frequency.setValueAtTime(f0, start)
      osc.frequency.exponentialRampToValueAtTime(f0 * (0.82 + Math.random() * 0.26), start + dur)
      formant.type = 'bandpass'
      formant.frequency.value = (1050 + (k % 2) * 320 + Math.random() * 240) * Math.sqrt(pitch)
      formant.Q.value = 3.6
      envelope(g.gain, start, 0.014, 0.42, dur * 0.35, dur * 0.75)
      osc.connect(formant).connect(g).connect(v.gain)
      osc.start(start)
      osc.stop(start + dur + 0.08)
      filtered(v, 'bandpass', 2200 * Math.sqrt(pitch), 2.5, start, dur, 0.22)
    }
  },
  // Dry bone vertebrae snapping and cracking as the pilot twists his head 180°.
  neckCrack(level = 0.95) {
    const v = voice(level, 0, 0.35)
    if (!v) return
    for (const [at, f, amp] of [[0, 1650, 0.75], [0.22, 2200, 0.9], [0.46, 1380, 0.8], [0.68, 2600, 1.0], [0.95, 1920, 0.85], [1.18, 2950, 0.95]]) {
      filtered(v, 'bandpass', f, 5.5, v.t + at, 0.042, amp, f * 0.55, 0.001)
      tone(v, 'triangle', 175 + Math.random() * 70, v.t + at, 0.032, amp * 0.45, 75, 0.001)
    }
    filtered(v, 'bandpass', 620, 2.2, v.t, 1.4, 0.22, 950, 0.08)
  },
  // Piercing psychological horror sting for the pilot face reveal and B2 smash-cut.
  twistSting(level = 1) {
    const v = voice(level, 0, 0.7)
    if (!v) return
    for (const f of [110, 116.5, 466, 493.9, 1397, 1480, 2793]) tone(v, 'sawtooth', f, v.t, 2.4, 0.085, f * 1.03, 0.004)
    tone(v, 'sine', 62, v.t, 1.4, 0.85, 24, 0.003)
    filtered(v, 'highpass', 2400, 0.7, v.t, 0.65, 0.42)
  },
  // Cockpit master warning klaxon + falling turbine whine when the pilot is shot.
  alarm(level = 0.85) {
    const v = voice(level, 0, 0.25)
    if (!v) return
    for (let k = 0; k < 5; k++) {
      const start = v.t + k * 0.42
      tone(v, 'square', 880, start, 0.16, 0.22, 880, 0.004)
      tone(v, 'sawtooth', 622, start + 0.17, 0.14, 0.18, 622, 0.004)
    }
    tone(v, 'sawtooth', 520, v.t, 2.1, 0.14, 150, 0.06)
  },
  // Violent helicopter impact: sub-bass explosion, tearing metal and snapped blades.
  heliCrash(level = 1) {
    const v = voice(level, 0, 0.7)
    if (!v) return
    tone(v, 'sine', 74, v.t, 2.2, 1.25, 18, 0.003)
    tone(v, 'sawtooth', 58, v.t, 1.4, 0.5, 22, 0.004)
    filtered(v, 'lowpass', 420, 0.8, v.t, 2.6, 1.2, 65, 0.005)
    filtered(v, 'bandpass', 1450, 1.4, v.t, 0.9, 0.95, 280, 0.003)
    for (let k = 0; k < 10; k++) {
      const at = v.t + 0.04 + k * 0.09 + Math.random() * 0.06
      filtered(v, 'bandpass', 1800 + Math.random() * 2400, 3.2, at, 0.08, 0.45 * (1 - k / 12), 500, 0.002)
    }
  },
}

// Persistent beds. Gains are set every frame from the scene state.
function loops(b) {
  if (b.loops) return b.loops
  const { ctx } = b
  const make = () => {
    const g = ctx.createGain()
    g.gain.value = 0
    g.connect(b.out)
    return g
  }
  const wind = make(), drone = make(), rotor = make(), seal = make(), rotorPan = ctx.createStereoPanner()
  const send = ctx.createGain()
  send.gain.value = 0.6
  drone.connect(send).connect(b.convolver)
  // Wind: noise through a slowly wandering band-pass.
  const air = ctx.createBufferSource()
  air.buffer = b.noise
  air.loop = true
  air.playbackRate.value = 0.5
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 450
  band.Q.value = 0.8
  const lfo = ctx.createOscillator(), depth = ctx.createGain()
  lfo.frequency.value = 0.09
  depth.gain.value = 260
  lfo.connect(depth).connect(band.frequency)
  air.connect(band).connect(wind)
  // Drone: beating low tones and a faint, sour high pair.
  const droneNodes = [[43, 'sine', 0.5], [43.6, 'sine', 0.5], [87, 'triangle', 0.18], [1231, 'sine', 0.012], [1238, 'sine', 0.012]].map(([f, type, amp]) => {
    const osc = ctx.createOscillator(), g = ctx.createGain()
    osc.type = type
    osc.frequency.value = f
    g.gain.value = amp
    osc.connect(g).connect(drone)
    return osc
  })
  const rumble = ctx.createBufferSource()
  rumble.buffer = b.noise
  rumble.loop = true
  rumble.playbackRate.value = 0.25
  const low = ctx.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 160
  const lowGain = ctx.createGain()
  lowGain.gain.value = 0.35
  rumble.connect(low).connect(lowGain).connect(drone)
  // Rotor: chopped noise and a turbine whine.
  const blade = ctx.createBufferSource()
  blade.buffer = b.noise
  blade.loop = true
  const chop = ctx.createGain(), chopper = ctx.createOscillator(), chopDepth = ctx.createGain()
  chop.gain.value = 0.5
  chopper.type = 'square'
  chopper.frequency.value = 17
  chopDepth.gain.value = 0.5
  chopper.connect(chopDepth).connect(chop.gain)
  const bladeFilter = ctx.createBiquadFilter()
  bladeFilter.type = 'lowpass'
  bladeFilter.frequency.value = 600
  blade.connect(bladeFilter).connect(chop).connect(rotorPan)
  const turbine = ctx.createOscillator(), turbineGain = ctx.createGain()
  turbine.type = 'sawtooth'
  turbine.frequency.value = 220
  turbineGain.gain.value = 0.03
  turbine.connect(turbineGain).connect(rotorPan)
  rotorPan.connect(rotor)
  // The golden seal hums: a low fifth and a slow shimmer above it.
  const sealSend = ctx.createGain()
  sealSend.gain.value = 0.5
  seal.connect(sealSend).connect(b.convolver)
  const shimmer = ctx.createOscillator(), shimmerDepth = ctx.createGain(), sealTone = ctx.createGain()
  shimmer.frequency.value = 0.31
  shimmerDepth.gain.value = 0.35
  sealTone.gain.value = 0.6
  shimmer.connect(shimmerDepth).connect(sealTone.gain)
  sealTone.connect(seal)
  const hum = [[73.4, 0.5], [110, 0.28], [146.8, 0.14], [880, 0.025], [1318.5, 0.018]].map(([f, amp]) => {
    const osc = ctx.createOscillator(), g = ctx.createGain()
    osc.frequency.value = f
    g.gain.value = amp
    osc.connect(g).connect(sealTone)
    return osc
  })
  const nodes = [air, lfo, ...droneNodes, rumble, blade, chopper, turbine, shimmer, ...hum]
  for (const node of nodes) node.start()
  b.loops = { wind, drone, rotor, seal, rotorPan, nodes }
  return b.loops
}

// Called every frame: outside 0..1, chase 0..1, rotor level and pan.
export function ambience({ outside = 1, inside = 0, chase = 0, rotor = 0, rotorPan = 0, heart = 0, seal = 0 }) {
  const b = setup()
  if (!b) return
  const l = loops(b), now = b.ctx.currentTime
  l.wind.gain.setTargetAtTime(0.16 * outside, now, 0.5)
  l.seal.gain.setTargetAtTime(0.16 * seal, now, 0.4)
  l.drone.gain.setTargetAtTime(0.28 * inside + 0.1 * chase, now, 0.8)
  l.rotor.gain.setTargetAtTime(rotor, now, 0.3)
  l.rotorPan.pan.setTargetAtTime(clamp(rotorPan), now, 0.1)
  b.wet.gain.setTargetAtTime(0.25 + 0.5 * inside, now, 0.5)
  // A taiko pulse under the chase, and a heartbeat when danger is close.
  const tempo = 0.5 - chase * 0.12
  if (chase > 0.05 && now > b.beat) {
    b.beat = now + tempo
    const v = voice(0.5 * chase, 0, 0.5)
    if (v) {
      tone(v, 'sine', 62, v.t, 0.35, 0.9, 40, 0.003)
      filtered(v, 'lowpass', 300, 1, v.t, 0.15, 0.4)
    }
  }
  if (heart > 0.05 && now > (b.heart ?? 0)) {
    b.heart = now + 1.05 - heart * 0.5
    sounds.heartbeat(0.25 + heart * 0.5)
  }
}

// Fade the beds out when leaving the match, then stop them. The next match
// builds fresh ones.
export function silence() {
  const old = bus?.loops
  if (!old) return
  bus.loops = null
  const now = bus.ctx.currentTime
  for (const key of ['wind', 'drone', 'rotor', 'seal']) old[key].gain.setTargetAtTime(0, now, 0.2)
  setTimeout(() => {
    for (const node of old.nodes) node.stop()
    for (const key of ['wind', 'drone', 'rotor', 'seal']) old[key].disconnect()
  }, 1500)
}
