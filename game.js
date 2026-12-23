import {maps} from './maps.js'
import {movePlayer, SLOTS, slotFor} from './shared.js'
import {walls} from './crypt.js'
import {arena} from './arena.js'
import {hud} from './hud.js'
import {cue} from './audio.js'
import {$, pages, isGun} from './ui.js'

function offline(message='連線失敗，請確認伺服器已啟動。'){
  return Object.assign(new Error(message),{userMessage:message})
}
export async function connect(join,profile,menu,signal){
  const mobile=matchMedia('(pointer:coarse)').matches
  const touch=mobile?await import('./touch.js'):null
  if(signal.aborted)throw offline()
  const transport=pages?await import('./peer.js'):null
  if(signal.aborted)throw offline()
  const socket=pages?transport.pageSocket():new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws')
  const send=msg=>{
    if(socket.readyState===WebSocket.OPEN && socket.bufferedAmount<65536)socket.send(JSON.stringify(msg))
  }
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>fail(offline('連線逾時，請再試一次。')),pages?20000:12000)
    function fail(e){
      clearTimeout(timeout)
      socket.onclose=null
      socket.close()
      reject(e)
    }
    signal.addEventListener('abort',()=>fail(offline()),{once:true})
    socket.onopen=()=>send(join)
    socket.onclose=()=>fail(offline())
    socket.onmessage=e=>{
      const message=JSON.parse(e.data)
      if(message.type==='error')return fail(offline(message.message))
      // A private room's lobby: wait there, however long, until the host starts.
      if(message.type==='room'){
        clearTimeout(timeout)
        menu.room?.(message,{start:()=>send({type:'start'}),setup:o=>send({type:'setup',...o}),side:side=>send({type:'side',side})})
        return
      }
      if(message.type==='welcome'){
        clearTimeout(timeout)
        try{resolve(createMatch(socket,send,message,profile,menu,touch))}
        catch(error){fail(error)}
      }
    }
  })
}

function createMatch(socket,send,room,profile,menu,touch){
  // The HUD reads crosshair and FPS settings from the live profile.
  const art=arena(room,profile), ui=hud(room,profile), map=maps[room.map]
  // Zombie mode: no spectating, the undead keep their own view even when
  // knocked down, and escaped raiders only look around from the helicopter.
  const zombie=!!map.zombie
  // The tomb's locked gates and the golden seal come and go with the round.
  const ground=()=>zombie?walls(map,state?.zombie):map
  const canvas=$('view'), keys=new Set(), inputs=[]
  const events=new AbortController()
  const on=(node,type,fn)=>node.addEventListener(type,fn,{signal:events.signal})
  let state,me,local,watch,raf,disposed=false,paused=false,locked=false,fallback=false,pad
  let seq=0,slot=1,shooting=false,aiming=false,yaw=0,pitch=0,aim=0,swayX=0,swayY=0
  let recoil=0, last=performance.now(), sent=0, pinged=0, lastState=last, latency=0
  function turn(dx,dy) {
    if(paused||!me||!me.hp&&!zombie)return
    const factor=.00225*profile.sensitivity/100*(1-aim*(me.weapon==='sniper'?.72:.26))
    yaw-=dx*factor
    pitch=Math.max(-1.54,Math.min(1.54,pitch-dy*factor))
    swayX+=dx
    swayY+=dy
  }
  const pressed=key=>keys.has(key)
  function sample() {
    return {
      type:'input',seq,yaw,pitch:Math.min(1.55,pitch+recoil),slot,fire:shooting,aim:aiming&&isGun(SLOTS[slot]),
      forward:Number(pressed('KeyW'))-Number(pressed('KeyS')),
      right:Number(pressed('KeyD'))-Number(pressed('KeyA')),
      jump:pressed('Space'),reload:pressed('KeyR'),use:pressed('KeyE'),
      crouch:pressed('KeyC')||pressed('ControlLeft')||pressed('ControlRight'),
      sprint:pressed('ShiftLeft')||pressed('ShiftRight')
    }
  }
  function transmit(now=performance.now()){
    if(!me?.hp||disposed)return
    const input=sample()
    input.seq=++seq
    send(input)
    inputs.push({input,now})
    if(inputs.length>60)inputs.shift()
    sent=now
  }
  function fire(value){shooting=value;transmit()}
  function ads(value){aiming=value;transmit()}
  function empty(n){return n===5&&!me?.frags||n===6&&!me?.flashes}
  function equip(n){
    if(paused||!me?.hp||!SLOTS[n]||empty(n)||zombie&&me.role!=='human')return
    slot=n
    transmit()
  }
  function swap(dir=1){
    let n=slot
    do { n=(n+dir+6)%7+1 } while(empty(n))
    equip(n)
  }
  const allies=()=>state.players.filter(p=>p.team===me.team&&p.hp>0)
  function cycle(){
    if(!me||me.hp||zombie)return
    const options=allies()
    watch=options[(options.findIndex(p=>p.id===watch)+1)%options.length]?.id
  }
  function release(){
    pad?.clear()
    keys.clear()
    shooting=aiming=false
    transmit()
  }
  function noLock(){
    if(disposed||paused||locked)return
    fallback=true
    $('mouseTip').hidden=false
    $('mouseTip').textContent='按住滑鼠拖曳可轉向，按 Esc 開啟選單'
  }
  function lock(){
    if(touch||paused||disposed||document.pointerLockElement===canvas)return
    canvas.focus({preventScroll:true})
    if(!canvas.requestPointerLock){noLock();return}
    try{canvas.requestPointerLock()?.catch(noLock)}catch{noLock()}
  }
  function bind(){
    on(window,'resize',resize)
    on(canvas,'contextmenu',e=>e.preventDefault())
    on(document,'pointerlockchange',()=>{
      const before=locked
      locked=document.pointerLockElement===canvas
      if(locked){fallback=false;$('mouseTip').hidden=true}
      else if(before&&!paused&&!disposed)menu.pause()
    })
    on(canvas,'mousedown',e=>{
      if(paused||touch)return
      if(zombie&&state?.zombie?.stage==='twist'){
        if(e.button===0)fire(true)
        return
      }
      if(!locked){lock();if(!fallback)return}
      if(e.button===0){cycle();fire(true)}
      if(e.button===2)ads(true)
    })
    if(touch)on(canvas,'pointerdown',e=>{
      if(!paused&&zombie&&state?.zombie?.stage==='twist'&&art.cinematic?.canShoot){
        e.preventDefault()
        fire(true)
        setTimeout(()=>fire(false),120)
      }
    })
    on(window,'mouseup',e=>{
      if(paused||touch)return
      if(e.button===0)fire(false)
      if(e.button===2)ads(false)
    })
    on(document,'mousemove',e=>{
      if(locked||(fallback&&e.buttons))turn(e.movementX,e.movementY)
    })
    on(canvas,'wheel',e=>{if(!paused){e.preventDefault();swap(e.deltaY<0?-1:1)}})
    on($('belt'),'pointerdown',e=>{
      const button=e.target.closest('[data-slot]')
      if(button){e.preventDefault();equip(Number(button.dataset.slot))}
    })
    on(window,'keydown',e=>{
      if(paused||e.metaKey||e.altKey)return
      if(e.code==='Escape'){
        e.preventDefault()
        menu.pause()
        return
      }
      if(!/^(Key[WASDCER]|Control(Left|Right)|Shift(Left|Right)|Space|Digit[1-7]|Tab)$/.test(e.code))return
      e.preventDefault()
      if(e.repeat)return
      if(e.code.startsWith('Digit'))return equip(Number(e.code.at(-1)))
      keys.add(e.code)
      transmit()
    })
    on(window,'keyup',e=>{if(keys.delete(e.code))transmit()})
    on(window,'blur',()=>{release();if(!paused)menu.pause()})
    on(canvas,'webglcontextlost',()=>{if(!disposed)menu.leave('繪圖中斷，請重新進入房間。')})
    if(touch)pad=touch.attachTouch({root:$('game'),keys,turn,fire,aim:ads,slot:swap,pause:menu.pause,cycle})
  }
  function snapshot(next){
    const now=performance.now(), player=next.players.find(p=>p.id===room.id)
    if(!player)return
    lastState=now
    const reset=!state||state.round!==next.round||next.phase==='waiting'&&state.phase!=='waiting'
    if(reset){
      yaw=zombie?player.yaw:player.team==='blue'?Math.PI:0
      pitch=recoil=aim=0
      slot=player.slot||slotFor(player.weapon)
      watch=undefined
      inputs.length=0
      local={...player}
      release()
    }
    if(next.reason==='炸彈已引爆'&&!state?.reason&&next.bomb)art.explode(next.bomb)
    if(player.reload&&!me?.reload)cue('reload')
    if(me?.hp&&!player.hp)release()
    if(zombie&&!reset&&me&&me.role!==player.role){
      // Bitten, turned or boarded: drop predicted input and pick up the new body.
      slot=player.slot||slotFor(player.weapon)
      inputs.length=0
      local={...player}
      if(player.role==='escaped'){
        yaw=(art.heliYaw??2.28)
        pitch=-.05
      }
    }
    if(zombie&&state?.zombie?.stage!=='twist'&&next.zombie?.stage==='twist'){
      shooting=aiming=false
    }
    if(zombie&&next.phase==='end'&&next.zombie?.ending==='truth'){
      setTimeout(()=>{if(!disposed)menu.leave()},80)
      return
    }
    state=next
    me=player
    if(empty(slot))slot=player.slot
    // Replay the portion of our recent movement that the server hasn't simulated.
    while(inputs.length&&inputs[0].input.seq<=me.seq)inputs.shift()
    const target={...me}
    if(me.hp&&me.role!=='escaped'&&(state.phase==='live'||state.phase==='waiting')){
      for(let i=0;i<inputs.length;i++){
        const span=(inputs[i+1]?.now??now)-Math.max(now-250,inputs[i].now)
        if(span>0)movePlayer(target,inputs[i].input,ground(),span*.001)
      }
    }
    const distance=Math.hypot(local.x-target.x,local.z-target.z,local.y-target.y)
    const factor=distance>.6||!me.hp?1:.27
    for(const k of ['x','y','z'])target[k]=local[k]+(target[k]-local[k])*factor
    local=target
  }
  function shot(message){
    if(!state)return
    const shooter=state.players.find(p=>p.id===message.id)
    if(!shooter)return
    if(shooter.id===me.id&&isGun(message.weapon))recoil=Math.min(.075,recoil+({rifle:.011,smg:.007,sniper:.045,pistol:.017}[message.weapon])*(aiming?.65:1))
    art.shot(message,shooter)
    if(message.type==='shot')ui.shot(message,shooter,state)
  }
  socket.onmessage=e=>{
    const msg=JSON.parse(e.data)
    if(msg.type==='state')snapshot(msg)
    if(msg.type==='shot'||msg.type==='throw')shot(msg)
    if(msg.type==='blast')art.blast(msg)
    if(msg.type==='pong')latency=Math.max(1,Math.round(performance.now()-msg.time))
  }
  socket.onclose=()=>{if(!disposed)menu.leave(pages?'房主已離開或連線已中斷。':'與伺服器的連線已中斷。')}
  function frame(now){
    if(disposed)return
    raf=requestAnimationFrame(frame)
    const dt=Math.max(0,Math.min(.08,(now-last)*.001))
    last=now
    if(now-lastState>15000&&!document.hidden){menu.leave('伺服器沒有回應，請重新連線。');return}
    if(!state||document.hidden)return
    if(now-pinged>2400){send({type:'ping',time:now});pinged=now}
    if(now-sent>=1000/35)transmit(now)
    const cine=zombie&&['twist','crash','truth','clear'].includes(state.zombie?.stage)
    if(cine)$('mouseTip').hidden=true
    const active=me.hp&&me.role!=='escaped'&&!cine&&(state.phase==='live'||state.phase==='waiting')&&!paused
    const input=sample()
    const prevX=local.x,prevZ=local.z
    if(active)movePlayer(local,input,ground(),dt)
    let player=local,view={yaw,pitch:pitch+recoil}
    if(!me.hp&&!zombie){
      const live=allies()
      player=live.find(other=>other.id===watch)||live[0]||local
      watch=player.id
      view=player
    }
    const moving=active?Math.min(1,Math.hypot(prevX-local.x,prevZ-local.z)/Math.max(.001,dt*4)):0
    const sprint=!!(moving&&input.sprint&&!shooting&&!local.crouch&&!aiming)
    aim+=((active&&aiming&&isGun(me.weapon)&&!me.reload?1:0)-aim)*(1-Math.exp(-dt*21))
    recoil*=Math.exp(-dt*10)
    art.draw(dt,state,player,{moving,aim,sprint,swayX,swayY},view)
    swayX=swayY=0
    ui.draw(now,state,me,player,art.camera,aim,moving,pressed('Tab'),latency,art.cinematic)
  }
  function resize(){art.resize();ui.resize()}
  function resume(){
    paused=false
    if(!touch){
      $('mouseTip').textContent='點擊畫面控制視角'
      $('mouseTip').hidden=false
      lock()
    }
  }
  function pause(){
    paused=true
    release()
    if(locked)document.exitPointerLock()
  }
  function begin(){
    resize()
    bind()
    resume()
    raf=requestAnimationFrame(frame)
  }
  function dispose(){
    disposed=true
    events.abort()
    pad?.dispose()
    cancelAnimationFrame(raf)
    socket.close()
    art.dispose()
    ui.dispose()
  }
  return {room,begin,pause,resume,resize,dispose}
}
