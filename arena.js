import * as T from 'three'
import {buildWorld} from './world.js'
import {createViewModel,createSoldier} from './models.js'
import {eyeHeight} from './shared.js'
import {cue,gunshot} from './audio.js'
import {$,isGun} from './ui.js'
import {maps} from './maps.js'
import {nightfall} from './nightfall.js'
import {sounds} from './dread.js'
import {createPost,graphicsTier,pixelRatio,anisotropyFor,installToneCurve} from './post.js'
import {setLook} from './models/look.js'

const {damp,clamp}=T.MathUtils
const vec=(...args)=>new T.Vector3(...args)
function createCase(isBomb) {
  const root=new T.Group()
  const body=new T.MeshStandardMaterial({color:isBomb?0x394533:0xff9823,roughness:.56})
  const trim=new T.MeshStandardMaterial({color:0x202226})
  const light=new T.MeshBasicMaterial({color:isBomb?0xff3322:0x3dfec0})
  function box(mat,x,y,z,w,h,d) {
    const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),mat)
    mesh.position.set(x,y,z)
    root.add(mesh)
  }
  box(body,0,.16,0,.64,.31,.43)
  box(trim,0,.2,0,.65,.04,.44)
  for(const sign of [-1,1]){
    box(trim,sign*.205,.165,0,.058,.322,.46)
    box(trim,sign*.085,.363,0,.022,.103,.04)
    box(light,0,.137,.22*sign,.18,.04,.02)
  }
  box(trim,0,.407,0,.19,.03,.04)
  box(light,0,.32,.104,.17,.025,.068)
  const ring=new T.Mesh(new T.RingGeometry(.59,.62,40),light)
  ring.rotation.x=-Math.PI/2
  ring.position.y=.03
  root.add(ring)
  return {root,light}
}

// One reusable batch for the sparks, one for blood and one for the tracers.
function createEffects(scene) {
  const n=180
  const lines=new T.BufferGeometry()
  const ends=new T.BufferAttribute(new Float32Array(n*6),3)
  lines.setAttribute('position',ends)
  const strokes=new T.LineSegments(lines,new T.LineBasicMaterial({color:0xffdb99,depthWrite:false,transparent:true,opacity:.5}))
  strokes.frustumCulled=false
  scene.add(strokes)
  const kinds=[[0xffcf69,.028],[0x5e0805,.055]].map(([color,size])=>{
    const geometry=new T.BufferGeometry(), points=new T.BufferAttribute(new Float32Array(n*3),3)
    geometry.setAttribute('position',points)
    const dots=new T.Points(geometry,new T.PointsMaterial({color,size,depthWrite:false}))
    dots.frustumCulled=false
    scene.add(dots)
    return {geometry,points,list:[],material:dots.material}
  })
  let traces=[]
  const random=()=>Math.random()-.5
  function impact(start,end,explode=false,blood=false){
    if(start&&!explode)traces.push({start,end,life:.055})
    const power=explode?15:blood?2.4:3
    const list=kinds[blood?1:0].list
    for(let i=0;i<(explode?120:blood?16:7);i++)list.push({
      pos:end.clone(),dir:vec(random(),Math.random(),random()).multiplyScalar(power),
      life:Math.random()*(explode?.85:blood?.4:.18)+.06
    })
  }
  function update(dt){
    for(const kind of kinds){
      kind.list=kind.list.filter(p=>(p.life-=dt)>0).slice(-n)
      kind.list.forEach(({pos,dir},i)=>{
        pos.addScaledVector(dir,dt)
        dir.y-=12*dt
        kind.points.setXYZ(i,pos.x,pos.y,pos.z)
      })
      kind.geometry.setDrawRange(0,kind.list.length)
      kind.points.needsUpdate=true
    }
    traces=traces.filter(t=>(t.life-=dt)>0).slice(-n)
    traces.forEach(({start,end},i)=>{
      ends.setXYZ(i*2,start.x,start.y,start.z)
      ends.setXYZ(i*2+1,end.x,end.y,end.z)
    })
    lines.setDrawRange(0,traces.length*2)
    ends.needsUpdate=true
  }
  // Sparks and tracers run hot on 'high' so the bloom picks them up.
  function glow(hdr){
    kinds[0].material.color.setHex(0xffcf69).multiplyScalar(hdr?2.6:1)
    strokes.material.color.setHex(0xffdb99).multiplyScalar(hdr?2:1)
  }
  return {impact,update,glow}
}
function ordnance(scene,effects) {
  const flying=new Map(), bursts=[]
  const frag=new T.SphereGeometry(.087,12,9)
  const flash=new T.CylinderGeometry(.055,.055,.18,10)
  const shell=new T.MeshStandardMaterial({color:0x565333})
  const alloy=new T.MeshStandardMaterial({color:0x868d92})
  const band=new T.CylinderGeometry(.087,.087,.022,12)
  const spark=new T.MeshBasicMaterial({color:0xff982e})
  const texture=document.createElement('canvas')
  texture.width=texture.height=128
  const ctx=texture.getContext('2d')
  const gradient=ctx.createRadialGradient(64,64,1,64,64,64)
  for(const [r,a] of [[0,1],[.17,.93],[.42,.5],[.8,.06],[1,0]])gradient.addColorStop(r,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,128,128)
  const glow=new T.CanvasTexture(texture)
  function blast(e) {
    const white=e.weapon==='flash'
    const center=vec(e.x,e.y,e.z)
    if(!white)effects.impact(null,center,true)
    for(let i=0;i<(white?1:10);i++){
      const fire=i<=3
      const material=new T.SpriteMaterial({map:glow,transparent:true,depthWrite:false,
        color:white?0xffffff:fire?0xffab44:0x372f29,
        blending:fire?T.AdditiveBlending:T.NormalBlending})
      const sprite=new T.Sprite(material)
      sprite.position.copy(center)
      sprite.scale.setScalar(.5)
      scene.add(sprite)
      const random=()=>Math.random()-.5
      bursts.push({sprite,fire,velocity:i===0?vec(0,.1,0):vec(random()*6,Math.random()*5,random()*6),age:0,
        size:white?5.3:fire?3.8:3.1,duration:fire?.23:1.2})
    }
  }
  function update(dt,grenades){
    for(const [id,mesh] of flying){
      if(!grenades.some(g=>g.id===id)){scene.remove(mesh);flying.delete(id)}
    }
    for(const g of grenades){
      const white=g.weapon==='flash'
      if(!flying.has(g.id)){
        const obj=new T.Mesh(white?flash:frag,white?alloy:shell)
        const stripe=new T.Mesh(band,spark)
        if(white)stripe.scale.set(.68,1,.68)
        obj.add(stripe)
        obj.position.set(g.x,g.y,g.z)
        scene.add(obj)
        flying.set(g.id,obj)
      }
      const obj=flying.get(g.id)
      obj.position.lerp(vec(g.x,g.y,g.z),1-Math.exp(-45*dt))
      if(g.y>.1){obj.rotation.x+=8*dt;obj.rotation.z+=5*dt}
    }
    for(let i=bursts.length-1;i>=0;i--){
      const b=bursts[i],t=(b.age+=dt)/b.duration
      if(t>=1){
        scene.remove(b.sprite)
        b.sprite.material.dispose()
        bursts.splice(i,1)
        continue
      }
      b.sprite.position.addScaledVector(b.velocity,dt*(1-t))
      b.sprite.scale.setScalar(b.size*Math.sqrt(t))
      b.sprite.material.opacity=(1-t)*(b.fire?1.9:.73)
    }
  }
  function dispose(){
    for(const mesh of flying.values())scene.remove(mesh)
    for(const resource of [frag,flash,shell,alloy,band,spark,glow])resource.dispose()
  }
  return {update,blast,dispose}
}
function soldierActor(team) {
  const soldier=createSoldier(team)
  return {kind:team,root:soldier.root,fire:w=>soldier.fire(w),hurt(){},dispose:()=>soldier.dispose(),
    update:(dt,p,moving)=>soldier.update(dt,{moving,crouch:p.crouch,pitch:p.pitch,dead:p.hp<=0,weapon:p.weapon,grounded:!p.vy})}
}
// Every texture the world samples, so the tier can raise its filtering.
function worldTextures(scene) {
  const found=new Set()
  scene.traverse(o=>{
    if(!o.material)return
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      for(const value of Object.values(m))if(value?.isTexture&&!value.isDataTexture&&!value.isRenderTargetTexture)found.add(value)
    }
  })
  return [...found]
}
export function arena(room,profile) {
  installToneCurve()
  const renderer=new T.WebGLRenderer({canvas:$('view'),antialias:true,powerPreference:'high-performance'})
  renderer.autoClear=false
  // One tone curve for every tier, applied by the materials as they draw; the
  // 'high' finishing pass adds bloom on top of the toned frame.
  renderer.toneMapping=T.CustomToneMapping
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(70,1,.055,320)
  const map=maps[room.map]
  const world=buildWorld(scene,room.map,renderer)
  const effects=createEffects(scene)
  const grenades=ordnance(scene,effects)
  const item=createCase(room.map==='satellite')
  scene.add(item.root)
  const hand=createViewModel()
  const actors=new Map()
  let tier=graphicsTier(profile)
  const post=createPost(renderer,{graphics:tier,map:room.map})
  renderer.toneMappingExposure=post.look.exposure
  setLook(room.map)
  const textures=worldTextures(scene)
  // Zombie mode adds the tomb's events, the undead and the helicopter.
  const night=map.zombie?nightfall({scene,camera,world,map,renderer,hud:$('hud'),mobile:matchMedia('(pointer:coarse)').matches}):null
  let bob=0, foot=0, viewId, eye=1.6, clock=0
  const where=id=>{
    const a=actors.get(id)
    return a?{x:a.root.position.x,y:a.root.position.y,z:a.root.position.z,yaw:a.root.rotation.y}:null
  }
  // 'low' drops shadows, 'medium' keeps today's resolution rule and filtering,
  // 'high' adds the finishing pass (bloom, sharpen, grade) and follows the
  // device pixel ratio.
  function applyTier(next,initial){
    const changed=next!==tier
    tier=next
    post.setTier(tier)
    effects.glow(post.enabled)
    const shadows=tier!=='low'
    if(renderer.shadowMap.enabled!==shadows){
      renderer.shadowMap.enabled=shadows
      if(!initial)scene.traverse(o=>{for(const m of [o.material].flat())if(m)m.needsUpdate=true})
    }
    const anisotropy=anisotropyFor(renderer,tier)
    for(const texture of textures){
      if(texture.anisotropy===anisotropy)continue
      texture.anisotropy=anisotropy
      if(!initial&&changed&&texture.image)texture.needsUpdate=true
    }
  }
  applyTier(tier,true)
  function resize(){
    const next=graphicsTier(profile)
    if(next!==tier)applyTier(next,false)
    renderer.setPixelRatio(pixelRatio(profile,tier))
    renderer.setSize(innerWidth,innerHeight,false)
    post.resize()
    hand.camera.aspect=camera.aspect=innerWidth/innerHeight
    hand.camera.updateProjectionMatrix()
    camera.updateProjectionMatrix()
  }
  function spatial(p) {
    const x=p.x-camera.position.x,z=p.z-camera.position.z
    const dist=Math.hypot(x,z)
    const yaw=camera.rotation.y
    return {dist,pan:clamp((x*Math.cos(yaw)-z*Math.sin(yaw))/(dist+.01),-1,1)}
  }
  function shot(event,shooter) {
    const {dist,pan}=spatial(shooter)
    const local=event.id===viewId
    // In zombie mode, undead, masters and cursed NPCs bleed when shot.
    const target=night&&event.hit?actors.get(event.hit):null
    const bleeds=!!target&&target.kind!=='raider'
    if(isGun(event.weapon)){
      const tip=local?vec(.13,-.12,-.83).applyQuaternion(camera.quaternion).add(camera.position):
        vec(shooter.x,shooter.y+eyeHeight(shooter)-.16,shooter.z)
      effects.impact(tip,vec(event.x,event.y,event.z),false,bleeds)
      if(bleeds)target.hurt()
      gunshot(event.weapon,local?0:dist,local?0:pan)
      night?.shot?.(event,shooter)
    }else if(event.weapon==='claw'){
      const level=local?1:1/(1+dist*.2)
      if(event.hit){
        sounds.bite(level,local?0:pan)
        effects.impact(null,vec(event.x,event.y,event.z),false,true)
        if(event.hit===viewId)night?.jolt(1,'#8a0000')
      }else sounds.swipe(level*.8,local?0:pan)
    }else if(event.weapon==='knife'||event.type==='throw'){
      cue(event.type==='throw'?'throw':'slash',local?1:1/(1+dist*.32),local?0:pan)
      if(bleeds&&event.weapon==='knife'){
        effects.impact(null,vec(event.x,event.y,event.z),false,true)
        target.hurt()
      }
    }else return
    if(local)hand.fire(event.weapon)
    else actors.get(shooter.id)?.fire(event.weapon)
  }
  function blast(event){
    const {dist,pan}=spatial(event)
    grenades.blast(event)
    cue(event.weapon,1/(1+dist*.05),pan)
  }
  function explode(bomb){
    grenades.blast({...bomb,y:.45})
    cue('bomb')
  }
  function draw(dt,state,player,controls,view) {
    clock+=dt
    viewId=player.id
    const {aim,moving,sprint,swayX,swayY}=controls
    for(const [id,actor] of actors){
      if(!state.players.some(p=>p.id===id)){
        actor.dispose()
        actors.delete(id)
      }
    }
    for(const p of state.players){
      if(p.id===room.id)continue
      // Bitten raiders change body when they turn, and escaped ones leave the map.
      const kind=night?night.look(p):p.team
      let actor=actors.get(p.id)
      if(actor&&actor.kind!==kind){
        actor.dispose()
        actors.delete(p.id)
        actor=null
      }
      if(!kind)continue
      if(!actor){
        actor=night?night.actor(kind):soldierActor(p.team)
        actor.foot=0
        actor.root.position.set(p.x,p.y,p.z)
        scene.add(actor.root)
        actors.set(p.id,actor)
      }
      const {root}=actor
      const delta=Math.hypot(root.position.x-p.x,root.position.z-p.z)
      const speed=clamp(delta*3.6,0,1)
      const alpha=delta>3?1:1-Math.exp(-dt*26)
      root.position.lerp(vec(p.x,p.y,p.z),alpha)
      root.rotation.y=p.yaw
      // Teammates can run through each other in doorways. Cull the model if
      // the camera is about to pass through its helmet, or during the solo B2 reveal.
      const separation=Math.hypot(root.position.x-player.x,root.position.z-player.z)
      root.visible=!night?.cinematic?.hideActors&&viewId!==p.id&&(p.team!==player.team||separation>1.18)
      actor.update(dt,p,speed)
      night?.voice(actor,p,dt)
      if(speed>.3&&p.hp&&root.visible&&!p.crouch&&!p.vy&&(actor.foot-=dt)<=0){
        const {dist,pan}=spatial(p)
        if(dist<17)cue('foot',1/(1+.23*dist),pan)
        actor.foot=night&&kind!=='raider'?.26:.33
      }
    }
    const obj=state.bomb||state.sample
    item.root.visible=!!(obj&&!obj.carrier&&!state.winner)
    if(item.root.visible){
      item.root.position.set(obj.x,.018,obj.z)
      item.light.color.setScalar(.5+Math.sin(clock*9)*.3)
      item.light.color.multiply(new T.Color(state.bomb?0xff3921:0x60ffcc))
    }
    const pace=sprint?1.45:player.crouch?.63:1
    bob+=dt*10.6*pace*moving
    if(moving&&player.hp&&!player.vy&&(foot-=dt)<=0){
      cue('foot',player.crouch?.13:.61)
      foot=.31/pace
    }
    eye=damp(eye,player.hp?eyeHeight(player):.48,18,dt)
    const escaped=night&&player.role==='escaped'
    camera.position.set(player.x,player.y+eye+Math.sin(bob*2)*.017*moving*(1-aim),player.z)
    // Escaped raiders sit inside the helicopter cabin behind the pilot.
    if(escaped)camera.position.copy(night.seat())
    camera.rotation.set(view.pitch,view.yaw,0,'YXZ')
    const shake=night?.shake||0
    if(shake){
      camera.position.x+=(Math.random()-.5)*shake
      camera.position.y+=(Math.random()-.5)*shake
      camera.rotation.z+=(Math.random()-.5)*shake*.6
    }
    camera.fov=(camera.aspect<1?83:68)+(sprint?4:0)-aim*(player.weapon==='sniper'?48:15)
    camera.updateProjectionMatrix()
    night?.update(dt,state,player,{where,id:player.id,spectating:player.id!==room.id})
    const cine=!!night?.applyCinematicCamera?.(camera)
    if(night?.cinematic?.hideActors)for(const actor of actors.values())actor.root.visible=false
    world.update(dt,clock,{camera,awake:night?.awake,undead:night&&player.role==='zombie',snap:cine,calm:!!night?.cinematic?.calm})
    grenades.update(dt,state.grenades||[])
    effects.update(dt)
    const showHand=!!night?.cinematic?.showHand
    const handWeapon=showHand&&!isGun(player.weapon)?'rifle':player.weapon
    hand.update(dt,{weapon:handWeapon,aim:showHand?0:aim,moving:showHand?0:moving,sprint:showHand?false:sprint,crouch:showHand?false:player.crouch,reload:showHand?0:player.reload,swayX,swayY,shade:showHand?.72:night?(player.role==='zombie'?.34:.45):1})
    // The finishing pass runs on the whole frame, view model included.
    post.begin()
    renderer.clear()
    renderer.render(scene,camera)
    if((showHand||player.hp&&!escaped&&!cine)&&!(player.weapon==='sniper'&&aim>.8&&!showHand)){
      renderer.clearDepth()
      renderer.render(hand.scene,hand.camera)
    }
    post.end()
  }
  function dispose(){
    for(const actor of actors.values())actor.dispose()
    night?.dispose()
    hand.dispose()
    grenades.dispose()
    world.dispose()
    post.dispose()
    scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
    renderer.dispose()
  }
  return {camera,draw,shot,blast,explode,dispose,resize,get heliYaw(){return night?.heliYaw},get cinematic(){return night?.cinematic}}
}
