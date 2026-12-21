import {Vector3} from 'three'
import {maps} from './maps.js'
import {WEAPONS,eyeHeight,SLOTS} from './shared.js'
import {$,mapNames,weaponArt,icon,safeText,isGun,classes} from './ui.js'
import {cue} from './audio.js'

const colors={red:'#ff7461',blue:'#62c5ff'}
const teamName={red:'攻方',blue:'守方'}
// 喪屍模式: raiders against the undead.
const crypt={red:'#ffcf7a',blue:'#a4e05a'}
const roleName={human:'倖存者',bitten:'已感染',zombie:'殭屍',escaped:'已逃脫',king:'殭屍王'}
const stageName={explore:'探索古墓',rising:'屍王甦醒',escape:'直升機抵達中',board:'直升機已降落'}
const maxHp={king:2400,ghoul:200,zombie:300}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const timeText=n=>[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':')
function text(el,value){
  if(el.textContent!==String(value))el.textContent=value
}
function html(el,value){
  if(el.dataset.cache!==value){el.innerHTML=value;el.dataset.cache=value}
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
function graveTasks(s,p,map){
  const z=s.zombie
  if(s.winner||!z||!living(p))return []
  if(z.stage==='explore'&&!z.treasure.carrier)return [{x:z.treasure.x,y:z.treasure.y,z:z.treasure.z,label:'珠'}]
  if(z.stage==='escape'||z.stage==='board')return [{x:map.zombie.heli.x,y:0,z:map.zombie.heli.z,label:'H'}]
  return []
}
function graveMission(s,p){
  const z=s.zombie
  if(s.phase==='warmup')return '整裝待發　即將進入古墓'
  if(p.role==='escaped')return '你已登上直升機，等待起飛'
  if(p.role==='bitten')return '你被咬了……屍毒正在蔓延'
  if(p.role==='zombie')return z.stage==='rising'?'屍王甦醒，群屍出棺':'追上倖存者，咬住他們'
  if(z.stage==='explore')return '深入地下墓室，奪取主墓室的夜明珠'
  if(z.stage==='rising')return '屍王甦醒了！快逃出古墓！'
  if(z.stage==='escape')return z.treasure.carrier===p.id?'帶著夜明珠逃往直升機':'逃出古墓，前往直升機降落點'
  return '直升機已降落！快登機！'
}
function gravePrompt(s,p){
  if(s.phase!=='live'||p.role!=='human')return ''
  const t=s.zombie.treasure
  if(t.carrier)return ''
  const near=dist(p,t)<=(t.home?1.9:1.4)&&Math.abs(p.y-(t.home?t.y-1.1:t.y-.25))<1
  return near?(t.home?'取得夜明珠':'撿起夜明珠'):''
}
function table(state,me,room,latency) {
  const teamPanel=team=>{
    const list=state.players.filter(p=>p.team===team).sort((a,b)=>b.kills-a.kills)
    const rows=list.map(p=>'<div class="row'+(p.id===me.id?' me':'')+(p.hp?'':' dead')+'"><span>'+
      (p.bot?'<small>AI</small>':'')+safeText(p.name)+'</span><span>'+(p.hp||'—')+'</span><span>'+p.kills+'</span><span>'+p.deaths+'</span></div>')
    return '<section style="--sidecolor:'+colors[team]+'"><div class="row label"><span>'+teamName[team]+'　'+state.score[team]+'</span><span>HP</span><span>擊殺</span><span>陣亡</span></div>'+rows.join('')+'</section>'
  }
  const practice=room.mode==='practice'
  const label=practice?'單人練習':'房號 '+safeText(room.code)
  const population=practice?'AI 對戰':state.players.filter(p=>!p.bot).length+' / 18 人　'+latency+' ms'
  return '<div class="roomline">'+mapNames[room.map]+'　／　先奪 5 回合　／　'+label+'<span>'+population+'</span></div><div class="squads">'+teamPanel('red')+teamPanel('blue')+'</div>'
}
function graveTable(state,me,room,latency) {
  const status={human:'倖存',bitten:'感染中',zombie:'屍變',escaped:'已逃脫'}
  const crew=state.players.filter(p=>p.kind==='raider')
    .sort((a,b)=>b.escapes-a.escapes||b.downs-a.downs||b.bites-a.bites)
  const rows=crew.map(p=>'<div class="row'+(p.id===me.id?' me':'')+(p.role==='zombie'?' dead':'')+'"><span>'+
    (p.bot?'<small>AI</small>':'')+safeText(p.name)+'</span><span>'+status[p.role]+'</span><span>'+p.bites+'</span><span>'+p.downs+'</span><span>'+p.escapes+'</span></div>')
  const practice=room.mode==='practice'
  const label=practice?'單人練習':'房號 '+safeText(room.code)
  const population=(practice?'AI 補位':crew.filter(p=>!p.bot).length+' / 12 人　'+latency+' ms')
  return '<div class="roomline">'+mapNames[room.map]+'　／　喪屍模式　／　'+label+'<span>'+population+'</span></div>'+
    '<section class="crew" style="--sidecolor:'+crypt.red+'"><div class="row label"><span>盜墓隊　逃脫 '+state.score.red+'　／　屍變 '+state.score.blue+
    '</span><span>狀態</span><span>咬人</span><span>擊倒</span><span>逃脫</span></div>'+rows.join('')+'</section>'
}
function radar(map){
  const ctx=$('minimap').getContext('2d')
  const scale=330/map.depth,base=document.createElement('canvas')
  base.width=base.height=370
  const bg=base.getContext('2d')
  bg.translate(185,185)
  bg.scale(scale,scale)
  bg.fillStyle='#1f292bc2'
  bg.strokeStyle='#ffffff6e'
  bg.lineWidth=.32
  bg.fillRect(-map.width/2,-map.depth/2,map.width,map.depth)
  bg.strokeRect(-map.width/2,-map.depth/2,map.width,map.depth)
  const zombie=!!map.zombie
  if(map.cells){
    // Carved maps: the walkable cells form the plan; tomb rooms are darker stone.
    const {w,d,x0,z0,floor}=map.cells
    for(let j=0;j<d;j++)for(let i=0;i<w;i++){
      const f=floor[j*w+i]
      if(Number.isNaN(f))continue
      bg.fillStyle=f<-.1?'#59615f':'#33443a'
      bg.fillRect(x0+i-.03,z0+j-.03,1.06,1.06)
    }
  }
  for(const b of map.boxes){
    if(map.cells&&['rock','ceiling','earth','step'].includes(b.kind))continue
    bg.fillStyle=b.h>3?'#a6b2b7':'#707f86'
    bg.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d)
  }
  return (state,p,yaw,objectives)=>{
    ctx.clearRect(0,0,370,370)
    ctx.drawImage(base,0,0)
    ctx.save()
    ctx.translate(185,185)
    ctx.lineWidth=2
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.font='900 23px Raj,sans-serif'
    for(const point of objectives){
      ctx.fillStyle=state.bomb?'#ff6846':'#ffca4a'
      const x=point.x*scale,y=point.z*scale
      ctx.beginPath()
      ctx.arc(x,y,16,0,Math.PI*2)
      ctx.fill()
      ctx.fillStyle='#14191e'
      ctx.fillText(point.label[0],x,y+2)
    }
    ctx.strokeStyle='#09212b'
    // The dead smell the living. Raiders only see each other.
    const hunter=zombie&&p.role==='zombie'
    for(const other of state.players){
      if(other.id===p.id)continue
      if(zombie?!living(other):other.team!==p.team||!other.hp)continue
      ctx.fillStyle=hunter?'#ff5a4a':'#60e6cb'
      ctx.beginPath()
      ctx.arc(other.x*scale,other.z*scale,6.5,0,Math.PI*2)
      ctx.fill();ctx.stroke()
    }
    ctx.translate(p.x*scale,p.z*scale)
    ctx.rotate(-yaw)
    ctx.beginPath()
    ctx.moveTo(0,0)
    ctx.arc(0,0,57,-2.29,-.85)
    ctx.fillStyle='#fffff64d'
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(0,-16)
    ctx.lineTo(-11,11)
    ctx.lineTo(0,6)
    ctx.lineTo(11,11)
    ctx.closePath()
    ctx.fillStyle='#fff'
    ctx.fill();ctx.stroke()
    ctx.restore()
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

export function hud(room){
  const map=maps[room.map], drawRadar=radar(map), zombie=!!map.zombie
  const canvas=$('overlay'),ctx=canvas.getContext('2d'), screen=new Vector3()
  const touch=matchMedia('(pointer:coarse)').matches
  const feed=[]
  const belt=$('belt')
  belt.innerHTML=Object.entries(SLOTS).map(([n,key])=>'<button aria-label="'+classes[key]+'" data-slot="'+n+'" data-weapon="'+key+'"><b>'+n+'</b>'+weaponArt(key)+'<span>'+classes[key]+'</span></button>').join('')
  const slots=Array.from(belt.children)
  let hit=0,crit=false,hurt=0,kick=0,frag=0,phase,seconds,previous,stage,omenUntil=0
  text($('location'),mapNames[room.map]+'　'+room.code)
  $('feed').replaceChildren()
  const root=$('hud')
  root.classList.toggle('crypt',zombie)
  if(zombie)root.style.setProperty('--grain',grain())
  const colorOf=team=>(zombie?crypt:colors)[team]
  function omen(message){
    const el=$('omen')
    el.hidden=false
    el.textContent=message
    // Restart the animation for every new message.
    el.style.animation='none'
    void el.offsetWidth
    el.style.animation=''
    omenUntil=performance.now()+3600
  }
  function resize(){
    canvas.width=innerWidth
    canvas.height=innerHeight
  }
  function shot(e,attacker,s){
    const now=performance.now()
    if(e.id===room.id){
      kick=now+110
      if(e.hit){
        hit=now+170
        crit=e.kill
        cue(e.kill?'kill':'hit')
      }
    }
    if(e.hit===room.id)hurt=now+480
    if(!e.kill)return
    const victim=s.players.find(p=>p.id===e.hit)
    if(!victim)return
    if(e.id===room.id){
      frag=now+1900
      const verb=zombie?(e.weapon==='claw'?'咬傷':'擊倒'):e.head?'爆頭擊殺':'擊殺'
      text($('frag'),verb+'　'+victim.name)
    }
    const line=document.createElement('div')
    line.innerHTML='<span style="color:'+colorOf(attacker.team)+'">'+safeText(attacker.name)+'</span>'+weaponArt(e.weapon)+(e.head?icon('target'):'')+'<span style="color:'+colorOf(victim.team)+'">'+safeText(victim.name)+'</span>'
    $('feed').append(line)
    feed.push({line,expires:now+4300})
    if(feed.length>5)feed.shift().line.remove()
  }
  function markers(s,p,camera,objectives,aim){
    const w=canvas.width,h=canvas.height
    const draw=(o,y,ally)=>{
      if(dist(o,p)<1.5||o.carrier===p.id)return
      screen.set(o.x,y,o.z).project(camera)
      if(screen.z>1||screen.z<0||Math.abs(screen.x)>.97||Math.abs(screen.y)>.91)return
      const x=(1+screen.x)*w*.5,top=(1-screen.y)*h*.5
      const center=Math.hypot(x-w/2,top-h/2)
      if(center<40&&aim>.5)return
      ctx.save()
      ctx.translate(x,top)
      ctx.textAlign='center'
      ctx.shadowColor='#000'
      ctx.shadowBlur=4
      ctx.font='700 '+(touch?11:14)+'px Raj, sans-serif'
      if(ally){
        ctx.fillStyle='#7fffe0'
        if(dist(o,p)<21)ctx.fillText(o.name,0,-12)
        ctx.beginPath()
        ctx.moveTo(-5,-6);ctx.lineTo(5,-6);ctx.lineTo(0,0);ctx.fill()
      }else{
        ctx.globalAlpha=(center<45?.32:.92)*(1-aim*.7)
        ctx.lineWidth=1.6
        ctx.strokeStyle=s.bomb?'#ff7557':'#ffcb55'
        ctx.fillStyle='#0b1117c2'
        ctx.rotate(Math.PI/4)
        ctx.fillRect(-12,-12,24,24)
        ctx.strokeRect(-12,-12,24,24)
        ctx.rotate(-Math.PI/4)
        ctx.fillStyle=ctx.strokeStyle
        ctx.font=o.label.length>1?'bold 11px sans-serif':'bold 17px Raj'
        ctx.fillText(o.label,0,5)
        ctx.fillStyle='white'
        ctx.font='bold 13px Raj'
        ctx.fillText(Math.round(dist(o,p))+' m',0,31)
      }
      ctx.restore()
    }
    if(aim<.85)for(const other of s.players){
      if(other.id===p.id||other.team!==p.team||!other.hp)continue
      if(zombie&&(other.kind!=='raider'||!living(other)||!living(p)))continue
      draw(other,other.y+eyeHeight(other)+.53,true)
    }
    for(const point of objectives){
      // From the lab, the sample and extraction zone line up on the same
      // bearing. Keep the exit on the radar until the sample is picked up.
      if(point===map.exit&&!s.sample?.carrier)continue
      draw(point,(point.y??0)+Math.min(4,1.1+dist(point,p)*.075),false)
    }
  }
  function reticle(now,p,aim,moving){
    const zoom=p.weapon==='sniper'&&aim>.8
    $('scope').hidden=!zoom
    ctx.save()
    ctx.translate(canvas.width/2,canvas.height/2)
    ctx.shadowColor='black'
    ctx.shadowBlur=3
    function cross(gap,length,color,width){
      ctx.strokeStyle=color
      ctx.lineWidth=width
      ctx.beginPath()
      for(let i=0;i<4;i++){
        ctx.moveTo(gap,0);ctx.lineTo(gap+length,0)
        ctx.rotate(Math.PI*.5)
      }
      ctx.stroke()
    }
    if(zoom)cross(3,innerHeight,'#151619',1)
    const sighted=!zombie||p.role==='human'||p.role==='bitten'
    if(p.hp&&!p.reload&&aim<.85&&sighted){
      const gap=4+moving*4+Math.max(0,kick-now)*.06+(p.weapon==='sniper'?8:0)
      cross(gap,7,'#0009',3)
      cross(gap,7,'#eeffeb',1.75)
    }
    if(p.hp&&p.role!=='escaped'){
      ctx.fillStyle=aim>.8||p.role==='zombie'?'#ff3525':'#fff'
      ctx.fillRect(-1.25,-1.25,2.5,2.5)
    }
    if(hit>now){
      ctx.rotate(Math.PI/4)
      cross(10,10,crit?'#ff533e':'#ffffff',2.3)
    }
    ctx.restore()
  }
  // Top bar, mission, panels and banners for the tomb.
  function graveHud(s,me,p,left,end){
    const z=s.zombie
    const alive=s.players.filter(living).length
    const undead=s.players.filter(q=>q.role==='zombie'||q.role==='king'&&z.stage!=='explore').length
    const escaped=s.players.filter(q=>q.role==='escaped').length
    html($('red'),'<span>倖存者'+(escaped?'　已逃 '+escaped:'')+'</span><b>'+alive+'</b>')
    html($('blue'),'<span>殭屍</span><b>'+undead+'</b>')
    text($('round'),s.phase==='warmup'?'準備進入':end?'回合結束':stageName[z.stage])
    text($('timer'),timeText(left))
    $('timer').className=s.phase==='live'&&left<=10&&z.stage!=='rising'?'danger':''
    $('mission').hidden=end
    text($('mission'),graveMission(s,me))
    text($('team'),roleName[p.role]+'　'+p.name)
    $('team').style.color=p.role==='zombie'?crypt.blue:crypt.red
    const max=maxHp[p.kind]??maxHp[p.role]??100
    text($('hp'),p.hp)
    $('life').classList.toggle('critical',p.hp/max<.31)
    $('life').querySelector('.bar b').style.width=Math.min(100,100*p.hp/max)+'%'
    root.classList.toggle('undead',me.role==='zombie')
    const infection=$('infection')
    infection.hidden=me.role!=='bitten'||end
    if(!infection.hidden)text(infection.lastElementChild,Math.max(0,me.turn).toFixed(1))
    const status=$('spectate')
    const down=me.role==='zombie'&&!me.hp
    status.hidden=end||!(down||me.role==='escaped')
    text(status,down?'你被擊倒了……即將重新爬起':'已登上直升機，等待其他人登機')
    if(stage!==z.stage){
      if(stage&&z.stage==='rising')omen('屍王甦醒了')
      if(stage&&z.stage==='escape')omen('直升機正在趕來')
      if(stage&&z.stage==='board')omen('直升機已降落')
      stage=z.stage
    }
    const banner=$('outcome')
    banner.hidden=!end&&s.phase!=='warmup'
    if(end){
      const title=me.role==='escaped'?'逃出生天':me.role==='zombie'?(s.winner==='blue'?'屍潮吞噬了一切':'有人逃走了'):'未能逃脫'
      text(banner.firstElementChild,title)
      text(banner.lastElementChild,s.reason+'　／　'+left+' 秒後開始新回合')
    }else{
      text(banner.firstElementChild,'準備進入古墓　'+left)
      text(banner.lastElementChild,'奪取夜明珠，活著登上直升機')
    }
  }
  function draw(now,s,me,p,camera,aim,moving,showScores,latency){
    const objectives=zombie?graveTasks(s,me,map):tasks(s,map)
    ctx.clearRect(0,0,canvas.width,canvas.height)
    const left=Math.ceil(s.time)
    const end=s.phase==='end'||s.phase==='match'
    if(phase!==s.phase){
      const won=zombie?me.role==='escaped'||me.role==='zombie'&&s.winner==='blue':s.winner===me.team
      if(end)cue(won?'win':'lose')
      if(s.phase==='live'&&!zombie)cue('start')
      if(s.phase==='warmup'||s.phase==='waiting') {
        while(feed.length)feed.pop().line.remove()
        hurt=hit=frag=0
      }
      phase=s.phase
    }
    if(seconds!==left&&(s.phase==='warmup'||s.bomb&&!end))cue('tick')
    seconds=left
    const board=$('scoreboard')
    board.hidden=!showScores
    if(showScores)html(board,(zombie?graveTable:table)(s,me,room,latency))
    if(previous!==s){
      if(zombie)graveHud(s,me,p,left,end)
      else{
        for(const team of ['red','blue']){
          const count=s.players.filter(player=>player.team===team&&player.hp).length
          html($(team),'<span>'+teamName[team]+'　'+count+' 人</span><b>'+s.score[team]+'</b>')
        }
        $('mission').hidden=end
        text($('mission'),mission(s,me,map))
        text($('round'),s.phase==='waiting'?'練習中':'回合 '+String(s.round).padStart(2,'0'))
        text($('timer'),s.phase==='waiting'?'--:--':timeText(left))
        $('timer').className=s.phase==='live'&&(left<=10||s.bomb)?'danger':''
        text($('team'),teamName[p.team]+'　'+p.name)
        $('team').style.color=colors[p.team]
        text($('hp'),p.hp)
        $('life').classList.toggle('critical',p.hp<31)
        $('life').querySelector('.bar b').style.width=p.hp+'%'
        $('spectate').hidden=!!me.hp||end
        text($('spectate'),p.hp?'觀戰　'+p.name+'　／　'+(touch?'射擊鍵':'左鍵')+'切換':'已陣亡，等待下回合')
        const banner=$('outcome')
        banner.hidden=!end&&s.phase!=='warmup'
        text(banner.firstElementChild,end?(s.phase==='match'?'對戰':'回合')+(s.winner===me.team?'勝利':'失敗'):'準備作戰　'+left)
        text(banner.lastElementChild,end?s.reason+'　／　'+left+' 秒後'+(s.phase==='match'?'開始新對戰':'進入下回合'):'先奪 5 回合獲勝')
      }
      html($('gun'),WEAPONS[p.weapon].name+weaponArt(p.weapon))
      const firearm=isGun(p.weapon)
      text($('mag'),firearm?p.ammo:p.weapon==='knife'?'近戰':p.weapon==='claw'?'撕咬':'投擲 × '+p.ammo)
      $('ammo').classList.toggle('tool',!firearm)
      text($('reserve'),p.reserve)
      $('mag').classList.toggle('danger',firearm&&p.ammo<=4)
      $('blind').style.opacity=Math.min(1,(p.flash||0)*1.65)
      belt.hidden=!me.hp||end||zombie&&me.role!=='human'
      slots.forEach((button,i)=>{
        button.classList.toggle('selected',p.slot===i+1)
        button.disabled=i===4&&!p.frags||i===5&&!p.flashes
      })
      const action=zombie?gravePrompt(s,me):prompt(s,me,map)
      const activity=$('activity')
      activity.hidden=!me.hp||!(action||me.reload||me.progress)
      text(activity.firstElementChild,action?(touch?'長按互動':'長按 E')+'　'+action:'裝填中')
      activity.querySelector('span').style.width=100*(me.progress||me.reload)+'%'
      previous=s
    }
    if(zombie&&omenUntil&&now>omenUntil){
      $('omen').hidden=true
      omenUntil=0
    }
    while(feed[0]?.expires<now)feed.shift().line.remove()
    $('damage').style.opacity=Math.max(0,(hurt-now)/480)
    $('frag').hidden=frag<now
    drawRadar(s,p,camera.rotation.y,objectives)
    markers(s,p,camera,objectives,aim)
    reticle(now,p,aim,moving)
  }
  function dispose(){
    ctx.clearRect(0,0,canvas.width,canvas.height)
    root.classList.remove('crypt','undead')
    $('infection').hidden=$('omen').hidden=true
  }
  return {draw,resize,shot,dispose}
}
