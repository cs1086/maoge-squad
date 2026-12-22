// Short synthesised transients, filtered air and sub-bass. Every sound shares
// one volume bus so muting is immediate, including the tails of shots.
let ctx, master, noiseBuffer
export function audioStart(value) {
  if (!window.AudioContext) return
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.connect(ctx.destination)
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const channel = noiseBuffer.getChannelData(0)
    for(let i=0;i<channel.length;i++) channel[i]=Math.random()*2-1
  }
  if(ctx.state==='suspended') ctx.resume()
  setVolume(value)
}
// Zombie mode builds its own voices on the same context and volume bus.
export function mixer() {
  return ctx && ctx.state === 'running' ? { ctx, master, noise: noiseBuffer } : null
}
export function setVolume(value) {
  if(ctx) master.gain.setTargetAtTime(value*.55, ctx.currentTime, .012)
}
function burst(hz, to, volume, duration, delay=0, pan=0, type='sine') {
  if(!ctx || ctx.state!=='running') return
  const start=ctx.currentTime+delay
  const gain=ctx.createGain(), stereo=ctx.createStereoPanner()
  const noise=type==='noise'
  const source=noise?ctx.createBufferSource():ctx.createOscillator()
  const tone=noise?ctx.createBiquadFilter():source
  if(noise){
    source.buffer=noiseBuffer
    tone.type='lowpass'
    source.connect(tone)
  }else source.type=type
  tone.frequency.setValueAtTime(hz,start)
  tone.frequency.exponentialRampToValueAtTime(to,start+duration)
  gain.gain.setValueAtTime(0,start)
  gain.gain.linearRampToValueAtTime(volume,start+.003)
  gain.gain.exponentialRampToValueAtTime(.0001,start+duration)
  stereo.pan.value=pan
  tone.connect(gain).connect(stereo).connect(master)
  source.start(start)
  source.stop(start+duration)
}
export function gunshot(weapon,distance,pan){
  const vol=1/(1+distance*.18)
  const weight={sniper:1.55,smg:.74,pistol:.9,rifle:1}[weapon]
  burst(7600/weight,350,vol*1.3,.26*weight,0,pan,'noise')
  burst(175/weight,37,vol,.21*weight,0,pan)
  burst(1380,190,.46*vol,.6*weight,.025,pan,'noise')
  burst(6000,690,.28*vol,.09,.055,pan,'noise')
}
export function cue(action,level=1,pan=0) {
  switch(action) {
    case 'slash': burst(3500,135,.43*level,.22,0,pan,'noise'); break
    case 'throw': burst(3900,1100,.32*level,.08,0,pan,'noise');burst(1220,270,.32*level,.28,.04,pan,'noise');break
    case 'frag': burst(215,31,level*1.5,1,0,pan);burst(4900,100,1.5*level,.84,0,pan,'noise');burst(810,90,.67*level,.91,.06,pan,'noise');break
    case 'flash': burst(5400,380,.99*level,.34,0,pan,'noise');burst(2600,2270,.08*level,1.2,.03,pan);break
    case 'foot': burst(870,90,.43*level,.15,0,pan,'noise'); burst(125,60,.09*level,.08,0,pan); break
    case 'reload': burst(4500,430,.35,.17,0,0,'noise'); burst(2400,1100,.26,.22,.23,0,'noise');break
    case 'hit': burst(1650,540,.22,.11); break
    case 'kill': burst(1150,2200,.22,.09);burst(1450,970,.23,.3,.07);break
    case 'tick': burst(1100,1080,.17,.12); break
    case 'win': [330,440,660].forEach((f,i)=>burst(f,f,.24,.8,.14*i,0,'triangle'));break
    case 'lose': burst(200,70,.34,1);break
    case 'bomb': burst(140,25,1.5,1.2);burst(900,120,1,.97,0,0,'noise');break
    case 'start': burst(360,820,.18,.17);burst(980,1130,.15,.21,.05);break
    // Menu feedback: kept short and quiet so it never competes with the match.
    case 'hover': burst(2300,2100,.022,.035);break
    case 'select': burst(880,1320,.1,.07);burst(1320,1760,.08,.09,.05);break
    case 'open': burst(900,2600,.05,.12,0,0,'noise');burst(520,780,.08,.1,.02);break
    case 'back': burst(2400,700,.045,.1,0,0,'noise');burst(700,460,.07,.09);break
    // Low health: two muffled thumps, lub-dub.
    case 'heart': burst(78,42,.38*level,.14);burst(70,38,.26*level,.13,.17);break
    default: burst(680,310,.11,.08);burst(3500,700,.08,.06,0,0,'noise')
  }
}
