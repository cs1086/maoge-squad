import {Vector3} from 'three'
import {maps} from './maps.js'
import {inChamber,inB2} from './crypt.js'
import {WEAPONS,eyeHeight,SLOTS} from './shared.js'
import {$,mapNames,modeNames,weaponArt,icon,safeText,isGun,classes,branded,drawCrosshair,crosshairColors} from './ui.js'
import {cue} from './audio.js'

const colors={red:'#ff7461',blue:'#62c5ff'}
const teamName={red:'攻方',blue:'守方'}
// 喪屍模式: raiders against the undead. Bone for the living, jade for the dead.
const crypt={red:'#eadcb8',blue:'#79d9a8'}
const roleName={human:'倖存者',bitten:'已感染',zombie:'殭屍',escaped:'已逃脫',king:'殭屍王',cursed:'？？？',dead:'已陣亡',master:'大師'}
const stageName={bell:'古墓外圍',arrival:'大師駕到',explore:'探索古墓',rising:'異變',fight:'主墓室',b2open:'地下深處',b2:'地下二層',escape:'撤離中',board:'直升機抵達',twist:'',crash:'',truth:'',clear:''}
const CINE_STAGE=st=>st==='twist'||st==='crash'||st==='truth'||st==='clear'
const asleep=stage=>stage==='bell'||stage==='arrival'||stage==='explore'
const maxHp={king:2400,ghoul:200,zombie:300,cursed:100}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const timeText=n=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':')
const two=n=>String(n).padStart(2,'0')
const ALLY='#5fe6c8', OBJECTIVE='#ffc23d', HOT='#ff5a3c'
const CJK='"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif'
function text(el,value){
  if(el.textContent!==String(value))el.textContent=value
}
// Markup last written to each element, so unchanged frames skip the DOM.
const written=new WeakMap()
function html(el,value){
  if(written.get(el)!==value){el.innerHTML=value;written.set(el,value)}
}
function tasks(state,map){
  if(state.winner)return []
  if(map.escape)return [map.escape]
  if(state.bomb)return [{...state.bomb,r:2.5,label:state.bomb.label}]
  if(state.sample)return [{...state.sample,label:'樣本',r:map.sample.r},map.exit]
  return map.sites
}
function mission(s,p,map){
  const red=p.team==='red'
  if(s.phase==='waiting')return '自由練習　等待對手加入'
  if(map.escape)return red?'衝入碼頭登艇區':'守住碼頭，阻止登艇'
  if(s.bomb)return (red?'守住':'拆除')+' '+s.bomb.label+' 點炸彈'
  if(s.sample?.carrier)return red?(p.id===s.sample.carrier?'帶回樣本至撤離區':'掩護隊友撤離'):'攔截樣本持有者'
  if(s.sample)return red?'取得樣本並撤離':'保護樣本，阻止撤離'
  return red?'在 A 或 B 點安裝炸彈':'防守 A、B 爆破點'
}
function prompt(s,p,map) {
  if(!p.hp||s.phase!=='live')return ''
  if(s.sample)return p.team==='red'&&!s.sample.carrier&&dist(s.sample,p)<=map.sample.r?'取得樣本':''
  if(s.bomb)return p.team==='blue'&&dist(p,s.bomb)<=2.5?'拆除炸彈':''
  return p.team==='red'&&map.sites.some(site=>dist(p,site)<=site.r)?'安裝炸彈':''
}
const living=p=>p.role==='human'||p.role==='bitten'
const masterTag={monk:'僧',taoist:'道',hunter:'師'}
function graveTasks(s,p,map){
  const z=s.zombie,spec=map.zombie,B=map.b1??map.bottom
  if(s.winner||!z||!living(p)||CINE_STAGE(z.stage))return []
  if(z.stage==='bell')return [{x:spec.bell.x,y:spec.bell.y-.6,z:spec.bell.z,label:'鐘'}]
  if(z.stage==='explore'&&z.seal==='none')return [{x:0,y:B,z:-51,label:'室'}]
  if((z.stage==='explore'&&z.seal==='up')||z.stage==='fight'){
    const targets=s.players.filter(q=>masterTag[q.kind]&&q.hp>0&&q.role!=='dead')
      .map(q=>({x:q.x,y:q.y+1.4,z:q.z,label:masterTag[q.kind],hot:true}))
    if(targets.length)return targets
  }
  if(z.stage==='b2open'){
    if(p.z>-61.5)return [{x:0,y:B+1.2,z:-61.2,label:'↓'}]
    return [{x:spec.b2.treasure.x,y:spec.b2.treasure.y,z:spec.b2.treasure.z,label:'珠'}]
  }
  if(z.stage==='b2'){
    const list=[]
    if(!z.treasure.carrier&&z.treasure.home)list.push({x:z.treasure.x,y:z.treasure.y,z:z.treasure.z,label:'珠'})
    if(z.b2Kills>0){
      const cursed=s.players.filter(q=>q.role==='cursed'&&q.hp>0)
      if(cursed.length<=2)for(const q of cursed)list.push({x:q.x,y:q.y+1.4,z:q.z,label:'!',hot:true})
    }
    return list
  }
  if(z.stage==='escape'||z.stage==='board'){
    if(inB2(map,p))return [{x:0,y:map.bottom+1.4,z:-78,label:'↑'}]
    return [{x:spec.heli.x,y:0,z:spec.heli.z,label:'H'}]
  }
  return []
}
function graveMission(s,p,map){
  const z=s.zombie
  if(s.phase==='warmup'||CINE_STAGE(z.stage)||z.stage==='arrival'||z.stage==='rising')return ''
  if(p.role==='dead'||p.role==='escaped')return ''
  if(p.role==='bitten')return '屍毒正在蔓延……'
  const inside=inChamber(map,p)
  if(p.role==='zombie')return z.stage==='fight'?'咬住主墓室裡的人':'追殺倖存者'
  if(z.stage==='bell')return '敲響古樹上的銅鐘'
  if(z.stage==='explore'){
    if(z.seal==='none')return inside?'':'進入主墓室'
    if(z.seal==='chant')return ''
    return '解決三位大師'
  }
  if(z.stage==='fight')return '解決三位大師'
  if(z.stage==='b2open')return '深入棺後暗道'
  if(z.stage==='b2'){
    if(!z.b2Kills)return '奪取夜明珠'
    const cursedLeft=s.players.some(q=>q.role==='cursed'&&q.hp>0)
    const hasReal=z.treasure.real&&(!z.treasure.home||!!z.treasure.carrier)
    if(cursedLeft&&!hasReal)return '奪取夜明珠　殺光他們'
    if(cursedLeft)return '殺光他們'
    return '奪取夜明珠'
  }
  if(z.stage==='escape')return '前往直升機'
  return '登上直升機'
}
function gravePrompt(s,p){
  if(s.phase!=='live'||p.role!=='human')return ''
  const z=s.zombie,t=z.treasure
  if(CINE_STAGE(z.stage))return ''
  // The masters keep everyone from the pearl until their seal is up.
  if(t.carrier||z.stage==='explore'&&z.seal!=='up'||asleep(z.stage)&&z.stage!=='explore'||z.stage==='rising')return ''
  const reach=t.home?(t.real?2.1:1.9):1.4
  const base=t.home?t.y-1.15:t.y-.25
  const near=dist(p,t)<=reach&&Math.abs(p.y-base)<1.35
  return near?(t.home?'取得夜明珠':'撿起夜明珠'):''
}
const roomLabel=room=>room.mode==='practice'?'單人練習':'房號 '+safeText(room.code)
function table(state,me,room,latency) {
  const teamPanel=team=>{
    const list=state.players.filter(p=>p.team===team).sort((a,b)=>b.kills-a.kills)
    const rows=list.map(p=>'<div class="row'+(p.id===me.id?' me':'')+(p.hp?'':' dead')+'"><span>'+
      (p.bot?'<small>AI</small>':'')+safeText(p.name)+'</span><span>'+(p.hp||'—')+'</span><span>'+p.kills+'</span><span>'+p.deaths+'</span></div>')
    return '<section style="--sidecolor:'+colors[team]+'"><header><b>'+teamName[team]+'</b><em>'+state.score[team]+'</em><small>存活 '+list.filter(p=>p.hp).length+' / '+list.length+'</small></header>'+
      '<div class="row label"><span>隊員</span><span>HP</span><span>擊殺</span><span>陣亡</span></div>'+rows.join('')+'</section>'
  }
  const population=room.mode==='practice'?'AI 對戰':state.players.filter(p=>!p.bot).length+' / 18 人　'+latency+' ms'
  return '<div class="roomline"><b>'+mapNames[room.map]+'</b><span>'+modeNames[room.map]+'　／　先奪 5 回合　／　'+roomLabel(room)+'</span><em>'+population+'</em></div><div class="squads">'+teamPanel('red')+teamPanel('blue')+'</div>'
}
function graveTable(state,me,room,latency) {
  const status={human:'倖存',bitten:'感染中',zombie:'屍變',escaped:'已逃脫',cursed:'？？？',dead:'陣亡'}
  const crew=state.players.filter(p=>p.kind==='raider')
    .sort((a,b)=>b.escapes-a.escapes||b.downs-a.downs||b.bites-a.bites)
  const rows=crew.map(p=>'<div class="row'+(p.id===me.id?' me':'')+(p.role==='zombie'||p.role==='dead'?' dead':'')+'"><span>'+
    (p.bot?'<small>AI</small>':'')+safeText(p.name)+'</span><span class="st '+p.role+'">'+(status[p.role]||p.role)+'</span><span>'+p.bites+'</span><span>'+p.downs+'</span><span>'+p.escapes+'</span></div>')
  const population=(room.mode==='practice'?'AI 補位':crew.filter(p=>!p.bot).length+' / 12 人　'+latency+' ms')
  return '<div class="roomline"><b>'+mapNames[room.map]+'</b><span>喪屍模式　／　'+roomLabel(room)+'</span><em>'+population+'</em></div>'+
    '<section class="crew" style="--sidecolor:'+crypt.red+'"><header><b>盜墓隊</b><small>逃脫 '+state.score.red+'　／　屍變 '+state.score.blue+'</small></header>'+
    '<div class="row label"><span>隊員</span><span>狀態</span><span>咬人</span><span>擊倒</span><span>逃脫</span></div>'+rows.join('')+'</section>'
}
function radar(map){
  const ctx=$('minimap').getContext('2d')
  const spanW=map.cells?map.cells.w:map.width, spanD=map.cells?map.cells.d:map.depth
  const cx=map.cells?map.cells.x0+spanW/2:0, cz=map.cells?map.cells.z0+spanD/2:0
  const scale=330/Math.max(spanW,spanD),base=document.createElement('canvas')
  base.width=base.height=370
  const bg=base.getContext('2d')
  const zombie=!!map.zombie
  bg.translate(185-cx*scale,185-cz*scale)
  bg.scale(scale,scale)
  bg.fillStyle=zombie?'#1b1a15c4':'#18242ac4'
  bg.fillRect(cx-spanW/2,cz-spanD/2,spanW,spanD)
  bg.strokeStyle='#ffffff0d'
  bg.lineWidth=.2
  for(let x=cx-spanW/2+8;x<cx+spanW/2;x+=8){bg.beginPath();bg.moveTo(x,cz-spanD/2);bg.lineTo(x,cz+spanD/2);bg.stroke()}
  for(let z=cz-spanD/2+8;z<cz+spanD/2;z+=8){bg.beginPath();bg.moveTo(cx-spanW/2,z);bg.lineTo(cx+spanW/2,z);bg.stroke()}
  if(map.cells){
    // Carved maps: the walkable cells form the plan; tomb rooms are darker stone, B2 deeper slate.
    const {w,d,x0,z0,floor}=map.cells
    for(let j=0;j<d;j++)for(let i=0;i<w;i++){
      const f=floor[j*w+i]
      if(Number.isNaN(f))continue
      bg.fillStyle=f<-6.5?'#3f3137':f<-.1?'#565a52':'#2e3d31'
      bg.fillRect(x0+i-.03,z0+j-.03,1.06,1.06)
    }
  }
  for(const b of map.boxes){
    if(map.cells&&['rock','ceiling','earth','step','slab','bound'].includes(b.kind))continue
    bg.fillStyle=b.h>3?'#9aa8ae':'#64737a'
    bg.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d)
  }
  bg.strokeStyle='#ffffff59'
  bg.lineWidth=.35
  bg.strokeRect(cx-spanW/2,cz-spanD/2,spanW,spanD)
  // The moving parts are drawn once into sprites: the view cone with the
  // player arrow, and a chip per objective label and colour. A frame is then a
  // few drawImage calls rather than paths, strokes, a gradient and text.
  const arrow=document.createElement('canvas')
  arrow.width=arrow.height=140
  const a=arrow.getContext('2d')
  a.translate(70,70)
  const cone=a.createRadialGradient(0,0,4,0,0,66)
  cone.addColorStop(0,'#ffffff66')
  cone.addColorStop(1,'#ffffff00')
  a.beginPath()
  a.moveTo(0,0)
  a.arc(0,0,66,-2.3,-.84)
  a.closePath()
  a.fillStyle=cone
  a.fill()
  a.beginPath()
  a.moveTo(0,-17);a.lineTo(-12,12);a.lineTo(0,6);a.lineTo(12,12);a.closePath()
  a.lineJoin='round'
  a.fillStyle='#fff'
  a.strokeStyle='#071016'
  a.lineWidth=3
  a.fill();a.stroke()
  const chips=new Map(), chipFont='700 20px Raj,'+CJK
  function chip(label,color){
    const key=label+color
    let c=chips.get(key)
    if(c)return c
    c=document.createElement('canvas')
    c.width=c.height=40
    const g=c.getContext('2d')
    g.translate(20,20)
    g.beginPath()
    g.moveTo(0,-16);g.lineTo(16,0);g.lineTo(0,16);g.lineTo(-16,0);g.closePath()
    g.fillStyle=color
    g.fill()
    g.lineJoin='round'
    g.lineWidth=3
    g.strokeStyle='#0a0d10'
    g.stroke()
    g.font=chipFont
    g.textAlign='center'
    g.textBaseline='middle'
    g.fillStyle='#14191e'
    g.fillText(label,0,1)
    // Keep it only once the face has loaded, or the fallback sticks.
    if(document.fonts.check(chipFont,label))chips.set(key,c)
    return c
  }
  return (state,p,yaw,objectives)=>{
    ctx.setTransform(1,0,0,1,0,0)
    ctx.clearRect(0,0,370,370)
    ctx.drawImage(base,0,0)
    const rx=x=>185+(x-cx)*scale, rz=z=>185+(z-cz)*scale
    for(const point of objectives){
      const label=point.label[0]
      ctx.drawImage(chip(label,state.bomb||point.hot?HOT:OBJECTIVE),Math.round(rx(point.x)-20),Math.round(rz(point.z)-20))
    }
    // The dead smell the living. Raiders see living teammates, and cursed enemies in B2.
    const hunter=zombie&&p.role==='zombie'
    ctx.beginPath()
    for(const other of state.players){
      if(other.id===p.id)continue
      if(zombie?!living(other):other.team!==p.team||!other.hp)continue
      const x=rx(other.x),y=rz(other.z)
      ctx.moveTo(x+7,y)
      ctx.arc(x,y,7,0,Math.PI*2)
    }
    ctx.fillStyle=hunter?'#ff5a4a':zombie?'#e9dcb9':ALLY
    ctx.strokeStyle='#071016'
    ctx.lineWidth=2.5
    ctx.fill();ctx.stroke()
    if(zombie&&state.zombie?.stage==='b2'){
      ctx.beginPath()
      for(const other of state.players){
        if(other.role!=='cursed'||!other.hp)continue
        const x=rx(other.x),y=rz(other.z)
        ctx.moveTo(x+6,y)
        ctx.arc(x,y,6,0,Math.PI*2)
      }
      ctx.fillStyle=state.zombie.b2Kills>0?'#ff4838':'#e9dcb9'
      ctx.fill();ctx.stroke()
    }
    const cos=Math.cos(yaw),sin=Math.sin(yaw)
    ctx.setTransform(cos,-sin,sin,cos,rx(p.x),rz(p.z))
    ctx.drawImage(arrow,-70,-70)
  }
}
// Film grain for the tomb.
function grain(){
  const c=document.createElement('canvas')
  c.width=c.height=160
  const g=c.getContext('2d'),img=g.createImageData(160,160)
  for(let i=0;i<img.data.length;i+=4){
    const v=Math.random()*255
    img.data[i]=img.data[i+1]=img.data[i+2]=v
    img.data[i+3]=255
  }
  g.putImageData(img,0,0)
  return 'url('+c.toDataURL()+')'
}

export function hud(room,profile={}){
  const map=maps[room.map], drawRadar=radar(map), zombie=!!map.zombie
  const canvas=$('overlay'),ctx=canvas.getContext('2d'), screen=new Vector3()
  const touch=matchMedia('(pointer:coarse)').matches
  const el={}
  for(const id of ['hud','red','blue','round','timer','mission','team','hp','life','infection','spectate','outcome','scoreboard','gun','mag','ammo','reserve','blind','activity','damage','frag','scope','feed','omen','cinematic','fps','location','belt'])el[id]=$(id)
  const root=el.hud, hpBar=el.life.querySelector('.bar b'), countdown=el.infection.querySelector('span')
  const cineEl={
    root:el.cinematic,
    curtain:el.cinematic.querySelector('.curtain'),
    theend:el.cinematic.querySelector('.theend'),
    card:el.cinematic.querySelector('.theend strong'),
    bubble:el.cinematic.querySelector('.speech.cine'),
    bSpeaker:el.cinematic.querySelector('.speech.cine b'),
    bText:el.cinematic.querySelector('.speech.cine span'),
  }
  const banner={kicker:el.outcome.querySelector('small'),title:el.outcome.querySelector('b'),line:el.outcome.querySelector('span')}
  const act={label:el.activity.querySelector('b'),fill:el.activity.querySelector('span')}
  const feed=[], threats=new Map(), stamps=new Map()
  const belt=el.belt
  belt.innerHTML=Object.entries(SLOTS).map(([n,key])=>'<button aria-label="'+classes[key]+'" data-slot="'+n+'" data-weapon="'+key+'"><b>'+n+'</b>'+weaponArt(key)+'<span>'+classes[key]+'</span></button>').join('')
  const slots=Array.from(belt.children)
  let hit=0,hitKind='hit',hurt=0,kick=0,frag=0,phase,seconds,previous,stage,seal,omenUntil=0
  let dpr=1,low=false,beat=0,scoped=false,hurtShown=-1,fragShown=null,boardShown=null,frames=0,fpsAt=0,fpsOn=null
  html(el.location,'<b>'+mapNames[room.map]+'</b><span>'+safeText(room.code)+'</span>')
  el.feed.replaceChildren()
  root.classList.toggle('crypt',zombie)
  root.classList.remove('low','undead')
  if(zombie)root.style.setProperty('--grain',grain())
  const colorOf=team=>(zombie?crypt:colors)[team]
  const restart=node=>{node.style.animation='none';void node.offsetWidth;node.style.animation=''}
  function omen(message,tone){
    const node=el.omen
    node.hidden=false
    node.textContent=message
    node.dataset.tone=tone
    // Restart the animation for every new message.
    restart(node)
    omenUntil=performance.now()+3600
  }
  function setBanner(kicker,title,count,line,tone){
    text(banner.kicker,kicker)
    html(banner.title,title+(count===''?'':'<em>'+two(count)+'</em>'))
    banner.title.classList.toggle('cjk',!branded(title))
    text(banner.line,line)
    if(el.outcome.dataset.tone!==tone)el.outcome.dataset.tone=tone
  }
  function resize(){
    // Draw the overlay at device resolution so the crosshair stays crisp.
    dpr=Math.min(2,devicePixelRatio||1)
    canvas.width=Math.round(innerWidth*dpr)
    canvas.height=Math.round(innerHeight*dpr)
    stamps.clear()
  }
  function shot(e,attacker,s){
    const now=performance.now()
    if(e.id===room.id){
      kick=now+110
      if(e.hit){
        hitKind=e.kill?'kill':e.head?'head':'hit'
        hit=now+(e.kill?320:180)
        cue(e.kill?'kill':'hit')
      }
    }
    if(e.hit===room.id){
      hurt=now+480
      // Remember where the shot came from; the arc turns with the view.
      if(attacker&&attacker.id!==room.id)threats.set(attacker.id,{x:attacker.x,z:attacker.z,at:now})
    }
    if(!e.kill)return
    const victim=s.players.find(p=>p.id===e.hit)
    if(!victim)return
    if(e.id===room.id){
      frag=now+1900
      const bite=zombie&&e.weapon==='claw'
      const verb=zombie?(bite?'咬傷':'擊倒'):e.head?'爆頭擊殺':'擊殺'
      html(el.frag,'<i>'+icon(bite?'skull':'target')+'</i><b>'+verb+'</b><span>'+safeText(victim.name)+'</span>')
      el.frag.classList.toggle('head',!!e.head&&!zombie)
      restart(el.frag)
    }
    const line=document.createElement('div')
    if(e.id===room.id)line.className='mine'
    else if(victim.id===room.id)line.className='died'
    line.innerHTML='<span style="color:'+colorOf(attacker.team)+'">'+safeText(attacker.name)+'</span>'+weaponArt(e.weapon)+(e.head?icon('target'):'')+'<span style="color:'+colorOf(victim.team)+'">'+safeText(victim.name)+'</span>'
    el.feed.append(line)
    feed.push({line,expires:now+4300,out:false})
    if(feed.length>5)feed.shift().line.remove()
  }
  // Labels are drawn once into small detached canvases and blitted after.
  // Text drawn on a canvas in the page (and any ctx.font) flushes pending
  // style work mid-frame; a detached canvas never does, and drawImage is cheap.
  function stamp(label,size,fill,halo){
    const key=label+'|'+size+'|'+fill+'|'+(halo||'')
    let mark=stamps.get(key)
    if(mark)return mark
    const font='700 '+size+'px Raj,'+CJK, c=document.createElement('canvas'), g=c.getContext('2d')
    g.font=font
    const pad=halo?3:1, w=Math.ceil(g.measureText(label).width)+pad*2+2, h=Math.ceil(size*1.4)+pad*2
    c.width=Math.ceil(w*dpr)
    c.height=Math.ceil(h*dpr)
    g.scale(dpr,dpr)
    g.font=font
    g.textAlign='center'
    g.textBaseline='middle'
    g.lineJoin='round'
    if(halo){g.lineWidth=3;g.strokeStyle=halo;g.strokeText(label,w/2,h/2)}
    g.fillStyle=fill
    g.fillText(label,w/2,h/2)
    mark={c,w:c.width/dpr,h:c.height/dpr}
    // Keep it only once the face has loaded, or the fallback sticks.
    if(document.fonts.check(font,label)){
      if(stamps.size>320)stamps.clear()
      stamps.set(key,mark)
    }
    return mark
  }
  // Centred on x,y and snapped to device pixels so the text stays sharp.
  function blit(mark,x,y){
    ctx.drawImage(mark.c,Math.round((x-mark.w/2)*dpr)/dpr,Math.round((y-mark.h/2)*dpr)/dpr,mark.w,mark.h)
  }
  function diamond(x,y,r){
    ctx.beginPath()
    ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath()
  }
  // Allies: a chevron each, names only where they do not collide. The ones
  // nearest the crosshair are named first, so aiming at a teammate shows who.
  function allies(s,p,camera,aim,w,h){
    if(aim>=.85)return
    const tags=[]
    for(const other of s.players){
      if(other.id===p.id||other.team!==p.team||!other.hp)continue
      if(zombie&&(other.kind!=='raider'||!living(other)||!living(p)))continue
      const d=dist(other,p)
      if(d<1.5)continue
      screen.set(other.x,other.y+eyeHeight(other)+.5,other.z).project(camera)
      if(screen.z>1||screen.z<0||Math.abs(screen.x)>.98||Math.abs(screen.y)>.95)continue
      const x=(1+screen.x)*w*.5,y=(1-screen.y)*h*.5
      tags.push({x,y,d,name:other.name,rank:Math.hypot(x-w/2,y-h/2)+d*6})
    }
    if(!tags.length)return
    tags.sort((a,b)=>a.rank-b.rank)
    const fade=1-aim*.8
    ctx.lineJoin='round'
    ctx.fillStyle=zombie?crypt.red:ALLY
    ctx.strokeStyle='#000000a0'
    ctx.lineWidth=1.5
    for(const t of tags){
      const k=Math.max(.6,Math.min(1,1.2-t.d/45))
      ctx.globalAlpha=fade*(t.d>40?.6:.95)
      ctx.beginPath()
      ctx.moveTo(t.x-5*k,t.y-7*k);ctx.lineTo(t.x+5*k,t.y-7*k);ctx.lineTo(t.x,t.y);ctx.closePath()
      ctx.stroke();ctx.fill()
    }
    const placed=[], size=touch?11:13, tint=zombie?crypt.red:ALLY
    for(const t of tags){
      if(placed.length>=5)break
      const close=t.rank-t.d*6<70
      if(t.d>24&&!close)continue
      const mark=stamp(t.name,size,tint,'#000000a0'), half=mark.w/2
      const y=t.y-11-size*.36
      const r={x0:t.x-half,x1:t.x+half,y0:y-size*.62,y1:y+size*.62}
      if(placed.some(q=>r.x0<q.x1&&r.x1>q.x0&&r.y0<q.y1&&r.y1>q.y0))continue
      placed.push(r)
      ctx.globalAlpha=fade*(close?1:.88)
      blit(mark,t.x,y)
    }
    ctx.globalAlpha=1
  }
  // Objectives: a diamond in the world, or a pointer on the screen edge.
  const toCamera=new Vector3()
  function objectives(s,p,camera,list,aim,w,h,now){
    ctx.lineJoin='round'
    const pins=[], ring=Math.min(w,h)*.34
    for(const point of list){
      // From the lab, the sample and extraction zone line up on the same
      // bearing. Keep the exit on the radar until the sample is picked up.
      if(point===map.exit&&!s.sample?.carrier)continue
      const d=dist(point,p)
      if(d<1.5||point.carrier===p.id)continue
      const y=(point.y??0)+Math.min(4,1.1+d*.075)
      screen.set(point.x,y,point.z).project(camera)
      const color=s.bomb||point.hot?HOT:OBJECTIVE
      const visible=screen.z<1&&screen.z>0&&Math.abs(screen.x)<.94&&Math.abs(screen.y)<.9
      if(visible){
        // Keep the marker clear of the score bar and the bottom panels.
        const x=(1+screen.x)*w*.5,top=Math.max(touch?58:96,Math.min(h-(touch?118:150),(1-screen.y)*h*.5))
        const center=Math.hypot(x-w/2,top-h/2)
        if(center<40&&aim>.5)continue
        ctx.globalAlpha=(center<45?.32:.94)*(1-aim*.7)
        if(s.bomb){
          // The planted bomb pulses.
          const t=(now%1000)/1000
          ctx.globalAlpha*=1-t
          ctx.strokeStyle=HOT
          ctx.lineWidth=2
          diamond(x,top,14+t*12)
          ctx.stroke()
          ctx.globalAlpha=(center<45?.32:.94)*(1-aim*.7)
        }
        diamond(x,top,13)
        ctx.fillStyle='#0a0f14d0'
        ctx.fill()
        ctx.lineWidth=1.8
        ctx.strokeStyle=color
        ctx.stroke()
        blit(stamp(point.label,point.label.length>1?10:15,color),x,top+1)
        blit(stamp(Math.round(d)+' m',12,'#fff','#000000b3'),x,top+27)
        continue
      }
      // Off screen: point from the centre toward it, clamped inside the HUD frame.
      toCamera.set(point.x,y,point.z).applyMatrix4(camera.matrixWorldInverse)
      const left=touch?84:64,right=touch?84:64,top=touch?70:104,bottom=touch?h*.46:150
      let ang,x,yy
      const back=toCamera.z>0?toCamera.z/Math.hypot(toCamera.x,toCamera.z):0
      if(touch){
        // Phones: orbit the crosshair, clear of the thumbs and the top bar.
        // Anything behind sits low on the ring, on the side to turn toward.
        ang=toCamera.z>0?Math.atan2(.25+.55*back,toCamera.x<0?-1:1):Math.atan2(-toCamera.y,toCamera.x)
        x=w/2+Math.cos(ang)*ring;yy=Math.max(top+12,h/2+Math.sin(ang)*ring)
      }else if(toCamera.z>0){
        // Behind the camera: pin to the side to turn toward, lower the more
        // directly behind it is, so the arrow reads as "turn this way".
        ang=toCamera.x<0?Math.PI:0
        x=toCamera.x<0?left:w-right
        yy=h/2+(.12+.7*back)*Math.max(0,h/2-bottom)
      }else{
        ang=Math.atan2(-toCamera.y,toCamera.x)
        const cs=Math.cos(ang),sn=Math.sin(ang)
        const tx=cs>0?(w-right-w/2)/cs:cs<0?(left-w/2)/cs:Infinity
        const ty=sn>0?(h-bottom-h/2)/sn:sn<0?(top-h/2)/sn:Infinity
        const k=Math.max(0,Math.min(tx,ty))
        x=w/2+cs*k;yy=h/2+sn*k
      }
      // Two sites on one bearing would stack: step the later pointer along,
      // up the ring on phones, away from the middle on the screen edge.
      for(let i=0;i<4&&pins.some(q=>Math.hypot(q.x-x,q.y-yy)<40);i++){
        if(touch){ang+=Math.cos(ang)>=0?-.32:.32;x=w/2+Math.cos(ang)*ring;yy=Math.max(top+12,h/2+Math.sin(ang)*ring)}
        else yy+=yy>h/2?-44:44
      }
      pins.push({x,y:yy})
      ctx.globalAlpha=.9*(1-aim*.6)
      diamond(x,yy,10)
      ctx.fillStyle='#0a0f14d9'
      ctx.fill()
      ctx.lineWidth=1.6
      ctx.strokeStyle=color
      ctx.stroke()
      blit(stamp(point.label.length>1?point.label[0]:point.label,point.label.length>1?8:12,color),x,yy+1)
      ctx.fillStyle=color
      ctx.save()
      ctx.translate(x,yy)
      ctx.rotate(ang)
      ctx.beginPath()
      ctx.moveTo(22,0);ctx.lineTo(15,-5);ctx.lineTo(15,5);ctx.closePath()
      ctx.fill()
      ctx.restore()
      const below=touch?(Math.sin(ang)<-.3?22:-20):Math.sin(ang)<-.5?-22:22
      blit(stamp(Math.round(d)+' m',12,'#fff','#000000b3'),x,yy+below)
    }
    ctx.globalAlpha=1
  }
  function reticle(now,p,aim,moving,w,h){
    const zoom=p.weapon==='sniper'&&aim>.8
    if(scoped!==zoom){el.scope.hidden=!zoom;scoped=zoom}
    ctx.save()
    ctx.translate(w/2,h/2)
    if(zoom){
      ctx.strokeStyle='#151619'
      ctx.lineWidth=1
      ctx.beginPath()
      ctx.moveTo(-w,0);ctx.lineTo(-3,0);ctx.moveTo(3,0);ctx.lineTo(w,0)
      ctx.moveTo(0,-h);ctx.lineTo(0,-3);ctx.moveTo(0,3);ctx.lineTo(0,h)
      ctx.stroke()
    }
    const sighted=!zombie||p.role==='human'||p.role==='bitten'
    const style=profile.crosshair||'cross'
    const color=profile.crosshairColor||crosshairColors[0]
    const drawn=p.hp&&!p.reload&&aim<.85&&sighted
    if(drawn){
      const gap=4+moving*4+Math.max(0,kick-now)*.06+(p.weapon==='sniper'?8:0)
      drawCrosshair(ctx,style,color,gap)
    }
    if(p.hp&&p.role!=='escaped'&&!(drawn&&style!=='cross')){
      const red=aim>.8||p.role==='zombie'
      ctx.fillStyle='#000000a6'
      ctx.fillRect(-1.75,-1.75,3.5,3.5)
      ctx.fillStyle=red?'#ff3525':color
      ctx.fillRect(-1.25,-1.25,2.5,2.5)
    }
    if(hit>now){
      const life=hitKind==='kill'?320:180, t=1-(hit-now)/life
      const gap=8+t*4, len=hitKind==='kill'?11:8
      const col=hitKind==='kill'?'#ff4433':hitKind==='head'?'#ffd34d':'#ffffff'
      ctx.rotate(Math.PI/4)
      ctx.globalAlpha=1-t*.4
      ctx.beginPath()
      for(let i=0;i<4;i++){ctx.moveTo(gap,0);ctx.lineTo(gap+len,0);ctx.rotate(Math.PI/2)}
      ctx.strokeStyle='#000000a6';ctx.lineWidth=4.2;ctx.stroke()
      ctx.strokeStyle=col;ctx.lineWidth=2.2;ctx.stroke()
      ctx.globalAlpha=1
    }
    ctx.restore()
  }
  // Damage direction: a red arc around the crosshair toward each attacker.
  function damageArcs(now,p,yaw,w,h){
    if(!threats.size)return
    const radius=Math.max(74,Math.min(w,h)*.16)
    ctx.save()
    ctx.translate(w/2,h/2)
    for(const [id,t] of threats){
      const age=now-t.at
      if(age>1500){threats.delete(id);continue}
      const dx=t.x-p.x,dz=t.z-p.z
      const ahead=-dx*Math.sin(yaw)-dz*Math.cos(yaw),side=dx*Math.cos(yaw)-dz*Math.sin(yaw)
      const a=Math.atan2(side,ahead)-Math.PI/2
      const alpha=Math.min(1,(1500-age)/600)
      ctx.globalAlpha=alpha
      ctx.lineCap='butt'
      ctx.beginPath()
      ctx.arc(0,0,radius,a-.34,a+.34)
      ctx.strokeStyle='#00000080'
      ctx.lineWidth=8
      ctx.stroke()
      ctx.strokeStyle='#ff3a2a'
      ctx.lineWidth=5
      ctx.stroke()
      ctx.rotate(a)
      ctx.beginPath()
      ctx.moveTo(radius+15,0);ctx.lineTo(radius+6,-7);ctx.lineTo(radius+6,7);ctx.closePath()
      ctx.fillStyle='#ff3a2a'
      ctx.fill()
      ctx.rotate(-a)
    }
    ctx.globalAlpha=1
    ctx.restore()
  }
  // Top bar, mission, panels and banners for the tomb.
  function graveHud(s,me,p,left,end){
    const z=s.zombie
    const alive=s.players.filter(living).length
    const cursedCount=s.players.filter(q=>q.role==='cursed'&&q.hp>0).length
    const undead=z.stage==='b2'?cursedCount:s.players.filter(q=>q.role==='zombie'||q.role==='king'&&!asleep(z.stage)&&q.role!=='dead').length
    const escaped=s.players.filter(q=>q.role==='escaped').length
    html(el.red,'<span class="side"><em>倖存者</em>'+(escaped?'<small>已逃 '+escaped+'</small>':'')+'</span><b>'+alive+'</b>')
    html(el.blue,'<span class="side"><em>'+(z.stage==='b2'?'？？？':'殭屍')+'</em></span><b>'+undead+'</b>')
    const name=z.stage==='explore'&&z.seal!=='none'?'金光封印':stageName[z.stage]
    text(el.round,s.phase==='warmup'?'準備進入':end?'回合結束':name)
    text(el.timer,timeText(left))
    const pressing=z.stage==='fight'||z.stage==='b2'||z.stage==='escape'||z.stage==='board'||z.stage==='explore'&&z.seal==='up'
    el.timer.className=s.phase==='live'&&left<=10&&pressing?'danger':''
    const taskLine=graveMission(s,me,map)
    el.mission.hidden=end||CINE_STAGE(z.stage)||!taskLine
    if(taskLine)text(el.mission,taskLine)
    html(el.team,'<em>'+(roleName[p.role]||p.role)+'</em>'+safeText(p.name))
    el.team.style.color=p.role==='zombie'||p.role==='cursed'?crypt.blue:crypt.red
    const max=maxHp[p.kind]??maxHp[p.role]??100
    text(el.hp,p.hp)
    el.life.classList.toggle('critical',p.hp/max<.31)
    hpBar.style.width=Math.min(100,100*p.hp/max)+'%'
    root.classList.toggle('undead',me.role==='zombie')
    const infection=el.infection
    infection.hidden=me.role!=='bitten'||end
    if(!infection.hidden)text(countdown,Math.max(0,me.turn).toFixed(1))
    const status=el.spectate
    const down=me.role==='zombie'&&!me.hp
    const dead=me.role==='dead'
    status.hidden=end||CINE_STAGE(z.stage)||!(down||dead||me.role==='escaped')
    text(status,down?'即將重新爬起':dead?'已陣亡':'等待起飛')
    const kind=down||dead?'down':'escaped'
    if(status.dataset.kind!==kind)status.dataset.kind=kind
    if(stage!==z.stage){
      if(stage&&z.stage==='rising')omen('屍王甦醒','blood')
      if(stage&&z.stage==='board')omen('直升機已降落','rescue')
      stage=z.stage
    }
    if(seal!==z.seal){
      if(seal&&z.seal==='up')omen('金光封印','holy')
      seal=z.seal
    }
    el.outcome.hidden=(!end&&s.phase!=='warmup')||(end&&z.ending==='truth')
    if(end){
      const clearEnd=z.ending==='clear'
      const title=clearEnd?'MISSION CLEAR':me.role==='escaped'?'逃出生天':me.role==='zombie'?(s.winner==='blue'?'無人生還':'有人逃脫'):'未能逃脫'
      const won=clearEnd||me.role==='escaped'||me.role==='zombie'&&s.winner==='blue'
      setBanner(clearEnd?'':'回合結束',title,'',(clearEnd?'':s.reason+'　／　')+left+' 秒後開始新回合',won?'win':'lose')
    }else setBanner('屍王古墓','準備進入古墓',left,'奪取夜明珠，活著出來','ready')
  }
  function draw(now,s,me,p,camera,aim,moving,showScores,latency,cine){
    const inCine=!!cine?.active
    root.classList.toggle('cinematic',inCine)
    cineEl.root.hidden=!inCine
    if(inCine){
      cineEl.curtain.style.opacity=cine.black
      if(cine.card){
        text(cineEl.card,cine.card)
        if(cineEl.theend.dataset.tone!==cine.cardTone)cineEl.theend.dataset.tone=cine.cardTone
      }
      cineEl.theend.style.opacity=cine.card?cine.cardAlpha:0
      const b=cine.bubble
      cineEl.bubble.hidden=!b
      if(b){
        text(cineEl.bSpeaker,b.speaker)
        text(cineEl.bText,b.text)
        if(cineEl.bubble.dataset.speaker!==b.role)cineEl.bubble.dataset.speaker=b.role
        screen.set(b.x,b.y,b.z).project(camera)
        const on=screen.z>0&&screen.z<1&&Math.abs(screen.x)<.95&&Math.abs(screen.y)<.9
        cineEl.bubble.classList.toggle('caption',!on)
        if(on){
          const bx=(1+screen.x)*innerWidth*.5, by=(1-screen.y)*innerHeight*.5
          const pad=Math.min(180,innerWidth*.24)
          const cx=Math.max(pad,Math.min(innerWidth-pad,bx))
          const cy=Math.max(innerHeight*.14+64,Math.min(innerHeight*.84,by))
          cineEl.bubble.style.left=cx+'px'
          cineEl.bubble.style.top=cy+'px'
          cineEl.bubble.style.setProperty('--tail',Math.max(18,Math.min(82,50+(bx-cx)/2.4))+'%')
        }
      }
    }else cineEl.bubble.hidden=true
    const objectiveList=zombie?graveTasks(s,me,map):tasks(s,map)
    const w=innerWidth,h=innerHeight
    ctx.setTransform(1,0,0,1,0,0)
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.setTransform(dpr,0,0,dpr,0,0)
    const left=Math.ceil(s.time)
    const end=s.phase==='end'||s.phase==='match'
    if(phase!==s.phase){
      const won=zombie?me.role==='escaped'||me.role==='zombie'&&s.winner==='blue':s.winner===me.team
      if(end)cue(won?'win':'lose')
      if(s.phase==='live'&&!zombie)cue('start')
      if(s.phase==='warmup'||s.phase==='waiting') {
        while(feed.length)feed.pop().line.remove()
        hurt=hit=frag=0
        threats.clear()
      }
      phase=s.phase
    }
    if(seconds!==left&&(s.phase==='warmup'||s.bomb&&!end))cue('tick')
    seconds=left
    if(boardShown!==showScores){el.scoreboard.hidden=!showScores;boardShown=showScores}
    if(showScores)html(el.scoreboard,(zombie?graveTable:table)(s,me,room,latency))
    if(previous!==s){
      if(zombie)graveHud(s,me,p,left,end)
      else{
        for(const team of ['red','blue']){
          const list=s.players.filter(player=>player.team===team)
          const pips=list.length<=9?'<span class="pips">'+list.map(q=>'<i'+(q.hp?'':' class="out"')+'></i>').join('')+'</span>':'<small>'+list.filter(q=>q.hp).length+' 人</small>'
          html(el[team],'<span class="side"><em>'+teamName[team]+'</em>'+pips+'</span><b>'+s.score[team]+'</b>')
        }
        el.mission.hidden=end
        text(el.mission,mission(s,me,map))
        text(el.round,s.phase==='waiting'?'練習中':'回合 '+two(s.round))
        text(el.timer,s.phase==='waiting'?'--:--':timeText(left))
        el.timer.className=s.phase==='live'&&(left<=10||s.bomb)?'danger':''
        html(el.team,'<em>'+teamName[p.team]+'</em>'+safeText(p.name))
        el.team.style.color=colors[p.team]
        text(el.hp,p.hp)
        el.life.classList.toggle('critical',p.hp<31)
        hpBar.style.width=p.hp+'%'
        el.spectate.hidden=!!me.hp||end
        html(el.spectate,p.hp?'<i>'+icon('eye')+'</i><span>觀戰　<b>'+safeText(p.name)+'</b></span><small>'+(touch?'射擊鍵':'左鍵')+'切換</small>':'<span>已陣亡，等待下回合</span>')
        el.outcome.hidden=!end&&s.phase!=='warmup'
        if(end){
          const won=s.winner===me.team, match=s.phase==='match'
          setBanner(match?'對戰結束':'回合 '+two(s.round)+'　結束',(match?'對戰':'回合')+(won?'勝利':'失敗'),'',s.reason+'　／　'+left+' 秒後'+(match?'開始新對戰':'進入下回合'),won?'win':'lose')
        }else if(s.phase==='warmup')setBanner('回合 '+two(s.round)+'　'+mapNames[room.map],'準備作戰',left,'先奪 5 回合獲勝','ready')
      }
      html(el.gun,'<span>'+WEAPONS[p.weapon].name+'</span>'+weaponArt(p.weapon))
      const firearm=isGun(p.weapon)
      text(el.mag,firearm?p.ammo:p.weapon==='knife'?'近戰':p.weapon==='claw'?'撕咬':'投擲 × '+p.ammo)
      el.ammo.classList.toggle('tool',!firearm)
      text(el.reserve,p.reserve)
      el.mag.classList.toggle('danger',firearm&&p.ammo<=4)
      el.blind.style.opacity=Math.min(1,(p.flash||0)*1.65)
      belt.hidden=!me.hp||end||zombie&&me.role!=='human'
      slots.forEach((button,i)=>{
        button.classList.toggle('selected',p.slot===i+1)
        button.disabled=i===4&&!p.frags||i===5&&!p.flashes
      })
      const action=zombie?gravePrompt(s,me):prompt(s,me,map)
      const activity=el.activity
      activity.hidden=!me.hp||!(action||me.reload||me.progress)
      if(!activity.hidden){
        html(act.label,action?(touch?'':'<kbd>E</kbd>')+'<span>'+(touch?'長按互動':'長按')+'　'+action+'</span>':'<span>裝填中</span>')
        activity.dataset.kind=action?'use':'reload'
        act.fill.style.width=100*(me.progress||me.reload)+'%'
      }
      // Low health: a pulsing vignette and a heartbeat while it lasts.
      const max=zombie?maxHp[p.kind]??maxHp[p.role]??100:100
      const nowLow=!!me.hp&&p.id===me.id&&!end&&p.hp/max<.31&&(!zombie||living(me))
      if(nowLow!==low){low=nowLow;root.classList.toggle('low',low)}
      previous=s
    }
    if(low&&now>beat){cue('heart',.9);beat=now+1100}
    if(zombie&&omenUntil&&now>omenUntil){
      el.omen.hidden=true
      omenUntil=0
    }
    while(feed[0]?.expires<now)feed.shift().line.remove()
    for(const f of feed)if(!f.out&&now>f.expires-380){f.out=true;f.line.classList.add('out')}
    const hurtLevel=Math.max(0,Math.round((hurt-now)/48)/10)
    if(hurtLevel!==hurtShown){el.damage.style.opacity=hurtLevel;hurtShown=hurtLevel}
    const fragOn=frag>=now
    if(fragOn!==fragShown){el.frag.hidden=!fragOn;fragShown=fragOn}
    if(fpsOn!==!!profile.showFps){fpsOn=!!profile.showFps;el.fps.hidden=!fpsOn;frames=0;fpsAt=now}
    if(fpsOn){
      frames++
      if(now-fpsAt>=500){text(el.fps,Math.round(frames*1000/(now-fpsAt))+' FPS');frames=0;fpsAt=now}
    }
    if(!inCine){
      drawRadar(s,p,camera.rotation.y,objectiveList)
      allies(s,p,camera,aim,w,h)
      objectives(s,p,camera,objectiveList,aim,w,h,now)
      reticle(now,p,aim,moving,w,h)
      if(me.hp)damageArcs(now,p,camera.rotation.y,w,h)
    }else if(cine.canShoot){
      // Minimal center aiming dot while holding the gun on the turned pilot — no text prompt.
      ctx.save()
      ctx.translate(w/2,h/2)
      ctx.fillStyle='#000000b8'
      ctx.beginPath();ctx.arc(0,0,3.2,0,Math.PI*2);ctx.fill()
      ctx.fillStyle='#ff4838'
      ctx.beginPath();ctx.arc(0,0,1.9,0,Math.PI*2);ctx.fill()
      ctx.restore()
    }
  }
  function dispose(){
    ctx.setTransform(1,0,0,1,0,0)
    ctx.clearRect(0,0,canvas.width,canvas.height)
    root.classList.remove('crypt','undead','low','cinematic')
    el.infection.hidden=el.omen.hidden=el.fps.hidden=cineEl.root.hidden=true
    threats.clear()
  }
  return {draw,resize,shot,dispose}
}
