import {$, icon, mapNames, classes, weaponArt, pages, safeText} from './ui.js'
import {WEAPONS,SLOTS} from './shared.js'
import {audioStart, cue, setVolume} from './audio.js'

const profile = {
  name:'Ranger_' + Math.floor(1000+Math.random()*9000),
  weapon:'rifle', map:'satellite', sensitivity:100, volume:55, muted:false, quality:1
}
const settingsKey='maoge-squad.settings'
// Keep existing players' callsign, weapon and controls after the rename.
try { Object.assign(profile, JSON.parse(localStorage.getItem(settingsKey) ?? localStorage.getItem('rift.settings'))) } catch {}
if (!Object.hasOwn(mapNames,profile.map)) profile.map='satellite'
if (!['rifle','smg','sniper'].includes(profile.weapon)) profile.weapon='rifle'
const volume=()=>profile.muted?0:profile.volume/100
let game, pending, noticeId, screen
const modal=$('modal')
function save() {
  try { localStorage.setItem(settingsKey, JSON.stringify(profile)) } catch {}
  $('name').textContent=profile.name
  $('loadout-name').textContent=WEAPONS[profile.weapon].name
  $('loadout-image').innerHTML=weaponArt(profile.weapon)
  $('sound').innerHTML=icon(volume()?'sound':'muted')
  $('sound').setAttribute('aria-pressed',!volume())
  setVolume(volume())
  document.querySelectorAll('[data-map]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.map===profile.map))
  $('headcount').innerHTML=profile.map==='crypt'?'12 人<small>合作逃生</small>':'9 <small>VS</small> 9'
}
function notify(message) {
  clearTimeout(noticeId)
  $('notice').textContent=message
  $('notice').hidden=false
  noticeId=setTimeout(()=>$('notice').hidden=true,3200)
}
function close(){
  if(game) {
    if(screen==='pause') resume()
    else open('pause')
  } else if(pending) leave()
  else modal.close()
}
function template(title, glyph, body, size=''){
  modal.className=size
  modal.innerHTML='<h2><i>'+icon(glyph)+'</i>'+title+'<button aria-label="關閉" id="close">'+icon('close')+'</button></h2>'+body
  $('close').onclick=close
  if(!modal.open)modal.showModal()
}
function submit(label) {
  return '<button class="primary" type="submit">'+label+'</button>'
}
function form(title, glyph, body, label, onSubmit) {
  template(title,glyph,'<form>'+body+submit(label)+'</form>')
  modal.querySelector('form').onsubmit=e=>{e.preventDefault();onSubmit()}
}
function open(id) {
  screen=id
  switch(id) {
    case 'identity':
      form('更改代號','pen','<input aria-label="代號" id="callsign" type="text" required maxlength="14" autocomplete="off"><p>代號會顯示在隊友上方與戰績表中，最多 14 字。</p>','儲存',()=>{
        const name=$('callsign').value.replace(/[<>&"'\p{Cc}\p{Cf}]/gu,'').trim()
        if(!name){$('callsign').setCustomValidity('請輸入有效的代號');$('callsign').reportValidity();return}
        profile.name=name
        save()
        modal.close()
      })
      $('callsign').value=profile.name
      $('callsign').oninput=e=>e.target.setCustomValidity('')
      $('callsign').select()
      break
    case 'armory': {
      const card=key=>{
        const w=WEAPONS[key]
        return '<button data-weapon="'+key+'" aria-pressed="'+(key===profile.weapon)+'"><strong>'+w.name+'</strong>'+classes[key]+weaponArt(key)+
        '<span>傷害 <b>'+w.damage+'</b></span><span>彈匣 <b>'+w.mag+'</b></span><span>每分射速 <b>'+Math.round(60/w.interval)+'</b></span></button>'
      }
      const gear=Object.entries(SLOTS).map(([num,type])=>'<div><b>'+num+'</b>'+weaponArt(type)+classes[type]+'</div>').join('')
      template('軍械庫','gun','<div class="cards">'+['rifle','smg','sniper'].map(card).join('')+'</div><p>選擇開局時手持的槍械。每人同時攜帶以下裝備，兩種投擲物每回合各一枚。</p><div class="gearlist">'+gear+'</div>'+submit('設定起始武器'),'wide')
      let selected=profile.weapon
      const cards=modal.querySelectorAll('[data-weapon]')
      cards.forEach(c=>c.onclick=()=>{
        selected=c.dataset.weapon
        cards.forEach(el=>el.setAttribute('aria-pressed',el===c))
      })
      modal.querySelector('.primary').onclick=()=>{profile.weapon=selected;save();modal.close()}
      break
    }
    case 'guide': {
      const mobile=matchMedia('(pointer:coarse)').matches
      const action=mobile?'「互動」':' E '
      const keys=mobile
        ? [['移動','左側搖桿'],['轉向','右側滑動'],['衝刺','搖桿推到底'],['開火','按住子彈鍵'],['瞄準','準星鍵'],['切換武器','雙箭頭鍵'],['觀戰切換','子彈鍵'],['房號與選單','暫停鍵']]
        : [['移動','W A S D'],['射擊或投擲','滑鼠左鍵'],['衝刺','Shift'],['瞄準','滑鼠右鍵'],['跳躍','Space'],['裝填','R'],['蹲下','C / Ctrl'],['切換武器','1 – 7 / 滾輪'],['任務互動','長按 E'],['觀戰切換','滑鼠左鍵'],['戰績表','Tab'],['房號與選單','Esc']]
      template('操作指南','book','<div class="keys">'+keys.map(([a,b])=>'<div>'+a+'<kbd>'+b+'</kbd></div>').join('')+'</div>'+
        '<p>每隊最多 9 人，每回合一條命，先贏 5 回合獲勝。'+(pages?'單人練習搭配 AI，與朋友對戰請建立房間。':'快速開始會以 AI 補足至少 3 對 3，真人加入時替換 AI。')+'</p>'+
        '<p><b>裝備　</b>1 步槍、2 手槍、3 小刀、4 狙擊槍、5 手榴彈、6 閃光彈、7 衝鋒槍。'+(mobile?'點選裝備列，再按子彈鍵使用。':'切換後按左鍵使用。')+'手榴彈會炸傷自己，閃光彈也會影響隊友。</p>'+
        '<p><b>'+mapNames.satellite+'　</b>攻方在 A 或 B 點按住'+action+'安裝炸彈，守方須在 30 秒內按住'+action+'拆除。炸彈啟動後，攻方全滅仍可引爆。</p>'+
        '<p><b>'+mapNames.nerve+'　</b>攻方在實驗室按住'+action+'取樣，帶回己方撤離區。持有者陣亡時樣本掉落，隊友可接手。守方阻止撤離即可。</p>'+
        '<p><b>'+mapNames.peng+'　</b>攻方任一人衝入碼頭的黃色登艇區即可獲勝。守方要封鎖通往潛艇的路線。</p>'+
        '<p><b>'+mapNames.crypt+'　</b>喪屍模式，最多 12 人組成盜墓隊，不足由 AI 補位。穿過墳地進入地下墓室，在主墓室按住'+action+'取走夜明珠會喚醒殭屍王。被咬的人兩秒後屍變，開始追咬其他人。子彈只能擊倒殭屍，殭屍王無法被殺死。逃出古墓並登上直升機才算獲勝。</p>','guide')
      break
    }
    case 'settings':
      template('遊戲設定','gear','<label for="sensitivity">滑鼠靈敏度<output id="sVal"></output></label><input type="range" id="sensitivity" min="20" max="240" step="5">'+
        '<label for="volume">音效音量<output id="vVal"></output></label><input type="range" id="volume" min="0" max="100" step="5">'+
        '<label for="quality">畫面解析度</label><select id="quality"><option value="0.7">效能　70%</option><option value="1">標準　100%</option><option value="1.5">精細　150%</option></select>'+submit('確認'))
      for(const key of ['sensitivity','volume','quality']) {
        const el=$(key)
        el.value=key==='volume'?volume()*100:profile[key]
        const out=$(key[0]+'Val')
        if(out)out.textContent=el.value+'%'
        el.oninput=()=>{
          profile[key]=Number(el.value)
          if(key==='volume') profile.muted=false
          if(key==='quality') game?.resize()
          if(out)out.textContent=el.value+'%'
          save()
        }
      }
      modal.querySelector('.primary').onclick=close
      break
    case 'create':
      form('建立房間','plus','<label for="mapSelect">作戰地圖</label><select id="mapSelect"><option value="satellite">'+mapNames.satellite+'　／　爆破任務</option><option value="nerve">'+mapNames.nerve+'　／　樣本撤離</option><option value="peng">'+mapNames.peng+'　／　潛艇逃脫</option><option value="crypt">'+mapNames.crypt+'　／　喪屍模式</option></select>'+
        '<div id="sidePick"><label for="sideSelect">房主陣營</label><select id="sideSelect"><option value="red">攻方　／　紅隊</option><option value="blue">守方　／　藍隊</option></select></div>'+
        '<label><input type="checkbox" checked id="bots">AI 補位</label><p id="botsInfo"></p><p id="roomInfo"></p>','建立並進入',()=>{
          profile.map=$('mapSelect').value
          save()
          start('create','',$('bots').checked,$('sideSelect').value)
        })
      $('mapSelect').value=profile.map
      // Zombie rooms have one crew of up to twelve, so there is no side to pick.
      $('bots').onchange=$('mapSelect').onchange=()=>{
        const crypt=$('mapSelect').value==='crypt'
        $('sidePick').hidden=crypt
        $('botsInfo').textContent=crypt
          ?($('bots').checked?'AI 補位至 12 人，可以單人開始。':'只有真人組成盜墓隊，殭屍王依然會甦醒。')
          :($('bots').checked?'補足至少 3 對 3，可以單人開始。':'房內可自由練習，兩隊都有玩家時自動開戰。')
        $('roomInfo').textContent='私人房間最多 '+(crypt?12:18)+' 人。進場後可在選單複製房號。'+(pages?'房主負責連線，請保持分頁開啟並留在前景。':'')
      }
      $('bots').onchange()
      break
    case 'join':
      form('加入房間','join','<label for="roomCode">六位房號</label><input type="text" id="roomCode" autocomplete="off" required maxlength="6" pattern="[a-zA-Z0-9]{6}" placeholder="輸入房號"><p>輸入'+(pages?'網頁版房主分享':'同一台伺服器上')+'的房號，地圖會依房主設定。</p>','加入房間',()=>start('join',$('roomCode').value.toUpperCase()))
      $('roomCode').focus()
      break
    case 'pause': {
      const room=game.room
      const practice=room.mode==='practice'
      const invite=practice?'':'<div class="invite"><span>房號　<strong>'+safeText(room.code)+'</strong></span><button id="copy" title="複製房號">'+icon('copy')+'複製</button></div>'
      template('遊戲選單','target',invite+
        '<p>'+mapNames[room.map]+'　／　'+(practice?'單人練習':room.mode==='quick'?'公開配對':'私人房間')+'　／　'+(room.bots?'AI 補位':'真人對戰')+'</p><p>對戰仍在進行。'+(practice?'如要邀請朋友，請回到大廳建立房間。':'將房號分享給朋友，邀請他們加入。')+'</p>'+
        '<button class="primary" id="resume">繼續遊戲</button><div class="actions"><button class="secondary" data-open="guide">操作指南</button><button class="secondary" data-open="settings">遊戲設定</button></div><button class="secondary" id="leave">返回大廳</button>')
      $('resume').onclick=resume
      $('leave').onclick=()=>leave()
      if(practice)break
      $('copy').onclick=async()=>{
        try{await navigator.clipboard.writeText(room.code)}
        catch{
          const selection=getSelection()
          selection.selectAllChildren(modal.querySelector('strong'))
          if(!document.execCommand('copy')){$('copy').textContent='請手動複製';return}
        }
        $('copy').textContent='已複製'
      }
      break
    }
  }
}
function pause() {
  if(game && !modal.open) {
    game.pause()
    open('pause')
  }
}
function resume() {
  modal.close()
  game.resume()
}
function leave(error) {
  pending?.abort()
  pending=null
  const old=game
  game=null
  old?.dispose()
  document.exitPointerLock?.()
  modal.close()
  $('lobby').hidden=false
  $('game').hidden=true
  if(error)notify(error)
  status()
}
async function start(mode,code='',bots=true,side) {
  if(pending||game)return
  modal.close()
  cue('start')
  const controller=pending=new AbortController()
  screen='loading'
  template('連線中','signal','<p>正在準備作戰地圖與裝備…</p><button class="secondary" id="cancel">取消</button>')
  $('cancel').onclick=close
  try {
    const {connect}=await import('./game.js')
    if(controller.signal.aborted)return
    const match=await connect({type:'join',mode,code,bots,side,name:profile.name,weapon:profile.weapon,map:profile.map},profile,{pause,leave,notify},controller.signal)
    if(controller.signal.aborted){match.dispose();return}
    game=match
    pending=null
    modal.close()
    $('notice').hidden=true
    $('lobby').hidden=true
    $('game').hidden=false
    game.begin()
  } catch(error) {
    if(controller.signal.aborted)return
    if(!error.userMessage)console.error(error)
    leave(error.userMessage||'載入失敗，請確認瀏覽器支援 WebGL 2 並重新整理。')
  }
}
async function status() {
  if(game)return
  if(pages){
    $('status').textContent='網頁版'
    $('population').textContent='支援房號連線'
    return
  }
  try{
    const t=performance.now()
    const r=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(4500)})
    const data=await r.json()
    $('status').textContent='伺服器已連線'
    $('ping').textContent=Math.max(1,Math.round(performance.now()-t))+' ms'
    $('population').textContent=data.online+' 人對戰中'
    $('network').className=''
  }catch{
    $('network').className='off'
    $('status').textContent='伺服器離線'
    $('ping').textContent=$('population').textContent=''
  }
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
document.addEventListener('click',event=>{
  const btn=event.target.closest('button')
  if(!btn)return
  audioStart(volume())
  cue('ui')
  if(btn.dataset.open)open(btn.dataset.open)
  if(btn.dataset.map){profile.map=btn.dataset.map;save()}
},true)
$('play').onclick=()=>start('quick')
if(pages)$('play').lastChild.textContent='單人練習'
$('home').onclick=()=>{$('play').focus()}
$('sound').onclick=()=>{
  if(!profile.volume) {profile.volume=55;profile.muted=false}
  else profile.muted=!profile.muted
  save()
}
modal.oncancel=e=>{e.preventDefault();close()}
let clickedOutside=false
modal.onpointerdown=e=>{
  clickedOutside=e.target===modal
}
modal.onclick=e=>{
  if(e.target!==modal||!clickedOutside)return
  clickedOutside=false
  const box=modal.getBoundingClientRect()
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)close()
}
for(let i=0;i<29;i++) {
  const el=document.createElement('i')
  el.style.cssText='top:'+(35+Math.random()*70)+'%;left:'+(4+Math.random()*92)+'%;width:'+(1+Math.random()*4)+'px;height:1.2px;animation-duration:'+(4+Math.random()*8)+'s;animation-delay:-'+Math.random()*10+'s'
  $('dust').append(el)
}
save()
status()
setInterval(status,12000)
