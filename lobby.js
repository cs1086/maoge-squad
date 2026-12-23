import {$, icon, mapNames, modeNames, classes, weaponArt, pages, safeText, branded, crosshairs, crosshairColors, drawCrosshair} from './ui.js'
import {WEAPONS,SLOTS} from './shared.js'
import {audioStart, cue, setVolume} from './audio.js'

const coarse=matchMedia('(pointer:coarse)').matches
const graphicsLevels={low:'效能',medium:'均衡',high:'極致'}
const profile = {
  name:'Ranger_' + Math.floor(1000+Math.random()*9000),
  weapon:'rifle', map:'satellite', sensitivity:100, volume:55, muted:false, quality:1,
  // 畫面品質. arena.js reads it; phones and tablets start on the balanced preset.
  graphics:coarse?'medium':'high',
  crosshair:'cross', crosshairColor:crosshairColors[0], showFps:false
}
const settingsKey='maoge-squad.settings'
// Keep existing players' callsign, weapon and controls after the rename.
try { Object.assign(profile, JSON.parse(localStorage.getItem(settingsKey) ?? localStorage.getItem('rift.settings'))) } catch {}
if (!Object.hasOwn(mapNames,profile.map)) profile.map='satellite'
if (!['rifle','smg','sniper'].includes(profile.weapon)) profile.weapon='rifle'
if (!Object.hasOwn(graphicsLevels,profile.graphics)) profile.graphics=coarse?'medium':'high'
if (!Object.hasOwn(crosshairs,profile.crosshair)) profile.crosshair='cross'
if (!crosshairColors.includes(profile.crosshairColor)) profile.crosshairColor=crosshairColors[0]
profile.showFps=profile.showFps===true
const volume=()=>profile.muted?0:profile.volume/100
const briefs={
  satellite:['9 VS 9','攻方在 A 或 B 點安裝炸彈，守方須及時拆除。'],
  nerve:['9 VS 9','攻方奪取實驗室樣本並帶回撤離區。'],
  peng:['9 VS 9','攻方突破封鎖，衝上碼頭的登艇區。'],
  crypt:['12 人合作','敲響古鐘、奪取夜明珠，活著登上直升機。'],
}
const tips={
  any:coarse
    ?['按住左上角的戰績鍵查看雙方戰績。','點選畫面下方的裝備列切換武器，再按子彈鍵使用。','手榴彈會炸傷自己，閃光彈也會影響隊友。']
    :['按住 Tab 查看雙方戰績。','按 1 – 7 或滾動滑鼠滾輪切換裝備。','手榴彈會炸傷自己，閃光彈也會影響隊友。','按住滑鼠右鍵瞄準，射擊更精準。'],
  satellite:['炸彈啟動後，攻方全滅仍可引爆。'],
  nerve:['持有者陣亡時樣本掉落，隊友可以接手。'],
  peng:['攻方任一人衝入碼頭的黃色登艇區即可獲勝。'],
  crypt:['和尚封印主墓室後，殺光三位大師將引爆殭屍王並開啟棺後密道。','地下二層藏著夜明珠真品，但進去後石門將關閉，小心身邊詭笑的隊友。','殺光所有詭笑的人並取得真品，才能開啟出口逃往直升機。'],
}
let game, pending, noticeId, screen
const modal=$('modal')
const stat=(label,value,ratio)=>'<span class="stat"><b>'+label+'<span>'+value+'</span></b><i class="meter" style="--v:'+Math.max(.04,Math.min(1,ratio)).toFixed(3)+'"></i></span>'
function stats(key){
  const w=WEAPONS[key]
  return stat('傷害',w.damage,w.damage/110)+stat('射速',Math.round(60/w.interval),60/w.interval/900)+stat('彈匣',w.mag,w.mag/40)
}
function save() {
  try { localStorage.setItem(settingsKey, JSON.stringify(profile)) } catch {}
  $('name').textContent=profile.name
  $('loadout-name').innerHTML=WEAPONS[profile.weapon].name+'<small>'+classes[profile.weapon]+'</small>'
  $('loadout-image').innerHTML=weaponArt(profile.weapon)
  $('loadout-stats').innerHTML=stats(profile.weapon)
  $('sound').innerHTML=icon(volume()?'sound':'muted')
  $('sound').setAttribute('aria-pressed',!volume())
  setVolume(volume())
  document.querySelectorAll('[data-map]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.map===profile.map))
  $('headcount').innerHTML=profile.map==='crypt'?'12 人<small>合作逃生</small>':'9 <small>VS</small> 9'
  $('brief').innerHTML='<b>'+mapNames[profile.map]+'　'+modeNames[profile.map]+'</b><span>'+briefs[profile.map][1]+'</span>'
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
  } else if(pending) {
    if(!dissolving())leave()
  } else modal.close()
}
function template(title, glyph, body, size=''){
  modal.className=size
  modal.innerHTML='<div class="dhead"><i class="glyph">'+icon(glyph)+'</i><h2 id="dialogTitle"'+(branded(title)?'':' class="cjk"')+'>'+title+'</h2>'+
    '<button type="button" aria-label="關閉" id="close">'+icon('close')+(coarse?'':'<kbd>Esc</kbd>')+'</button></div><div class="dbody">'+body+'</div>'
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
// Sliders paint their filled track from --p.
function fill(range){
  const p=(range.value-range.min)/(range.max-range.min)*100
  range.style.setProperty('--p',p+'%')
}
function guide(){
  const mobile=coarse
  const action=mobile?'「互動」':' E '
  const keys=mobile
    ? [['移動','左側搖桿'],['轉向','右側滑動'],['衝刺','搖桿推到底'],['開火','按住子彈鍵'],['瞄準','準星鍵'],['切換武器','雙箭頭鍵'],['任務互動','按住互動鍵'],['觀戰切換','子彈鍵'],['戰績表','按住表格鍵'],['房號與選單','暫停鍵']]
    : [['移動','W A S D'],['射擊或投擲','滑鼠左鍵'],['衝刺','Shift'],['瞄準','滑鼠右鍵'],['跳躍','Space'],['裝填','R'],['蹲下','C / Ctrl'],['切換武器','1 – 7 / 滾輪'],['任務互動','長按 E'],['觀戰切換','滑鼠左鍵'],['戰績表','Tab'],['房號與選單','Esc']]
  const keyPane='<div class="keys">'+keys.map(([a,b])=>'<div>'+a+'<kbd>'+b+'</kbd></div>').join('')+'</div>'+
    '<div class="callout"><p><b>裝備　</b>1 步槍、2 手槍、3 小刀、4 狙擊槍、5 手榴彈、6 閃光彈、7 衝鋒槍。'+(mobile?'點選裝備列，再按子彈鍵使用。':'切換後按左鍵使用。')+'手榴彈會炸傷自己，閃光彈也會影響隊友。</p></div>'
  const mode=(key,text)=>'<div class="mode"><img src="assets/'+key+'.webp" alt=""><div><strong>'+mapNames[key]+'<small>'+modeNames[key]+'</small></strong><p>'+text+'</p></div></div>'
  const rulePane='<p style="margin-top:0">每隊最多 9 人，每回合一條命，先贏 5 回合獲勝。'+(pages?'單人練習搭配 AI，與朋友對戰請建立房間。':'快速開始會以 AI 補足至少 3 對 3，真人加入時替換 AI。')+'</p>'+
    '<div class="modes">'+
    mode('satellite','攻方在 A 或 B 點按住'+action+'安裝炸彈，守方須在 30 秒內按住'+action+'拆除。炸彈啟動後，攻方全滅仍可引爆。')+
    mode('nerve','攻方在實驗室按住'+action+'取樣，帶回己方撤離區。持有者陣亡時樣本掉落，隊友可接手。守方阻止撤離即可。')+
    mode('peng','攻方任一人衝入碼頭的黃色登艇區即可獲勝。守方要封鎖通往潛艇的路線。')+'</div>'
  const step=(glyph,title,text,blood)=>'<li'+(blood?' class="blood"':'')+'><span class="n">'+icon(glyph)+'</span><div><b>'+title+'</b><p>'+text+'</p></div></li>'
  const cryptPane='<div class="crypt-intro"><strong>屍王古墓　喪屍模式</strong><p>最多 12 人組成盜墓隊，不足由 AI 補位。穿過墳地，深入地下墓室。</p></div>'+
    '<ol class="steps">'+
    step('bell','敲響古鐘','開局古墓大門深鎖。牌坊右側古樹上掛著大銅鐘，開槍打響它（30 秒內沒人敲會自己響）。')+
    step('people','大師駕到','鐘聲召來三位大師：乘祥雲降下的老和尚、御劍飛來的茅山道士、騎機車趕到的捉鬼大師。大師警告不可以拿走寶物，隨即衝進主墓室。')+
    step('seal','金光封印','跟進主墓室。人到齊或 60 秒後，老和尚以金光封印主墓室三個出入口。封印完成後即可對三位大師出手。')+
    step('skull','引爆屍王與地下二層','封印後將三位大師全數殺光，殭屍王會直接爆裂，石棺後方將出現通往地下二層的暗道，那裡才藏著夜明珠真品。',true)+
    step('heli','殺出重圍逃生','進入地下二層後石門將關閉，所有 NPC 隊友都會露出滿口爛牙不斷詭笑。殺光他們並奪取夜明珠真品，石門才會開啟，衝向直升機撤離！')+
    '</ol><div class="rules">'+
    '<div>'+icon('skull')+'被咬的人兩秒後屍變，開始追咬其他人。</div>'+
    '<div>'+icon('target')+'子彈只能擊倒殭屍，殭屍王無法被殺死。</div>'+
    '<div>'+icon('heli')+'逃出古墓並登上直升機才算獲勝。</div></div>'
  const tabs=[['keys','操作',keyPane],['rules','對戰規則',rulePane],['crypt',icon('skull')+'屍王古墓',cryptPane]]
  const first=(game?.room.map??profile.map)==='crypt'?2:0
  template('操作指南','book','<div class="tabs" role="tablist" aria-label="指南分類">'+
    tabs.map(([k,t],i)=>'<button type="button" role="tab" id="tab-'+k+'" aria-controls="pane-'+k+'" aria-selected="'+(i===first)+'" tabindex="'+(i===first?0:-1)+'"'+(k==='crypt'?' class="skull"':'')+'>'+t+'</button>').join('')+'</div>'+
    tabs.map(([k,,body],i)=>'<section class="pane" role="tabpanel" id="pane-'+k+'" aria-labelledby="tab-'+k+'"'+(i===first?'':' hidden')+'>'+body+'</section>').join(''),'guide')
  const tabEls=[...modal.querySelectorAll('[role=tab]')]
  const select=tab=>tabEls.forEach(b=>{
    const on=b===tab
    b.setAttribute('aria-selected',on)
    b.tabIndex=on?0:-1
    $(b.getAttribute('aria-controls')).hidden=!on
  })
  tabEls.forEach((b,i)=>{
    b.onclick=()=>select(b)
    b.onkeydown=e=>{
      const d={ArrowRight:1,ArrowLeft:-1,Home:-i,End:tabEls.length-1-i}[e.key]
      if(d===undefined)return
      e.preventDefault()
      const next=tabEls[(i+d+tabEls.length)%tabEls.length]
      select(next)
      next.focus()
      cue('select')
    }
  })
}
function settings(){
  const options=(values,current)=>values.map(([v,label])=>'<option value="'+v+'"'+(String(current)===v?' selected':'')+'>'+label+'</option>').join('')
  const seg=Object.entries(crosshairs).map(([k,label])=>'<label><input type="radio" name="crosshair" value="'+k+'"'+(profile.crosshair===k?' checked':'')+'><canvas width="60" height="60" data-xh="'+k+'"></canvas>'+label+'</label>').join('')
  const swatches=crosshairColors.map((c,i)=>'<label title="準星顏色 '+(i+1)+'"><input type="radio" name="xhColor" value="'+c+'" aria-label="準星顏色 '+(i+1)+'"'+(profile.crosshairColor===c?' checked':'')+'><i style="--c:'+c+'"></i></label>').join('')
  template('遊戲設定','gear','<div class="settings">'+
    '<section><h3>操控與音效</h3>'+
      '<div class="field"><label for="sensitivity">'+(coarse?'視角靈敏度':'滑鼠靈敏度')+'<output id="sVal"></output></label><input type="range" id="sensitivity" min="20" max="240" step="5"></div>'+
      '<div class="field"><label for="volume">音效音量<output id="vVal"></output></label><input type="range" id="volume" min="0" max="100" step="5"></div>'+
      '<label class="switch" for="showFps"><span>顯示 FPS<small>在畫面角落顯示即時幀率</small></span><input type="checkbox" id="showFps"'+(profile.showFps?' checked':'')+'></label>'+
    '</section>'+
    '<section><h3>畫面</h3>'+
      '<div class="field"><label for="graphics">畫面品質</label><select id="graphics">'+options(Object.entries(graphicsLevels),profile.graphics)+'</select><span class="hint">效能：流暢優先　均衡：手機預設　極致：完整特效</span></div>'+
      '<div class="field"><label for="quality">畫面解析度</label><select id="quality">'+options([['0.7','效能　70%'],['1','標準　100%'],['1.5','精細　150%']],profile.quality)+'</select></div>'+
    '</section>'+
    '<section class="full"><h3>準星</h3><div class="xh"><div class="xh-preview"><canvas id="xhPreview" width="264" height="264"></canvas></div><div>'+
      '<div class="field"><span class="row-label">樣式</span><div class="seg" role="radiogroup" aria-label="準星樣式">'+seg+'</div></div>'+
      '<div class="field"><span class="row-label">顏色</span><div class="swatches" role="radiogroup" aria-label="準星顏色">'+swatches+'</div></div>'+
    '</div></div></section>'+
    '</div>'+submit('確認'),'settings')
  for(const key of ['sensitivity','volume']) {
    const el=$(key), out=$(key[0]+'Val')
    el.value=key==='volume'?volume()*100:profile[key]
    out.textContent=el.value+'%'
    fill(el)
    el.oninput=()=>{
      profile[key]=Number(el.value)
      if(key==='volume') profile.muted=false
      out.textContent=el.value+'%'
      fill(el)
      save()
    }
    if(key==='volume')el.onchange=()=>cue('select')
  }
  // Both resolution and quality rebuild the renderer's pixel budget.
  $('quality').onchange=e=>{profile.quality=Number(e.target.value);save();game?.resize()}
  $('graphics').onchange=e=>{profile.graphics=e.target.value;save();game?.resize()}
  $('showFps').onchange=e=>{profile.showFps=e.target.checked;save()}
  const preview=()=>{
    const c=$('xhPreview'), g=c.getContext('2d')
    g.clearRect(0,0,c.width,c.height)
    g.save();g.translate(c.width/2,c.height/2)
    drawCrosshair(g,profile.crosshair,profile.crosshairColor,9,2)
    g.restore()
    modal.querySelectorAll('[data-xh]').forEach(icon=>{
      const x=icon.getContext('2d')
      x.clearRect(0,0,60,60);x.save();x.translate(30,30)
      drawCrosshair(x,icon.dataset.xh,profile.crosshairColor,5,1.6)
      x.restore()
    })
  }
  modal.querySelectorAll('input[name=crosshair]').forEach(r=>r.onchange=()=>{profile.crosshair=r.value;save();preview()})
  modal.querySelectorAll('input[name=xhColor]').forEach(r=>r.onchange=()=>{profile.crosshairColor=r.value;save();preview()})
  preview()
  modal.querySelector('.primary').onclick=close
}
function deploying(mode,code){
  const map=mode==='join'?null:profile.map
  const art=map?'assets/'+map+'.webp':'assets/outpost.webp'
  const title=map?mapNames[map]:'房號 '+safeText(code)
  const kind=mode==='quick'?(pages?'單人練習':'快速開始'):mode==='create'?'私人房間':'加入房間'
  const sub=map?modeNames[map]+'　／　'+kind:'地圖依房主設定'
  const pool=[...tips.any,...(map?tips[map]:[])]
  return '<div class="deploy'+(map==='crypt'?' crypt':'')+'"><div class="art" style="background-image:url('+art+')"><span>'+(mode==='quick'?'正在部署':mode==='create'?'正在建立房間':'正在加入房間')+'</span><strong>'+title+'</strong><small>'+sub+'</small></div>'+
    '<div class="progress" role="progressbar" aria-label="正在準備作戰地圖與裝備"><i></i></div>'+
    '<p class="tip"><b>提示</b><span>'+pool[Math.floor(Math.random()*pool.length)]+'</span></p></div>'+
    '<button class="secondary" type="button" id="cancel">取消</button>'
}
async function copyCode(code){
  const label=$('copy').lastChild
  try{await navigator.clipboard.writeText(code)}
  catch{
    const selection=getSelection()
    selection.selectAllChildren(modal.querySelector('.invite strong'))
    if(!document.execCommand('copy')){label.textContent='請手動複製';return}
  }
  label.textContent='已複製'
  cue('select')
}
// A private room's lobby. Everyone waits here, sharing the code and picking
// sides, until the host starts the match and the whole room deploys at once.
const sides={red:['攻方','紅隊'],blue:['守方','藍隊']}
const perSide=9, crewSize=12
// Closing the room sends everyone home, so a host with company confirms it.
let lobbyCount=0, hostingRoom=false, armed=0
function dissolving(){
  if(screen!=='room'||!hostingRoom||lobbyCount<2||performance.now()-armed<4000)return false
  armed=performance.now()
  const button=$('roomLeave')
  button.classList.add('confirm')
  button.lastChild.textContent='再按一次解散房間'
  button.focus()
  setTimeout(()=>{
    if(!button.isConnected||performance.now()-armed<3900)return
    button.classList.remove('confirm')
    button.lastChild.textContent='解散房間'
  },4000)
  return true
}
function gather(info,actions){
  const hosting=info.host===info.you, crew=info.map==='crypt'
  hostingRoom=hosting
  lobbyCount=info.members.length
  if(screen!=='room'){
    screen='room'
    armed=0
    const options=Object.keys(mapNames).map(k=>'<option value="'+k+'">'+mapNames[k]+'　／　'+modeNames[k]+'</option>').join('')
    template('私人房間','people',
      '<div class="matchinfo"><img id="roomArt" alt=""><div><strong id="roomMap"></strong><small id="roomMode"></small></div></div>'+
      '<div class="invite"><span>房號</span><strong id="inviteCode"></strong><button type="button" id="copy" title="複製房號">'+icon('copy')+'<span>複製</span></button></div>'+
      '<p class="hint">把房號分享給朋友，在大廳按「加入房間」輸入房號即可加入。</p>'+
      (hosting?'<div class="room-setup"><div class="field"><label for="roomMapSelect">作戰地圖</label><select id="roomMapSelect">'+options+'</select></div>'+
        '<label class="switch toggle-row" for="roomBots"><span>AI 補位<small id="roomBotsInfo"></small></span><input type="checkbox" id="roomBots"></label></div>':'')+
      '<div class="roster" id="roster" aria-live="polite"></div><p class="hint" id="roomNote"></p>'+
      '<div class="menu">'+(hosting
        ?'<button class="primary" type="button" id="roomStart">'+icon('play')+'<span>開始遊戲</span></button>'
        :'<p class="waiting" id="roomWait">等待房主開始遊戲…</p>')+
      '<button class="secondary danger" type="button" id="roomLeave">'+icon('exit')+(hosting?'解散房間':'離開房間')+'</button></div>','pause room')
    $('roomLeave').onclick=()=>{if(!dissolving())leave()}
    $('copy').onclick=()=>copyCode($('inviteCode').textContent)
    if(hosting){
      $('roomStart').onclick=()=>{
        $('roomStart').disabled=true
        $('roomStart').lastChild.textContent='部署中…'
        actions.start()
      }
      $('roomMapSelect').onchange=e=>{profile.map=e.target.value;save();actions.setup({map:e.target.value})}
      $('roomBots').onchange=e=>actions.setup({bots:e.target.checked})
      $('roomStart').focus()
    }
  }
  // Everything below follows the latest roster from the host.
  const count=info.members.length
  $('roomArt').src='assets/'+info.map+'.webp'
  $('roomMap').textContent=mapNames[info.map]
  $('roomMode').textContent=modeNames[info.map]+'　／　'+(info.bots?'AI 補位':'真人對戰')+'　／　'+count+' / '+info.capacity+' 人'
  $('inviteCode').textContent=info.code
  if(hosting){
    $('roomMapSelect').value=info.map
    for(const o of $('roomMapSelect').options)o.disabled=o.value==='crypt'&&count>crewSize
    $('roomBots').checked=info.bots
    $('roomBotsInfo').textContent=crew
      ?(info.bots?'AI 補位至 12 人。':'只有真人組成盜墓隊，殭屍王依然會甦醒。')
      :(info.bots?'補足至少 3 對 3。':'兩隊都要有人才會開戰。')
  }
  const me=info.members.find(m=>m.id===info.you)
  const row=m=>'<li'+(m.id===info.you?' class="me"':'')+'><span>'+safeText(m.name)+'</span>'+
    (m.id===info.host?'<em class="host">房主</em>':'')+(m.id===info.you?'<em>你</em>':'')+'</li>'
  const roster=$('roster')
  if(crew){
    roster.className='roster crew'
    roster.innerHTML='<section><h3>盜墓隊<b>'+count+' / '+info.capacity+'</b></h3><ul>'+info.members.map(row).join('')+'</ul></section>'
  }else{
    roster.className='roster teams'
    roster.innerHTML=Object.entries(sides).map(([side,[name,team]])=>{
      const list=info.members.filter(m=>m.side===side)
      return '<section class="'+side+'"><h3>'+name+'<small>'+team+'</small><b>'+list.length+' / '+perSide+'</b></h3><ul>'+list.map(row).join('')+'</ul>'+
        (me?.side===side?'':'<button type="button" class="secondary" data-side="'+side+'"'+(list.length>=perSide?' disabled':'')+'>換到'+name+'</button>')+'</section>'
    }).join('')
    roster.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>actions.side(b.dataset.side))
  }
  const empty=!crew&&!info.bots&&Object.keys(sides).some(side=>!info.members.some(m=>m.side===side))
  $('roomNote').textContent=empty?'關閉 AI 補位時，兩隊都要有人才會開戰；在那之前可以自由練習。'
    :hosting?(pages?'你的瀏覽器負責連線：開始後請保持分頁開啟並留在前景。':'人到齊後按「開始遊戲」，全房一起進入戰場。')
    :'房主開始遊戲後，全房會一起進入戰場。'
}
function open(id) {
  screen=id
  switch(id) {
    case 'identity':
      form('更改代號','pen','<div class="field"><label for="callsign">新代號<output id="nameCount"></output></label><input id="callsign" type="text" required maxlength="14" autocomplete="off" spellcheck="false"></div><p>代號會顯示在隊友上方與戰績表中，最多 14 字。</p>','儲存',()=>{
        const name=$('callsign').value.replace(/[<>&"'\p{Cc}\p{Cf}]/gu,'').trim()
        if(!name){$('callsign').setCustomValidity('請輸入有效的代號');$('callsign').reportValidity();return}
        profile.name=name
        save()
        cue('select')
        modal.close()
      })
      $('callsign').value=profile.name
      $('callsign').oninput=e=>{e.target.setCustomValidity('');$('nameCount').textContent=[...e.target.value].length+' / 14'}
      $('callsign').oninput({target:$('callsign')})
      $('callsign').select()
      break
    case 'armory': {
      const card=key=>{
        const w=WEAPONS[key]
        return '<button type="button" data-weapon="'+key+'" aria-pressed="'+(key===profile.weapon)+'"><span class="kind">'+classes[key]+'<em>已選用</em></span><strong>'+w.name+'</strong>'+weaponArt(key)+
        '<span class="stats">'+stats(key)+stat('換彈',w.reload.toFixed(1)+' s',1-w.reload/3.6)+'</span></button>'
      }
      const gear=Object.entries(SLOTS).map(([num,type])=>'<div><b>'+num+'</b>'+weaponArt(type)+classes[type]+'</div>').join('')
      template('軍械庫','gun','<div class="cards" role="group" aria-label="起始武器">'+['rifle','smg','sniper'].map(card).join('')+'</div><p>選擇開局時手持的槍械。每人同時攜帶以下裝備，兩種投擲物每回合各一枚。</p><div class="gearlist">'+gear+'</div>'+submit('設定起始武器'),'wide')
      let selected=profile.weapon
      const cards=modal.querySelectorAll('[data-weapon]')
      cards.forEach(c=>c.onclick=()=>{
        selected=c.dataset.weapon
        cards.forEach(el=>el.setAttribute('aria-pressed',el===c))
      })
      modal.querySelector('.primary').onclick=()=>{profile.weapon=selected;save();modal.close()}
      break
    }
    case 'guide':
      guide()
      break
    case 'settings':
      settings()
      break
    case 'create':
      // The room opens with the selected map; its lobby holds the settings.
      start('create')
      break
    case 'join':
      form('加入房間','join','<div class="field"><label for="roomCode">六位房號</label><input type="text" id="roomCode" autocomplete="off" spellcheck="false" required maxlength="6" pattern="[a-zA-Z0-9]{6}" placeholder="······" inputmode="latin"></div><p>輸入'+(pages?'網頁版房主分享':'同一台伺服器上')+'的房號，地圖會依房主設定。</p>','加入房間',()=>start('join',$('roomCode').value.toUpperCase()))
      $('roomCode').focus()
      break
    case 'pause': {
      const room=game.room
      const practice=room.mode==='practice'
      const invite=practice?'':'<div class="invite"><span>房號</span><strong>'+safeText(room.code)+'</strong><button type="button" id="copy" title="複製房號">'+icon('copy')+'<span>複製</span></button></div>'
      template('遊戲選單','target','<div class="matchinfo"><img src="assets/'+room.map+'.webp" alt=""><div><strong>'+mapNames[room.map]+'</strong><small>'+modeNames[room.map]+'　／　'+(practice?'單人練習':room.mode==='quick'?'公開配對':'私人房間')+'　／　'+(room.bots?'AI 補位':'真人對戰')+'</small></div></div>'+
        invite+'<p>對戰仍在進行。'+(practice?'如要邀請朋友，請回到大廳建立房間。':'將房號分享給朋友，邀請他們加入。')+'</p>'+
        '<div class="menu"><button class="primary" type="button" id="resume">'+icon('play')+'繼續遊戲</button>'+
        '<button class="secondary" type="button" data-open="guide">'+icon('book')+'操作指南</button>'+
        '<button class="secondary" type="button" data-open="settings">'+icon('gear')+'遊戲設定</button>'+
        '<button class="secondary danger" type="button" id="leave">'+icon('exit')+'返回大廳</button></div>','pause')
      $('resume').onclick=resume
      $('leave').onclick=()=>leave()
      $('resume').focus()
      if(practice)break
      $('copy').onclick=()=>copyCode(room.code)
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
  template('連線中','signal',deploying(mode,code),'loading')
  $('cancel').onclick=close
  try {
    const {connect}=await import('./game.js')
    if(controller.signal.aborted)return
    const room=(info,actions)=>{if(pending===controller)gather(info,actions)}
    const match=await connect({type:'join',mode,code,bots,side,name:profile.name,weapon:profile.weapon,map:profile.map},profile,{pause,leave,notify,room},controller.signal)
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
  cue(btn.dataset.map||btn.dataset.weapon&&btn.closest('dialog')?'select':btn.dataset.open?'open':btn.id==='close'||btn.id==='cancel'?'back':'ui')
  if(btn.dataset.open)open(btn.dataset.open)
  if(btn.dataset.map){profile.map=btn.dataset.map;save()}
},true)
// A quiet tick when the pointer reaches something clickable in the lobby.
let hovered=0
document.addEventListener('pointerover',e=>{
  if(game||e.pointerType!=='mouse')return
  const btn=e.target.closest?.('.maps button,.primary,.actions button,nav button,#loadout,.cards button,.menu button,.tabs button')
  if(!btn||btn.contains(e.relatedTarget))return
  const now=performance.now()
  if(now-hovered<70)return
  hovered=now
  cue('hover')
})
// Arrow keys move between the map cards, Enter deploys from anywhere in the lobby.
document.querySelector('.maps').addEventListener('keydown',e=>{
  const cards=[...document.querySelectorAll('.maps [data-map]')]
  const i=cards.indexOf(document.activeElement)
  const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key]
  if(i<0||!step)return
  e.preventDefault()
  const next=cards[(i+step+cards.length)%cards.length]
  next.focus()
  next.click()
})
document.addEventListener('keydown',e=>{
  if(game||pending||modal.open||e.repeat||e.key!=='Enter')return
  const at=document.activeElement
  if(at&&at!==document.body&&at.closest('button,input,select,a,[tabindex]'))return
  e.preventDefault()
  $('play').click()
})
$('play').onclick=()=>start('quick')
if(pages){
  $('playLabel').textContent='單人練習'
  if(!branded('單人練習'))$('play').classList.add('cjk')
}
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
